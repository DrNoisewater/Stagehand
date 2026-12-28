/*
 * The engine: up to SH_SLOTS prepared tones, one playing; crossfades between
 * them; input gain, volume, output limiter and meters.
 */
#include "sh_dsp.h"
#include "sh_nam.h"

#define MAX_BLOCKS 24
#define SLOT_BYTES (7u << 20)
#define NAM_BYTES (2u << 20) /* a parsed capture per slot */
#define XFADE_MS 30
#define TURN_MS 20                 /* from the old setting to the new one when a knob turns */
#define TURN_MOST (4u << 20)       /* a tone bigger than this is built instead of turned (the copy is made while playing) */
#define TURN_RUNS 32768
#define TURN_PTRS 4096
#define DR_LEN 8192
#define RM_LEN 8192
#define RM_AP 1024

typedef struct {
  sh_arena ar;
  sh_block b[MAX_BLOCKS];
  int nb;
  int stereo_from; /* first stereo block index */
  int amp;         /* amp block index or -1 */
  int cab;         /* cab block index or -1 */
  float out_gain;
  int valid;
  char amp_name[48];
  char spec_text[16384];
  int bass;
  /* a real amp capture in place of the modelled amp */
  nam_model *nam;
  int nam_home;    /* which of the engine's rooms for captures it is in (a turned tone shares it) */
  unsigned nam_id, ir_id; /* which capture and which cabinet: changes whenever another is put in */
  int nam_full; /* the capture includes the cabinet */
  float nam_ref, nam_trim, nam_squash; /* squash: measured once per capture (dB), <0 = not yet */
  /* low-end correction measured at build (keeps every tone from booming) */
  bq_t cls[2];
  float cls_db;
  float user[4]; /* 4.21: the amp knobs it was built with, so a refresh builds the same tone */
} slot_t;

/* 4.69: a knob being turned. Two copies of the tone are built fresh (was: as it plays, now: with the
   knob's new place) and compared: what differs is what the knob does. The sound that is playing is
   then copied, those places are changed in the copy, and it takes over in a short crossfade, so
   echoes go on ringing and a tremolo keeps its beat, as on the real thing. */
typedef struct {
  uint32_t at, n; /* 4-byte words */
} turn_run;
typedef struct {
  slot_t pre[2]; /* was: pre[flip], now: the other */
  int flip, was_ok, now_ok;
  float user[4]; /* the amp knobs they were built with */
  int from, to;
  int ready;  /* worked out, waiting for the switch (set off the audio thread, cleared on it) */
  int done;   /* how the last one went: 1 switched, 0 dropped */
  int nrun, nptr;
  turn_run run[TURN_RUNS];
  uint32_t ptr[TURN_PTRS]; /* where the pointers into the tone's own memory are (bytes) */
} turn_t;

struct sh_engine {
  double sr;
  float p[SHP_COUNT];
  slot_t slot[SH_SLOTS];
  int active, prev;
  int xf, xf_len;
  int xf_now;  /* the length of the crossfade that is running */
  int xf_same; /* 1 = between two settings of the same sound: they line up, so the weights add to one */
  float bufL[SH_MAX_BLOCK], bufR[SH_MAX_BLOCK], pL[SH_MAX_BLOCK], pR[SH_MAX_BLOCK], inb[SH_MAX_BLOCK];
  op_t dc;
  float in_g, vol_g, in_g_t, vol_g_t;
  /* meters */
  double m_in2, m_out2;
  float m_inpk, m_outpk;
  int m_n;
  float gate_open;
  /* the player's noise floor, learned from the quiet moments between notes (10 ms frames) */
  float gate_live[4];
  float nf_frame[40];  /* frame peaks (dB), last 400 ms */
  int nf_i, nf_n, nf_pos;
  float nf_pk;         /* this frame's peak so far */
  float nf_recent;     /* recent playing peak (dB), falls slowly */
  /* drop: pitch shifter on the input */
  float dr_buf[DR_LEN];
  int dr_w;
  double dr_rp[2];   /* two read heads (absolute sample positions) */
  int dr_xf;         /* crossfade samples left (head 1 fading in) */
  int dr_on;         /* semitones, 0 = off */
  float dr_ratio, dr_mix, dr_mix_t;
  /* room: stereo early reflections around the cabinet */
  float rm_buf[RM_LEN];
  int rm_w;
  op_t rm_lp, rm_hp;
  float rm_amt;
  int rm_tl[6], rm_tr[6];
  float rm_g[6];
  float rm_ap[2][RM_AP];
  int rm_api[2];
  const float *mouth; /* 4.36: the singer's microphone for this call, or NULL */
  /* custom IRs per slot */
  float *ir[SH_SLOTS];
  int irlen[SH_SLOTS];
  uint8_t *nam_mem[SH_SLOTS];
  unsigned ids;
  turn_t turn;
};

size_t sh_engine_mem_needed(void) { return sizeof(sh_engine) + (size_t)SH_SLOTS * (SLOT_BYTES + NAM_BYTES) + 2 * (size_t)TURN_MOST + 64; }

sh_engine *sh_engine_init(void *mem, size_t bytes, double sr) {
  if (!mem || bytes < sh_engine_mem_needed()) return 0;
  uint8_t *base = (uint8_t *)(((uintptr_t)mem + 15) & ~(uintptr_t)15);
  sh_engine *e = (sh_engine *)base;
  sh_memset(e, 0, sizeof(*e));
  e->sr = sr;
  uint8_t *p = base + ((sizeof(sh_engine) + 15) & ~(size_t)15);
  for (int i = 0; i < SH_SLOTS; i++) {
    e->slot[i].ar.base = p + (size_t)i * SLOT_BYTES;
    e->slot[i].ar.size = SLOT_BYTES;
    e->slot[i].nam_home = -1;
    e->nam_mem[i] = p + (size_t)SH_SLOTS * SLOT_BYTES + (size_t)i * NAM_BYTES;
  }
  p += (size_t)SH_SLOTS * (SLOT_BYTES + NAM_BYTES);
  e->turn.pre[0].ar.base = p, e->turn.pre[0].ar.size = TURN_MOST;
  e->turn.pre[1].ar.base = p + TURN_MOST, e->turn.pre[1].ar.size = TURN_MOST;
  e->active = -1, e->prev = -1;
  e->p[SHP_INPUT] = 0.5f, e->p[SHP_VOLUME] = 0.7f, e->p[SHP_GAIN] = -1, e->p[SHP_BASS] = 0.5f, e->p[SHP_MID] = 0.5f, e->p[SHP_TREBLE] = 0.5f, e->p[SHP_FX] = 0.5f;
  e->in_g = e->in_g_t = 1, e->vol_g = e->vol_g_t = 1;
  e->dr_ratio = 1;
  e->p[SHP_ROOM] = 0.5f, e->rm_amt = 0.5f;
  {
    /* reflection times (ms) differ left and right so the room is wide */
    static const float tl[6] = {6.3f, 11.9f, 17.7f, 24.1f, 31.9f, 41.3f}, tr[6] = {7.7f, 13.1f, 20.3f, 27.3f, 35.1f, 44.9f};
    static const float g[6] = {0.62f, 0.5f, 0.42f, 0.33f, 0.25f, 0.18f};
    double k = sr / 1000.0;
    for (int i = 0; i < 6; i++) {
      e->rm_tl[i] = (int)(tl[i] * k), e->rm_tr[i] = (int)(tr[i] * k), e->rm_g[i] = g[i];
      if (e->rm_tl[i] >= RM_LEN - 1) e->rm_tl[i] = RM_LEN - 2;
      if (e->rm_tr[i] >= RM_LEN - 1) e->rm_tr[i] = RM_LEN - 2;
    }
    op_lp_set(&e->rm_lp, sr, 5200);
    op_lp_set(&e->rm_hp, sr, 160);
    e->rm_api[0] = (int)(4.7 * k) < RM_AP ? (int)(4.7 * k) : RM_AP - 1;
    e->rm_api[1] = (int)(6.1 * k) < RM_AP ? (int)(6.1 * k) : RM_AP - 1;
  }
  e->xf_len = (int)(sr * XFADE_MS / 1000);
  op_lp_set(&e->dc, sr, 12);
  e->gate_live[0] = -200, e->gate_live[3] = 1;
  e->nf_recent = -20;
  return e;
}

/* --------------------------------------------------------------- build -- */
static const char *DEFAULT_CAB_GTR = "Cab_GB412CMKIII_57_Cone";
static const char *DEFAULT_CAB_BASS = "Bass_Cab_AT810BC_57_Cone";

static int add_block(slot_t *s) {
  if (s->nb >= MAX_BLOCKS) return -1;
  sh_memset(&s->b[s->nb], 0, sizeof(sh_block));
  return s->nb++;
}

/* one piece of gear into a block; main: it is on the main chain (the only place a real amp
   capture or your own cabinet file goes) */
static int build_gear(sh_engine *e, slot_t *s, const sh_spec *sp, const sh_gear *g, sh_block *b, int main, const float *ir, int irlen,
                      float *amp_db, int *is_amp, int *is_cab) {
  double sr = e->sr;
  sh_arena *a = &s->ar;
  int want = g->slot, ok;
  *is_amp = *is_cab = 0;
  if (want == SLOT_AMP || sh_has(g->key, "EdenWTDI")) {
    float db = 0;
    if (want == SLOT_AMP && main && s->nam) ok = namamp_build(b, g, sp, s->nam, s->nam_ref, s->nam_trim, &s->nam_squash, a, sr, &db);
    else ok = amp_build(b, g, sp, a, sr, &db);
    if (ok && want == SLOT_AMP) {
      *is_amp = 1;
      if (db > *amp_db) *amp_db = db;
    }
  } else if (want == SLOT_CAB) {
    ok = main && ir && irlen > 0 ? cab_build_ir(b, ir, irlen, a) : cab_build(b, g, a, sr, sp->bass);
    *is_cab = ok;
  } else {
    /* the wacky pedals tune themselves for bass */
    ok = wacky_kind(g->key) ? wacky_build(b, g, a, sr, sp->bass, e->p) : fx_build(b, g, a, sr, want == SLOT_RACK);
  }
  return ok;
}

static int default_cab(sh_engine *e, slot_t *s, const sh_spec *sp, sh_block *b, int main, const float *ir, int irlen) {
  sh_gear cg;
  sh_memset(&cg, 0, sizeof cg);
  const char *ck = sp->bass ? DEFAULT_CAB_BASS : DEFAULT_CAB_GTR;
  int n = 0;
  while (ck[n] && n < 63) cg.key[n] = ck[n], n++;
  return main && ir && irlen > 0 ? cab_build_ir(b, ir, irlen, &s->ar) : cab_build(b, &cg, &s->ar, e->sr, sp->bass);
}

/* ------------------------------------------------------------ junction --
 * 4.36: the Junction, a parallel mixer. Gear put on its path A, B or C plays side by side: each
 * path gets the Junction's input and runs its own gear in order (pedals, amp, more pedals, cab;
 * an amp with no cab gets the usual speaker), and the Junction mixes the three at their Levels,
 * with Dry (the input itself) beside them. A path with nothing on it is silent (with nothing on
 * any path the Junction passes your sound as it is). Its three
 * footswitches switch a path off and on as you play (a 5 ms fade, nothing rebuilt): bit p of
 * SHP_LABW0 + SH_JUNCTION is path p switched off. */
#define JN_MAX 8
typedef struct {
  sh_block b[3][JN_MAX];
  int nb[3];
  float lvl[3], dry, g[3], gk;
  float *x, *y[3];
  const float *live;
} junction_t;

static void junction_proc(sh_block *b, float *L, float *R, int n) {
  junction_t *j = (junction_t *)b->st;
  if (!j->nb[0] && !j->nb[1] && !j->nb[2]) { /* nothing on any path: your sound as it is */
    if (R) sh_memcpy(R, L, sizeof(float) * n);
    return;
  }
  sh_memcpy(j->x, L, sizeof(float) * n);
  int off = (int)j->live[SHP_LABW0 + SH_JUNCTION];
  const float *y[3] = {0, 0, 0};
  for (int p = 0; p < 3; p++) {
    if (j->lvl[p] <= 0 || !j->nb[p]) continue;
    sh_memcpy(j->y[p], j->x, sizeof(float) * n);
    for (int k = 0; k < j->nb[p]; k++) {
      sh_block *c = &j->b[p][k];
      c->in0 = b->in0, c->meas = b->meas, c->fxscale = b->fxscale, c->side = b->side;
      c->process(c, j->y[p], 0, n);
    }
    y[p] = j->y[p];
  }
  float t[3];
  for (int p = 0; p < 3; p++) t[p] = (off >> p) & 1 ? 0.f : j->lvl[p];
  for (int i = 0; i < n; i++) {
    float o = j->dry * j->x[i];
    for (int p = 0; p < 3; p++) {
      j->g[p] += j->gk * (t[p] - j->g[p]);
      if (y[p]) o += j->g[p] * y[p][i];
    }
    L[i] = o;
    if (R) R[i] = o;
  }
}

static int junction_build(sh_engine *e, slot_t *s, const sh_spec *sp, const sh_gear *jg, sh_block *b, float *amp_db) {
  sh_arena *a = &s->ar;
  junction_t *j = (junction_t *)ar_alloc(a, sizeof(junction_t));
  float *buf = (float *)ar_alloc(a, sizeof(float) * SH_MAX_BLOCK * 4);
  if (!j || !buf) return 0;
  j->x = buf;
  for (int p = 0; p < 3; p++) j->y[p] = buf + SH_MAX_BLOCK * (p + 1);
  j->live = e->p;
  static const char *const LV[3] = {"a level", "b level", "c level"};
  static const float DEF[3] = {100, 100, 100};
  sh_knob k;
  for (int p = 0; p < 3; p++) {
    float v = kn_exact(jg, LV[p], &k) ? k.v : DEF[p];
    v = (float)sh_clamp(v / 100.0, 0, 1);
    j->lvl[p] = v * v;
  }
  {
    float v = (float)sh_clamp((kn_exact(jg, "dry", &k) ? k.v : 0) / 100.0, 0, 1);
    j->dry = v * v;
  }
  j->gk = (float)(1 - sh_exp(-1.0 / (0.005 * e->sr)));
  int off = (int)e->p[SHP_LABW0 + SH_JUNCTION];
  for (int p = 0; p < 3; p++) j->g[p] = (off >> p) & 1 ? 0.f : j->lvl[p];
  static const int ORDER[4] = {SLOT_PRE, SLOT_AMP, SLOT_POST, SLOT_CAB};
  for (int p = 0; p < 3; p++) {
    int has_amp = 0, has_cab = 0;
    for (int o = 0; o < 4; o++) {
      for (int i = 0; i < sp->ngear; i++) {
        const sh_gear *g = &sp->g[i];
        if (g == jg || g->path != p + 1 || g->slot != ORDER[o] || j->nb[p] >= JN_MAX) continue;
        sh_block *c = &j->b[p][j->nb[p]];
        sh_memset(c, 0, sizeof(*c));
        int ia, ic;
        if (!build_gear(e, s, sp, g, c, 0, 0, 0, amp_db, &ia, &ic)) {
          sh_memset(c, 0, sizeof(*c));
          continue;
        }
        has_amp |= ia, has_cab |= ic;
        j->nb[p]++;
      }
      if (ORDER[o] == SLOT_POST && has_amp && !has_cab && j->nb[p] < JN_MAX) { /* every amp needs a speaker */
        sh_block *c = &j->b[p][j->nb[p]];
        sh_memset(c, 0, sizeof(*c));
        if (default_cab(e, s, sp, c, 0, 0, 0)) j->nb[p]++;
        else sh_memset(c, 0, sizeof(*c));
      }
    }
  }
  b->st = j, b->process = junction_proc, b->name = "junction";
  return !a->failed;
}

static int build_into(sh_engine *e, slot_t *s, const sh_spec *sp, const float *ir, int irlen) {
  double sr = e->sr;
  sh_arena *a = &s->ar;
  a->used = 0, a->failed = 0, a->sig = 2166136261u;
  s->nb = 0, s->amp = -1, s->cab = -1, s->stereo_from = MAX_BLOCKS, s->amp_name[0] = 0;
  s->bass = sp->bass;
  /* 4.36: with a Junction in the tone, gear on its paths plays inside it (none: path marks ignored) */
  const sh_gear *jn = 0;
  for (int i = 0; i < sp->ngear && !jn; i++)
    if (sp->g[i].slot != SLOT_RACK && sh_has(sp->g[i].key, "Util_Junction")) jn = &sp->g[i];
#define ON_PATH(g) (jn && (g) != jn && (g)->path && (g)->slot != SLOT_RACK)
  int has_gate = 0, has_cab = 0, has_amp = 0;
  for (int i = 0; i < sp->ngear; i++) {
    if (sh_has(sp->g[i].key, "NoiseGate")) has_gate = 1;
    if (ON_PATH(&sp->g[i])) continue;
    if (sp->g[i].slot == SLOT_CAB) has_cab = 1;
    if (sp->g[i].slot == SLOT_AMP) has_amp = 1;
  }
  /* Stagehand's own gate always comes first: it follows the player's noise floor;
     with a gate pedal in the tone it only does that (the pedal sets the rest) */
  int gate_i = add_block(s); /* filled after the amp is known */
  float amp_db = -1e9f;
  static const int ORDER[5] = {SLOT_PRE, SLOT_AMP, SLOT_POST, SLOT_CAB, SLOT_RACK};
  for (int o = 0; o < 5; o++) {
    int want = ORDER[o];
    for (int i = 0; i < sp->ngear; i++) {
      const sh_gear *g = &sp->g[i];
      if (g->slot != want || ON_PATH(g)) continue;
      if (want == SLOT_CAB && s->nam && s->nam_full) continue; /* the capture has its own speaker */
      int bi = add_block(s);
      if (bi < 0) break;
      sh_block *b = &s->b[bi];
      int ok, ia = 0, ic = 0;
      if (g == jn) ok = junction_build(e, s, sp, g, b, &amp_db);
      else ok = build_gear(e, s, sp, g, b, 1, ir, irlen, &amp_db, &ia, &ic);
      if (!ok) {
        s->nb--;
        sh_memset(b, 0, sizeof(*b));
        continue;
      }
      if (ia) {
        s->amp = bi;
        int n = 0;
        for (const char *c = b->name; *c && n < 47; c++) s->amp_name[n++] = *c;
        s->amp_name[n] = 0;
      }
      if (ic) s->cab = bi;
      if (want == SLOT_RACK && s->stereo_from == MAX_BLOCKS) s->stereo_from = bi;
    }
    if (want == SLOT_POST && !has_cab && has_amp && !(s->nam && s->nam_full)) { /* every amp needs a speaker */
      int bi = add_block(s);
      if (bi >= 0) {
        if (default_cab(e, s, sp, &s->b[bi], 1, ir, irlen)) s->cab = bi;
        else s->nb--;
      }
    }
  }
#undef ON_PATH
  if (amp_db < -1e8f) amp_db = 0;
  {
    float thr = sp->gate_db ? sp->gate_db : (float)sh_clamp(-80 + 0.55 * amp_db, -80, -54);
    if (has_gate) thr = -200;
    if (!gate_build_default(&s->b[gate_i], a, sr, thr, e->gate_live)) return 0;
  }
  for (int i = 0; i < s->nb; i++) s->b[i].fxscale = e->p[SHP_FX] * 2;
  return !a->failed && s->nb > 0;
}

/* a strummed chord (or bass notes) for loudness matching */
static void test_signal(float *x, int n, double sr, int bass, sh_arena *a) {
  static const float GTR[6] = {82.41f, 123.47f, 164.81f, 207.65f, 246.94f, 329.63f};
  static const float BAS[2] = {41.2f, 55.0f};
  const float *f = bass ? BAS : GTR;
  int ns = bass ? 2 : 6;
  sh_memset(x, 0, sizeof(float) * n);
  uint32_t seed = 12345;
  for (int s = 0; s < ns; s++) {
    int len = (int)(sr / f[s]);
    float *buf = (float *)ar_alloc(a, sizeof(float) * (len + 1));
    if (!buf) return;
    for (int i = 0; i < len; i++) buf[i] = sh_randf(&seed) * 0.5f;
    int start = bass ? s * (int)(sr * 0.2) : s * (int)(sr * 0.012);
    int p = 0;
    float last = 0;
    for (int i = start; i < n; i++) {
      float v = buf[p];
      int q = p + 1 == len ? 0 : p + 1;
      float nv = 0.4985f * (v + buf[q]);
      buf[p] = nv;
      p = q;
      /* pickup-ish: a little low-pass */
      last += 0.5f * (v - last);
      x[i] += last * (bass ? 0.55f : 0.22f);
    }
  }
}

static void run_chain(slot_t *s, float *L, float *R, int n, const float *in0, const float *side) {
  for (int i = 0; i < s->nb; i++) {
    sh_block *b = &s->b[i];
    if (!b->process) continue;
    b->in0 = in0, b->side = side;
    if (i == s->stereo_from) sh_memcpy(R, L, sizeof(float) * n);
    b->process(b, L, i >= s->stereo_from ? R : 0, n);
  }
  if (s->stereo_from >= s->nb) sh_memcpy(R, L, sizeof(float) * n);
  if (s->cls_db < -0.05f)
    for (int i = 0; i < n; i++) L[i] = bq_run(&s->cls[0], L[i]), R[i] = bq_run(&s->cls[1], R[i]);
}

/* How much stronger the lows (around 120 Hz, or 70 Hz for bass) come out
   than the mids (around 1 kHz), relative to what went in, in dB. */
static double low_vs_mid_db(slot_t *s, const float *x, int n, double sr, int bass, float *L, float *R) {
  bq_t il[2] = {{0}}, ol[2] = {{0}}, im[2] = {{0}}, om[2] = {{0}}; /* filters start from silence */
  for (int k = 0; k < 2; k++) {
    bq_set(&il[k], BQ_BP, sr, bass ? 70 : 120, 0.8, 0), bq_set(&ol[k], BQ_BP, sr, bass ? 70 : 120, 0.8, 0);
    bq_set(&im[k], BQ_BP, sr, 1000, 1.0, 0), bq_set(&om[k], BQ_BP, sr, 1000, 1.0, 0);
  }
  double eil = 1e-12, eol = 1e-12, eim = 1e-12, eom = 1e-12;
  int skip = (int)(sr * 0.08);
  for (int off = 0; off < n; off += 512) {
    int m = n - off < 512 ? n - off : 512;
    sh_memcpy(L, x + off, sizeof(float) * m);
    run_chain(s, L, R, m, x + off, 0);
    for (int i = 0; i < m; i++) {
      float a = bq_run(&il[1], bq_run(&il[0], x[off + i])), b = bq_run(&ol[1], bq_run(&ol[0], L[i]));
      float c = bq_run(&im[1], bq_run(&im[0], x[off + i])), d = bq_run(&om[1], bq_run(&om[0], L[i]));
      if (off + i >= skip) eil += (double)a * a, eol += (double)b * b, eim += (double)c * c, eom += (double)d * d;
    }
  }
  return 10 * sh_log10((eol / eil) / (eom / eim));
}

/* a slot that is playing, fading out, or about to take over from a knob being turned */
static int turning(const sh_engine *e) { return __atomic_load_n(&e->turn.ready, __ATOMIC_ACQUIRE); }
static int busy(const sh_engine *e, int si) { return si == e->active || si == e->prev || (turning(e) && si == e->turn.to); }

int sh_engine_build(sh_engine *e, int si, const char *text) {
  if (!e || si < 0 || si >= SH_SLOTS) return 0;
  slot_t *s = &e->slot[si];
  if (busy(e, si)) return 0; /* never rebuild what is playing */
  static sh_spec sp; /* large; builds are not concurrent */
  if (!sh_parse_spec(text, &sp)) return 0;
  sp.user_gain = e->p[SHP_GAIN], sp.user_bass = e->p[SHP_BASS], sp.user_mid = e->p[SHP_MID], sp.user_treble = e->p[SHP_TREBLE];
  s->user[0] = sp.user_gain, s->user[1] = sp.user_bass, s->user[2] = sp.user_mid, s->user[3] = sp.user_treble;
  s->valid = 0;
  /* 1) build, measure loudness of the dry tone */
  s->cls_db = 0;
  if (!build_into(e, s, &sp, e->ir[si], e->irlen[si])) return 0;
  int n = (int)(e->sr * 0.45);
  float *x = (float *)ar_alloc(&s->ar, sizeof(float) * n);
  float *L = (float *)ar_alloc(&s->ar, sizeof(float) * 512), *R = (float *)ar_alloc(&s->ar, sizeof(float) * 512);
  if (!x || !L || !R) return 0;
  test_signal(x, n, e->sr, sp.bass, &s->ar);
  for (int i = 0; i < s->nb; i++) s->b[i].fxscale = 0, s->b[i].meas = 1;
  /* 0) lows vs mids: if this tone booms (as some Rocksmith gear does here),
     add a low shelf that brings the lows back in line, at most 10 dB */
  {
    double meas = low_vs_mid_db(s, x, n, e->sr, sp.bass, L, R);
    double want = sp.bass ? 4.0 : -3.0;
    double corr = want - meas;
    if (corr > 0) corr = 0;
    if (corr < -10) corr = -10;
    if (!build_into(e, s, &sp, e->ir[si], e->irlen[si])) return 0;
    x = (float *)ar_alloc(&s->ar, sizeof(float) * n);
    L = (float *)ar_alloc(&s->ar, sizeof(float) * 512), R = (float *)ar_alloc(&s->ar, sizeof(float) * 512);
    if (!x || !L || !R) return 0;
    test_signal(x, n, e->sr, sp.bass, &s->ar);
    for (int i = 0; i < s->nb; i++) s->b[i].fxscale = 0, s->b[i].meas = 1;
    s->cls_db = (float)corr;
    for (int k = 0; k < 2; k++) bq_set(&s->cls[k], BQ_LSHELF, e->sr, sp.bass ? 150 : 250, 0.7, corr), bq_reset(&s->cls[k]);
  }
  double acc = 0;
  int cnt = 0, skip = (int)(e->sr * 0.08);
  for (int off = 0; off < n; off += 512) {
    int m = n - off < 512 ? n - off : 512;
    sh_memcpy(L, x + off, sizeof(float) * m);
    run_chain(s, L, R, m, x + off, 0);
    for (int i = 0; i < m; i++)
      if (off + i >= skip) acc += (double)L[i] * L[i] + (double)R[i] * R[i], cnt += 2;
  }
  double rms = cnt ? sh_sqrt(acc / cnt) : 0;
  double target = sp.bass ? 0.19 : 0.16;
  float gain = (float)(rms > 1e-6 ? target / rms : 1);
  if (gain > 30) gain = 30;
  /* 2) build again for a clean state */
  if (!build_into(e, s, &sp, e->ir[si], e->irlen[si])) return 0;
  bq_reset(&s->cls[0]), bq_reset(&s->cls[1]);
  s->out_gain = gain;
  int tl = 0;
  while (text[tl] && tl < (int)sizeof(s->spec_text) - 1) s->spec_text[tl] = text[tl], tl++;
  s->spec_text[tl] = 0;
  s->valid = 1;
  return 1;
}

/* 4.21: a built tone back to how it was just after building: no echoes or reverb left over, no
   loop, freeze or held note still in a pedal. Its loudness isn't measured again (same tone). */
int sh_engine_refresh(sh_engine *e, int si) {
  if (!e || si < 0 || si >= SH_SLOTS) return 0;
  slot_t *s = &e->slot[si];
  if (!s->valid || busy(e, si)) return 0; /* never touch what is playing */
  static sh_spec sp;
  if (!sh_parse_spec(s->spec_text, &sp)) return 0;
  sp.user_gain = s->user[0], sp.user_bass = s->user[1], sp.user_mid = s->user[2], sp.user_treble = s->user[3];
  float gain = s->out_gain;
  s->valid = 0;
  if (!build_into(e, s, &sp, e->ir[si], e->irlen[si])) return 0;
  bq_reset(&s->cls[0]), bq_reset(&s->cls[1]);
  s->out_gain = gain;
  s->valid = 1;
  return 1;
}

int sh_engine_set_ir(sh_engine *e, int si, const float *ir, int len) {
  if (!e || si < 0 || si >= SH_SLOTS) return 0;
  /* the IR lives in the slot's arena tail: store a copy in a fixed region */
  static float store[SH_SLOTS][8192];
  if (len > 8192) len = 8192;
  e->slot[si].ir_id = ++e->ids;
  if (ir && len > 0) {
    sh_memcpy(store[si], ir, sizeof(float) * len);
    e->ir[si] = store[si], e->irlen[si] = len;
  } else {
    e->ir[si] = 0, e->irlen[si] = 0;
  }
  return 1;
}

static char g_nam_err[200];
const char *sh_engine_nam_error(void) { return g_nam_err; }

int sh_engine_set_nam(sh_engine *e, int si, const char *json, int len, int full_rig, float gain_ref, float trim_db) {
  g_nam_err[0] = 0;
  if (!e || si < 0 || si >= SH_SLOTS) return 0;
  slot_t *s = &e->slot[si];
  if (busy(e, si)) { /* never change what is playing */
    const char *m = "that slot is playing";
    int i = 0;
    while (m[i]) g_nam_err[i] = m[i], i++;
    g_nam_err[i] = 0;
    return 0;
  }
  s->nam = 0, s->valid = 0, s->nam_home = -1, s->nam_id = ++e->ids;
  if (!json || len <= 0) return 1;
  /* a room for it that no other tone's capture is in (a turned tone shares its room; there is always one free) */
  int home = 0;
  for (int i = 0; i < SH_SLOTS; i++)
    if (e->slot[i].nam && e->slot[i].nam_home == home) home++, i = -1;
  s->nam = nam_load(json, len, e->nam_mem[home], NAM_BYTES, 0, g_nam_err, sizeof g_nam_err);
  s->nam_home = s->nam ? home : -1;
  s->nam_full = full_rig, s->nam_ref = gain_ref, s->nam_trim = trim_db, s->nam_squash = -1;
  return s->nam != 0;
}

/* ------------------------------------------------------------------ turn -- */
static int same_text(const char *a, const char *b) {
  while (*a && *a == *b) a++, b++;
  return *a == *b;
}

/* the same gear in the same order and places, with the same knobs on it (their settings may differ) */
static int same_gear(const sh_spec *a, const sh_spec *b) {
  if (a->ngear != b->ngear || a->bass != b->bass) return 0;
  for (int i = 0; i < a->ngear; i++) {
    const sh_gear *x = &a->g[i], *y = &b->g[i];
    if (x->slot != y->slot || x->path != y->path || x->nk != y->nk || !same_text(x->key, y->key)) return 0;
    for (int k = 0; k < x->nk; k++)
      if (!same_text(x->k[k].name, y->k[k].name) || x->k[k].lo != y->k[k].lo || x->k[k].hi != y->k[k].hi) return 0;
  }
  return 1;
}

int sh_turn_dry;
static int turn_build(sh_engine *e, slot_t *t, const slot_t *like, const char *text, const float *ir, int irlen) {
  static sh_spec sp;
  if (!sh_parse_spec(text, &sp)) return 0;
  sp.user_gain = e->turn.user[0], sp.user_bass = e->turn.user[1], sp.user_mid = e->turn.user[2], sp.user_treble = e->turn.user[3];
  t->nam = like->nam, t->nam_full = like->nam_full, t->nam_ref = like->nam_ref, t->nam_trim = like->nam_trim, t->nam_squash = like->nam_squash;
  t->nam_id = like->nam_id, t->ir_id = like->ir_id;
  sh_turn_dry = 1;
  int ok = build_into(e, t, &sp, ir, irlen);
  sh_turn_dry = 0;
  if (!ok) return 0;
  int n = 0;
  while (text[n] && n < (int)sizeof(t->spec_text) - 1) t->spec_text[n] = text[n], n++;
  t->spec_text[n] = 0;
  return !text[n];
}

int sh_engine_turn(sh_engine *e, int si, const char *text) {
  if (!e || si < 0 || si >= SH_SLOTS || turning(e)) return 0;
  int from = e->active;
  if (from < 0 || !e->slot[from].valid || busy(e, si)) return 0;
  turn_t *t = &e->turn;
  slot_t *s = &e->slot[from], *to = &e->slot[si], *a = &t->pre[t->flip], *b = &t->pre[t->flip ^ 1];
  static sh_spec old, new;
  if (!sh_parse_spec(s->spec_text, &old) || !sh_parse_spec(text, &new) || !same_gear(&old, &new)) return 0;
  if (s->ar.used > TURN_MOST) return 0;
  const float *u = &e->p[SHP_GAIN];
  int same_user = t->user[0] == u[0] && t->user[1] == u[1] && t->user[2] == u[2] && t->user[3] == u[3];
  /* (turning on from the last step: that step's `now` is this one's `was`, so only one is built) */
  if (same_user && t->now_ok && b->nam_id == s->nam_id && b->ir_id == s->ir_id && same_text(b->spec_text, s->spec_text)) {
    slot_t *x = a;
    a = b, b = x;
    t->flip ^= 1, t->was_ok = 1;
  }
  t->now_ok = 0;
  if (!t->was_ok || !same_user || a->nam_id != s->nam_id || a->ir_id != s->ir_id || !same_text(a->spec_text, s->spec_text)) {
    t->was_ok = 0;
    for (int i = 0; i < 4; i++) t->user[i] = u[i];
    if (!turn_build(e, a, s, s->spec_text, e->ir[from], e->irlen[from])) return 0;
    t->was_ok = 1;
  }
  if (!turn_build(e, b, s, text, e->ir[from], e->irlen[from])) return 0;
  t->now_ok = 1;
  /* all three must be laid out the same */
  size_t used = a->ar.used;
  if (used != b->ar.used || used != s->ar.used || a->ar.sig != b->ar.sig || a->ar.sig != s->ar.sig) return 0;
  if (a->nb != b->nb || a->nb != s->nb || a->stereo_from != b->stereo_from || a->amp != b->amp || a->cab != b->cab) return 0;
  for (int i = 0; i < a->nb; i++)
    if (a->b[i].process != b->b[i].process || a->b[i].user != b->b[i].user || a->b[i].flags != b->b[i].flags || a->b[i].process != s->b[i].process) return 0;
  /* what differs: pointers into the tone's own memory, and what the knob does */
  t->nrun = t->nptr = 0;
  const uint32_t *wa = (const uint32_t *)a->ar.base, *wb = (const uint32_t *)b->ar.base;
  uint32_t nw = (uint32_t)((used + 3) / 4);
  const uint32_t pw = sizeof(void *) / 4;
  for (uint32_t i = 0; i < nw; i++) {
    if (i % pw == 0 && i + pw <= nw) {
      uintptr_t pa = *(const uintptr_t *)(wa + i), pb = *(const uintptr_t *)(wb + i);
      uintptr_t ba = (uintptr_t)a->ar.base, bb = (uintptr_t)b->ar.base;
      if (pa >= ba && pa < ba + used && pb - bb == pa - ba) {
        if (t->nptr >= TURN_PTRS) return 0;
        t->ptr[t->nptr++] = i * 4;
        i += pw - 1;
        continue;
      }
    }
    if (wa[i] == wb[i]) continue;
    if (t->nrun && t->run[t->nrun - 1].at + t->run[t->nrun - 1].n == i) t->run[t->nrun - 1].n++;
    else {
      if (t->nrun >= TURN_RUNS) return 0;
      t->run[t->nrun].at = i, t->run[t->nrun].n = 1, t->nrun++;
    }
  }
  /* the new slot: the same capture and cabinet, and the new settings' own text */
  to->valid = 0;
  sh_memcpy(to->ar.base, b->ar.base, used); /* (only so the memory is at hand when the switch comes) */
  to->nam = s->nam, to->nam_home = s->nam_home, to->nam_id = s->nam_id;
  to->nam_full = s->nam_full, to->nam_ref = s->nam_ref, to->nam_trim = s->nam_trim, to->nam_squash = s->nam_squash;
  if (to->ir_id != s->ir_id) sh_engine_set_ir(e, si, e->ir[from], e->irlen[from]), to->ir_id = s->ir_id;
  sh_memcpy(to->spec_text, b->spec_text, sizeof to->spec_text);
  sh_memcpy(to->amp_name, s->amp_name, sizeof to->amp_name);
  to->bass = s->bass;
  for (int i = 0; i < 4; i++) to->user[i] = t->user[i];
  t->from = from, t->to = si;
  __atomic_store_n(&t->ready, 1, __ATOMIC_RELEASE);
  return 1;
}

/* the switch itself, at the start of a block, once any crossfade is over */
static void turn_go(sh_engine *e) {
  turn_t *t = &e->turn;
  if (!turning(e)) return;
  if (e->p[SHP_BYPASS] > 0.5f) e->xf = 0, e->prev = -1; /* (nothing fades while the tone isn't heard) */
  if (e->xf > 0 && e->prev >= 0) return;
  slot_t *s = &e->slot[t->from], *to = &e->slot[t->to];
  t->done = 0;
  if (e->active == t->from && s->valid) {
    size_t used = s->ar.used;
    uint32_t *w = (uint32_t *)to->ar.base;
    const uint32_t *wa = (const uint32_t *)t->pre[t->flip].ar.base, *wb = (const uint32_t *)t->pre[t->flip ^ 1].ar.base;
    sh_memcpy(to->ar.base, s->ar.base, (used + 15) & ~(size_t)15);
    for (int i = 0; i < t->nptr; i++) {
      uintptr_t *p = (uintptr_t *)(to->ar.base + t->ptr[i]);
      if (*p - (uintptr_t)s->ar.base < used) *p = *p - (uintptr_t)s->ar.base + (uintptr_t)to->ar.base;
    }
    /* a place the sound itself has moved on since (an envelope, a turning wave) goes on from there */
    for (int i = 0; i < t->nrun; i++)
      for (uint32_t k = t->run[i].at, z = k + t->run[i].n; k < z; k++)
        if (w[k] == wa[k]) w[k] = wb[k];
    to->ar.used = used, to->ar.failed = 0, to->ar.sig = s->ar.sig;
    sh_memcpy(to->b, s->b, sizeof(sh_block) * s->nb);
    for (int i = 0; i < s->nb; i++) {
      to->b[i].st = to->ar.base + ((uint8_t *)s->b[i].st - s->ar.base);
      to->b[i].name = t->pre[t->flip ^ 1].b[i].name;
    }
    to->nb = s->nb, to->stereo_from = s->stereo_from, to->amp = s->amp, to->cab = s->cab;
    /* as loud as the tone was: turned up is louder, as on the real thing */
    to->out_gain = s->out_gain;
    to->cls[0] = s->cls[0], to->cls[1] = s->cls[1], to->cls_db = s->cls_db;
    to->valid = 1;
    if (to->amp >= 0 && (t->user[0] != e->p[SHP_GAIN] || t->user[1] != e->p[SHP_BASS] || t->user[2] != e->p[SHP_MID] || t->user[3] != e->p[SHP_TREBLE]))
      amp_user(&to->b[to->amp], e->p[SHP_GAIN], e->p[SHP_BASS], e->p[SHP_MID], e->p[SHP_TREBLE]);
    e->prev = t->from, e->active = t->to;
    e->xf = e->xf_now = (int)(e->sr * TURN_MS / 1000), e->xf_same = 1;
    t->done = 1;
  }
  __atomic_store_n(&t->ready, 0, __ATOMIC_RELEASE);
}

/* 1 while a turn waits for its switch; then sh_engine_turned says if it took */
int sh_engine_turning(const sh_engine *e) { return e ? turning(e) : 0; }
int sh_engine_turned(const sh_engine *e) { return e ? e->turn.done : 0; }

void sh_engine_select(sh_engine *e, int si) {
  if (!e || si < 0 || si >= SH_SLOTS || !e->slot[si].valid || si == e->active) return;
  e->prev = e->active;
  e->active = si;
  e->xf = e->xf_now = e->prev >= 0 ? e->xf_len : 0, e->xf_same = 0;
  if (!e->xf) e->prev = -1;
  for (int i = 0; i < 64; i++) e->p[SHP_SHOW0 + i] = 0; /* the new tone shows its own */
}

void sh_engine_mouth(sh_engine *e, const float *mic) {
  if (e) e->mouth = mic;
}
const float *sh_engine_show(const sh_engine *e) { return e ? e->p + SHP_SHOW0 : 0; }

int sh_engine_selected(const sh_engine *e) { return e ? e->active : -1; }

const char *sh_engine_describe(sh_engine *e, int si) {
  if (!e || si < 0 || si >= SH_SLOTS || !e->slot[si].valid) return "";
  return e->slot[si].amp_name;
}

void sh_engine_param(sh_engine *e, int id, float v) {
  if (!e || id < 0 || id >= SHP_SHOW0) return; /* what the pedals show is theirs to write */
  e->p[id] = v;
  if (id == SHP_GATE) { /* 0 = auto, + = stronger (dB), -30 or lower = off */
    e->gate_live[2] = v <= -30 ? 1.f : 0.f;
    e->gate_live[1] = v <= -30 ? 0.f : (float)sh_clamp(v, -20, 20);
  }
  if (id == SHP_INPUT) e->in_g_t = (float)sh_db2lin((sh_clamp(v, 0, 1) - 0.5) * 24);
  if (id == SHP_VOLUME) {
    /* 0.7 is unity; above it the knob adds up to +12 dB so the guitar can sit
       well on top of a loud song (the limiter keeps it clean) */
    double c = sh_clamp(v, 0, 1);
    if (c <= 0.7) {
      double x = c / 0.7;
      e->vol_g_t = (float)(x * x);
    } else
      e->vol_g_t = (float)sh_db2lin((c - 0.7) / 0.3 * 12);
  }
  if (id == SHP_DROP) {
    int st = (int)(v + 0.5f);
    if (st < 0) st = 0;
    if (st > 12) st = 12;
    if (st) e->dr_ratio = (float)sh_exp(-st / 12.0 * 0.6931471805599453), e->dr_on = st;
    e->dr_mix_t = st ? 1.0f : 0.0f;
  }
  if (id == SHP_ROOM) e->rm_amt = (float)sh_clamp(v, 0, 1);
  if (id == SHP_FX)
    for (int s = 0; s < SH_SLOTS; s++)
      for (int i = 0; i < e->slot[s].nb; i++) e->slot[s].b[i].fxscale = v * 2;
  if (id == SHP_GAIN || id == SHP_BASS || id == SHP_MID || id == SHP_TREBLE)
    for (int s = 0; s < SH_SLOTS; s++)
      if (e->slot[s].valid && e->slot[s].amp >= 0) amp_user(&e->slot[s].b[e->slot[s].amp], e->p[SHP_GAIN], e->p[SHP_BASS], e->p[SHP_MID], e->p[SHP_TREBLE]);
}

static inline float limit(float x) {
  /* soft knee at -3 dBFS, ceiling just under 0 dBFS */
  const float k = 0.708f;
  float a = sh_fabsf(x);
  if (a <= k) return x;
  float y = k + (0.98f - k) * sh_tanhf((a - k) / (0.98f - k));
  return x < 0 ? -y : y;
}

/* ---------------------------------------------------------------- drop --
 * A low-latency polyphonic pitch drop: the input is read back slower through
 * a short delay line; when the delay grows too long the read head jumps
 * forward to the best-matching point (so the splice lands in phase) and the
 * two heads crossfade. Delay varies with splice alignment (roughly 4–44 ms).
 * Search spans a low E bass period; correlated heads use unity-sum fades. */
#define DR_MIN_MS 3.5
#define DR_SEARCH_MS 26.0
#define DR_SPAN_MS 6.0
#define DR_XF_MS 8.0

static inline float dr_read(const sh_engine *e, double pos) {
  int i = (int)pos;
  if (pos < i) --i; /* floor, including initial negative read positions */
  float f = (float)(pos - i);
  float a = e->dr_buf[i & (DR_LEN - 1)], b = e->dr_buf[(i + 1) & (DR_LEN - 1)];
  return a + (b - a) * f;
}

static void dr_splice(sh_engine *e, double now) {
  double k = e->sr / 1000.0;
  double r = e->dr_ratio;
  int xf = (int)(DR_XF_MS * k);
  double dmin = DR_MIN_MS * k + xf * r;
  int search = (int)(DR_SEARCH_MS * k);
  double cur = e->dr_rp[0];
  /* candidates: new head positions with delay in [dmin, dmin + search] */
  double best = -1e30, bestpos = now - dmin - search * 0.5;
  int cmp = xf < 64 ? 64 : xf;
  for (int d = 0; d <= search; d += 2) {
    double pos = now - dmin - d;
    double c = 0, en = 1e-9;
    for (int j = 0; j < cmp; j += 4) {
      float a = dr_read(e, cur + j * r), b = dr_read(e, pos + j * r);
      c += (double)a * b, en += (double)b * b;
    }
    double sc = c / sh_sqrt(en);
    if (sc > best) best = sc, bestpos = pos;
  }
  e->dr_rp[1] = cur;     /* the old head keeps going while it fades out */
  e->dr_rp[0] = bestpos; /* the new head fades in */
  e->dr_xf = xf;
}

static void drop_process(sh_engine *e, float *x, int n) {
  if (e->dr_mix <= 0 && e->dr_mix_t <= 0) {
    /* keep the buffer filled so turning it on is seamless */
    for (int i = 0; i < n; i++) e->dr_buf[e->dr_w++ & (DR_LEN - 1)] = x[i];
    e->dr_rp[0] = e->dr_w - DR_MIN_MS * e->sr / 1000.0 - 64;
    e->dr_xf = 0;
    return;
  }
  double k = e->sr / 1000.0;
  double r = e->dr_ratio;
  double dmax = DR_MIN_MS * k + DR_XF_MS * k + DR_SEARCH_MS * k + DR_SPAN_MS * k;
  int xf_len = (int)(DR_XF_MS * k);
  for (int i = 0; i < n; i++) {
    float dry = x[i];
    e->dr_buf[e->dr_w & (DR_LEN - 1)] = dry;
    double now = (double)e->dr_w;
    e->dr_w++;
    if (e->dr_xf <= 0 && now - e->dr_rp[0] > dmax) dr_splice(e, now);
    float y = dr_read(e, e->dr_rp[0]);
    if (e->dr_xf > 0) {
      float t = (float)e->dr_xf / xf_len; /* 1 → 0 */
      /* These are phase-aligned copies, not independent sources. Equal-power
       * gains sum to sqrt(2) at mid-fade and pulse the amp drive by +3 dB.
       * Smooth unity-sum weights preserve amplitude without sharp fade edges. */
      t = t * t * (3 - 2 * t);
      y = y * (1 - t) + dr_read(e, e->dr_rp[1]) * t;
      e->dr_rp[1] += r;
      e->dr_xf--;
    }
    e->dr_rp[0] += r;
    e->dr_mix += 0.003f * (e->dr_mix_t - e->dr_mix);
    if (e->dr_mix_t <= 0 && e->dr_mix < 1e-4f) e->dr_mix = 0;
    if (e->dr_mix_t >= 1 && e->dr_mix > 1 - 1e-4f) e->dr_mix = 1;
    x[i] = dry + (y - dry) * e->dr_mix;
  }
  if (e->dr_w > 0x40000000) { /* keep positions small */
    int sh = 0x20000000;
    e->dr_w -= sh, e->dr_rp[0] -= sh, e->dr_rp[1] -= sh;
  }
}

/* ---------------------------------------------------------------- room -- */
static void room_process(sh_engine *e, float *L, float *R, int n, int bass) {
  float amt = e->rm_amt * (bass ? 0.35f : 1.0f);
  float wet = amt * 0.32f;
  for (int i = 0; i < n; i++) {
    float m = 0.5f * (L[i] + R[i]);
    float s = op_lp(&e->rm_lp, m);
    s = s - op_lp(&e->rm_hp, s);
    e->rm_buf[e->rm_w & (RM_LEN - 1)] = s;
    float wl = 0, wr = 0;
    for (int t = 0; t < 6; t++) {
      wl += e->rm_buf[(e->rm_w - e->rm_tl[t]) & (RM_LEN - 1)] * e->rm_g[t];
      wr += e->rm_buf[(e->rm_w - e->rm_tr[t]) & (RM_LEN - 1)] * e->rm_g[t];
    }
    e->rm_w++;
    /* one short allpass per side for a little diffusion */
    for (int c = 0; c < 2; c++) {
      float *ap = e->rm_ap[c];
      int len = e->rm_api[c];
      int idx = (e->rm_w) % len;
      float in = c ? wr : wl;
      float d = ap[idx];
      float o = -0.6f * in + d;
      ap[idx] = in + 0.6f * o;
      if (c) wr = o; else wl = o;
    }
    L[i] += wl * wet;
    R[i] += wr * wet;
  }
}

/* The noise floor: a 400 ms stretch of steady, quiet input well below the playing is noise. */
static void floor_frame(sh_engine *e, float db) {
  e->nf_frame[e->nf_i] = db;
  e->nf_i = (e->nf_i + 1) % 40;
  if (e->nf_n < 40) e->nf_n++;
  if (db > e->nf_recent) e->nf_recent = db;
  else e->nf_recent -= 0.01f; /* 1 dB a second */
  if (e->nf_recent < -24) e->nf_recent = -24;
  if (e->nf_n < 40) return;
  float lo = 1e9f, hi = -1e9f, a = 0, b = 0;
  for (int k = 0; k < 40; k++) {
    float v = e->nf_frame[(e->nf_i + k) % 40]; /* oldest first */
    if (v < lo) lo = v;
    if (v > hi) hi = v;
    if (k < 20) a += v; else b += v;
  }
  a /= 20, b /= 20;
  float level = 0.5f * (a + b);
  if (hi - lo > 4 || sh_fabsf(b - a) > 1.0f || level > e->nf_recent - 34 || level < -140) return;
  float *f = &e->gate_live[0];
  if (*f < -150) *f = level;
  else *f += (level < *f ? 0.3f : 0.03f) * (level - *f); /* down fast, up slowly */
}

void sh_engine_process(sh_engine *e, const float *in, float *outL, float *outR, int n) {
  if (n > SH_MAX_BLOCK) n = SH_MAX_BLOCK;
#if defined(__SSE__) || defined(__x86_64__)
  /* tiny numbers left as a sound dies away are very slow on x86: treat them as zero (this thread) */
  __builtin_ia32_ldmxcsr(__builtin_ia32_stmxcsr() | 0x8040);
#endif
  for (int i = 0; i < n; i++) {
    e->in_g += 0.002f * (e->in_g_t - e->in_g);
    float x = op_hp(&e->dc, in[i]) * e->in_g;
    e->inb[i] = x;
    float ax = sh_fabsf(x);
    if (ax > e->nf_pk) e->nf_pk = ax;
    if (++e->nf_pos >= (int)(e->sr * 0.01)) {
      floor_frame(e, e->nf_pk > 1e-9f ? (float)sh_lin2db(e->nf_pk) : -180.f);
      e->nf_pk = 0, e->nf_pos = 0;
    }
    float a = sh_fabsf(in[i]);
    if (a > e->m_inpk) e->m_inpk = a;
    e->m_in2 += (double)in[i] * in[i];
  }
  drop_process(e, e->inb, n);
  turn_go(e);
  if (e->p[SHP_BYPASS] > 0.5f || e->active < 0) {
    for (int i = 0; i < n; i++) outL[i] = outR[i] = e->p[SHP_BYPASS] > 0.5f ? e->inb[i] : 0;
  } else {
    slot_t *s = &e->slot[e->active];
    sh_memcpy(e->bufL, e->inb, sizeof(float) * n);
    run_chain(s, e->bufL, e->bufR, n, e->inb, e->mouth);
    float g = s->out_gain;
    if (e->xf > 0 && e->prev >= 0) {
      slot_t *p = &e->slot[e->prev];
      sh_memcpy(e->pL, e->inb, sizeof(float) * n);
      run_chain(p, e->pL, e->pR, n, e->inb, e->mouth);
      for (int i = 0; i < n; i++) {
        float t = e->xf > 0 ? (float)e->xf / e->xf_now : 0;
        if (e->xf > 0) e->xf--;
        float a, b;
        if (e->xf_same) b = t * t * (3 - 2 * t), a = 1 - b;
        else a = sh_sqrtf(1 - t), b = sh_sqrtf(t);
        outL[i] = e->bufL[i] * g * a + e->pL[i] * p->out_gain * b;
        outR[i] = e->bufR[i] * g * a + e->pR[i] * p->out_gain * b;
      }
      if (e->xf <= 0) e->prev = -1;
    } else {
      for (int i = 0; i < n; i++) outL[i] = e->bufL[i] * g, outR[i] = e->bufR[i] * g;
    }
  }
  if (e->active >= 0 && e->p[SHP_BYPASS] <= 0.5f && e->rm_amt > 0.001f) room_process(e, outL, outR, n, e->slot[e->active].bass);
  for (int i = 0; i < n; i++) {
    e->vol_g += 0.002f * (e->vol_g_t - e->vol_g);
    float l = limit(outL[i] * e->vol_g), r = limit(outR[i] * e->vol_g);
    outL[i] = l, outR[i] = r;
    float a = sh_fabsf(l) > sh_fabsf(r) ? sh_fabsf(l) : sh_fabsf(r);
    if (a > e->m_outpk) e->m_outpk = a;
    e->m_out2 += 0.5 * ((double)l * l + (double)r * r);
  }
  e->m_n += n;
  if (e->gate_live[3] > 0.5f) e->gate_open = 1; /* open at some point since the last read */
}

void sh_engine_meters(sh_engine *e, float out[5]) {
  double n = e->m_n ? e->m_n : 1;
  out[0] = (float)sh_sqrt(e->m_in2 / n);
  out[1] = e->m_inpk;
  out[2] = (float)sh_sqrt(e->m_out2 / n);
  out[3] = e->m_outpk;
  out[4] = e->gate_open;
  e->m_in2 = e->m_out2 = 0, e->m_inpk = e->m_outpk = 0, e->m_n = 0, e->gate_open = 0;
}
