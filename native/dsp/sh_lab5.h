/*
 * 4.36: The Lab, part 5: Mouthpiece (talk box), Chop Shop (rhythmic slicer), Howlback (feedback
 * on a held note) and Carousel (rotary speaker).
 */

/* ----------------------------------------------------------- MOUTHPIECE -- */
/* A talk box. A small gritty amp (Gain) drives the guitar up a tube into the mouth, and the mouth
   shapes it into words. With the singer's microphone on, the mouth is yours: what you mouth into
   the microphone (its vowels and closings, read in 20 bands every few milliseconds) is put on the
   guitar, so the guitar talks. The microphone itself is never heard, only the shaped guitar; a
   silent microphone is a shut mouth (the guitar muffled). With no microphone, each pick moves the
   mouth through a word, "oo-WAH-ow" (Tone low) or "yeah" (Tone high), faster and wider the harder
   and quicker you play. Tone: how bright the mouth is (and the sibilance). Volume: the output. */
#define MP_NB 20
/* vowels: the first three formants (Hz) of a grown-up voice */
enum { MP_U, MP_O, MP_A, MP_E, MP_I };
static const float MP_VOW[5][3] = {{300, 870, 2240}, {450, 800, 2830}, {730, 1090, 2440}, {530, 1840, 2480}, {270, 2290, 3010}};
/* the two words: (vowel, where in the word 0..1) */
static const float MP_WORD[2][4][2] = {{{MP_U, 0}, {MP_A, 0.28f}, {MP_A, 0.55f}, {MP_O, 1}}, {{MP_I, 0}, {MP_E, 0.22f}, {MP_A, 0.55f}, {MP_A, 1}}};

typedef struct {
  wk_c c;
  wk_onset on;
  wk_keeper kp;
  op_t hp, lp;
  svf_t fm[3];                     /* the picked mouth: three formants */
  svf_t bm[MP_NB], bc[MP_NB];      /* the microphone's bands and the guitar's */
  env_t em[MP_NB], ec[MP_NB];
  float bf[MP_NB], tilt[MP_NB], shut[MP_NB], gk[MP_NB], gs, os, osk;
  float f[3], fk, open, ok_, mlv, mla, clv, cla, drive, vol, tone, scale, h, wt;
  int word, cnt, since, dur, started;
} mouth_t;

static void mp_vowel(const mouth_t *s, float pos, float open, float out[3]) {
  const float(*w)[2] = MP_WORD[s->word];
  int k = 0;
  while (k < 2 && pos > w[k + 1][1]) k++;
  float t = (pos - w[k][1]) / (w[k + 1][1] - w[k][1] + 1e-6f);
  t = wk_smooth(t);
  for (int i = 0; i < 3; i++) {
    float a = MP_VOW[(int)w[k][0]][i], b = MP_VOW[(int)w[k + 1][0]][i];
    float v = wk_lerpf(a, b, t);
    v = wk_lerpf(MP_VOW[MP_U][i], v, open); /* not all the way open on a soft pick */
    out[i] = i ? v * s->scale : v;
  }
}

static float mouth_run(wk_c *c, float x, float in0, float *dry) {
  mouth_t *s = (mouth_t *)c;
  (void)in0, (void)dry;
  /* the driver amp: a little gritty, a little lopsided, then the tube's own top end off */
  float u = op_hp(&s->hp, x) * s->drive;
  float car = op_lp(&s->lp, sh_tanhf(u + 0.25f) - 0.2449187f);
  float y = 0;
  if (c->side) {
    /* the singer's mouth: each band's share of the voice, put on the same band of the guitar */
    float m = c->sv;
    s->mlv += s->mla * (m * m - s->mlv);
    s->clv += s->cla * (car * car - s->clv);
    if (++s->cnt >= WK_CR) {
      s->cnt = 0;
      float lv = sh_sqrtf(s->mlv), top = 1e-6f;
      for (int k = 0; k < MP_NB; k++)
        if (s->em[k].env > top) top = s->em[k].env;
      /* open: the voice is there (a gate a little above the room's hiss) */
      float o = (lv - 0.002f) / 0.006f;
      o = o < 0 ? 0 : o > 1 ? 1 : o;
      s->open = o;
      float cl = sh_sqrtf(s->clv) + 1e-5f;
      for (int k = 0; k < MP_NB; k++) {
        float shape = s->em[k].env / top;
        shape *= sh_sqrtf(shape); /* a little sharper than the voice, so the vowels stand out */
        /* the guitar's bands evened out a little, so the mouth's shape is what you hear */
        float w = cl / (s->ec[k].env + 0.05f * cl);
        w = sh_sqrtf(w);
        s->gk[k] = (o * shape * s->tilt[k] + (1 - o) * s->shut[k]) * w;
      }
    }
    for (int k = 0; k < MP_NB; k++) {
      env_run(&s->em[k], wk_bp(&s->bm[k], m));
      float b = wk_bp(&s->bc[k], car);
      env_run(&s->ec[k], b);
      y += s->gk[k] * b;
    }
    y *= 0.5f;
  } else {
    /* no microphone: the picking moves the mouth */
    if (wk_onset_run(&s->on, x)) {
      float e = s->on.fast.env;
      float h = (sh_lin2db_fast(e) + 40.f) / 30.f;
      s->h = h < 0 ? 0 : h > 1 ? 1 : h;
      float gap = (float)s->since / (float)c->sr;
      if (!s->started) gap = 0.6f;
      float d = 0.75f * gap;
      d = d < 0.12f ? 0.12f : d > 0.7f ? 0.7f : d;
      d *= 1.2f - 0.5f * s->h; /* hard picks open quicker */
      s->dur = (int)(d * c->sr);
      s->since = 0, s->started = 1;
    }
    if (s->since < (1 << 28)) s->since++;
    if (++s->cnt >= WK_CR) {
      s->cnt = 0;
      float t[3];
      if (s->started) {
        float pos = (float)s->since / (float)(s->dur + 1);
        mp_vowel(s, pos > 1 ? 1 : pos, 0.55f + 0.45f * s->h, t);
      } else
        for (int i = 0; i < 3; i++) t[i] = MP_VOW[MP_U][i] * (i ? s->scale : 1);
      static const float Q[3] = {5, 8, 11};
      for (int i = 0; i < 3; i++) {
        s->f[i] += s->fk * (t[i] - s->f[i]);
        wk_set(&s->fm[i], c->sr, s->f[i] * (c->bass ? 0.85f : 1.f), Q[i]);
      }
    }
    y = wk_bp(&s->fm[0], car) + 0.6f * wk_bp(&s->fm[1], car) + (0.2f + 0.3f * s->tone) * wk_bp(&s->fm[2], car);
  }
  y = wk_keep(&s->kp, x, y);
  /* a shut mouth is quieter as well as muffled */
  if (c->side) s->os += s->osk * (0.4f + 0.6f * s->open - s->os), y *= s->os;
  return y * s->vol;
}

static wk_c *mouth_build(const sh_gear *g, sh_arena *a, double sr, int bass, const float *live) {
  mouth_t *s = (mouth_t *)ar_alloc(a, sizeof(mouth_t));
  if (!s) return 0;
  wk_base(&s->c, WK_MOUTHPIECE, g, sr, bass, live, 1.f);
  float gain = (float)sh_clamp(wk_raw(g, "gain", 5) / 10.0, 0, 1);
  s->tone = (float)sh_clamp(wk_raw(g, "tone", 5) / 10.0, 0, 1);
  float v = (float)sh_clamp(wk_raw(g, "volume", 5), 0, 10);
  s->vol = v <= 5 ? (v / 5) * (v / 5) : 1.f + (v - 5) / 5 * 1.8f; /* 5 = as loud as you came in, 10 = about +9 dB */
  s->drive = 1.5f + 28.f * gain * gain;
  s->word = s->tone > 0.5f ? 1 : 0;
  s->scale = 0.88f + 0.3f * s->tone;
  op_lp_set(&s->hp, sr, bass ? 50 : 110);
  op_lp_set(&s->lp, sr, 4500 + 3500 * s->tone);
  wk_onset_init(&s->on, sr, bass, 0.003f);
  wk_keep_init(&s->kp, sr);
  s->fk = 1.f - (float)sh_exp(-WK_CR / (0.004 * sr)); /* the mouth moves in about 4 ms */
  for (int i = 0; i < 3; i++) s->f[i] = MP_VOW[MP_U][i] * (i ? s->scale : 1), wk_set(&s->fm[i], sr, s->f[i], 5);
  /* twenty bands from 160 Hz to 7 kHz, as a vocoder's */
  for (int k = 0; k < MP_NB; k++) {
    float f = 160.f * (float)sh_pow(7000.0 / 160.0, k / (double)(MP_NB - 1));
    s->bf[k] = f;
    wk_set(&s->bm[k], sr, f, 5);
    wk_set(&s->bc[k], sr, f, 5);
    env_set(&s->em[k], sr, 1, 8);  /* the voice: quick (about 10 ms behind your mouth) */
    env_set(&s->ec[k], sr, 3, 40); /* the guitar: steadier */
    /* Tone: the top bands up or down (sibilance), up to 6 dB an octave above or below 1 kHz */
    float oct = (float)(sh_log(f / 1000.0) / 0.6931471805599453);
    s->tilt[k] = (float)sh_db2lin(sh_clamp(oct * (s->tone - 0.5f) * 10.f, -18, 12));
    /* the shut mouth: only the lows get out, muffled */
    s->shut[k] = f < 300 ? 0.8f : 0.8f * (300.f / f) * (300.f / f);
  }
  s->mla = wk_k(sr, 0.005), s->cla = wk_k(sr, 0.05);
  s->os = 0.4f, s->osk = wk_k(sr, 0.006);
  s->c.run = mouth_run;
  return &s->c;
}

/* ------------------------------------------------------------ CHOP SHOP -- */
/* A rhythmic slicer: your playing cut into steps in time with the song. Pattern: eight patterns of
   eight steps (the lights show it, the step playing now lit brightest). Rate: how long a step is,
   a quarter, eighth, eighth triplet, sixteenth, sixteenth triplet or thirty-second note, from the
   song's tempo or a tapped one. TAP: tap the beat (it takes over from the song's tempo until the
   song's tempo changes, or you hold TAP for a second); the pattern starts again on your last tap.
   Depth: how far each cut goes (0: nothing cut). Every cut fades in 2 ms, so nothing clicks. */
static const uint8_t CH_PAT[8] = {0xFF, 0x55, 0x49, 0x77, 0xDD, 0x33, 0x59, 0x0F};
static const float CH_SPB[6] = {1, 2, 3, 4, 6, 8}; /* steps a beat */
typedef struct {
  wk_c c;
  double ph, now, tap_at, iv[3];
  float depth, spb, tap_bpm, song_at, hold;
  int pat, niv;
} chop_t;

static float chop_run(wk_c *c, float x, float in0, float *dry) {
  chop_t *s = (chop_t *)c;
  (void)in0, (void)dry;
  double sr = c->sr;
  s->now += 1;
  float song = lab_tempo(c);
  if (lab_tap(c, 0)) {
    double d = s->now - s->tap_at;
    if (s->tap_at > 0 && d > 0.2 * sr && d < 2.0 * sr) {
      /* a steady run of taps is averaged; a tap well off the run starts a new one */
      if (s->niv && (d > 1.3 * s->iv[0] || d < 0.77 * s->iv[0])) s->niv = 0;
      s->iv[2] = s->iv[1], s->iv[1] = s->iv[0], s->iv[0] = d;
      if (s->niv < 3) s->niv++;
      double m = 0;
      for (int i = 0; i < s->niv; i++) m += s->iv[i];
      m /= s->niv;
      s->tap_bpm = (float)(60.0 * sr / m);
      s->song_at = song;
      s->ph = 0; /* the pattern starts on the tap */
    } else
      s->niv = 0;
    s->tap_at = s->now;
  }
  /* hold TAP for a second: back to the song's tempo */
  s->hold = lab_on(c, 0) ? s->hold + 1 : 0;
  if (s->hold > sr) s->tap_bpm = 0, s->niv = 0;
  if (s->tap_bpm > 0 && sh_fabsf(song - s->song_at) > 0.5f) s->tap_bpm = 0, s->niv = 0; /* the song changed tempo */
  float bpm = s->tap_bpm > 0 ? s->tap_bpm : song;
  double S = sr * 60.0 / (bpm * s->spb); /* samples a step */
  int step = (int)s->ph;
  double pos = (s->ph - step) * S;
  step &= 7;
  int on = (CH_PAT[s->pat] >> step) & 1, nx = (CH_PAT[s->pat] >> ((step + 1) & 7)) & 1;
  double r = 0.002 * sr;
  if (r > 0.1 * S) r = 0.1 * S;
  /* open centred on the step's start, shut centred on its middle */
  float g = 0;
  if (on) {
    float a = wk_smooth((float)((pos + 0.5 * r) / r)), b = wk_smooth((float)((0.5 * S - pos + 0.5 * r) / r));
    g = a < b ? a : b;
  }
  if (nx) {
    float a = wk_smooth((float)((pos - S + 0.5 * r) / r));
    if (a > g) g = a;
  }
  s->ph += 1.0 / S;
  if (s->ph >= 8) s->ph -= 8;
  *c->show = (float)(CH_PAT[s->pat] * 16 + step + 1);
  return x * (1.f - s->depth * (1.f - g));
}

static wk_c *chop_build(const sh_gear *g, sh_arena *a, double sr, int bass, const float *live) {
  chop_t *s = (chop_t *)ar_alloc(a, sizeof(chop_t));
  if (!s) return 0;
  wk_base(&s->c, WK_CHOPSHOP, g, sr, bass, live, 1.f);
  s->c.clean = 1; /* only louder or softer */
  s->pat = wk_sw(g, "pattern", 0, 8);
  s->spb = CH_SPB[wk_sw(g, "rate", 3, 6)];
  s->depth = (float)sh_clamp(wk_raw(g, "depth", 100) / 100.0, 0, 1);
  s->c.run = chop_run;
  return &s->c;
}

/* ------------------------------------------------------------- HOWLBACK -- */
/* Feedback on a held note, as from an amp turned up loud: hold a note and, after Onset, it blooms
   into a singing tone at the note (Root), an octave up, an octave and a fifth up, or two octaves
   up (Harmonic). It is the string's own note fed round a loop: a narrow filter on the note, its
   level held steady, and folded up to the harmonic, so it locks to what you play. A new pick
   breaks it off (it blooms again if you hold on); stop the note and it stops. Gain: how strong
   and how driven it is. HOLD (lit): the feedback now, and kept going on its own even after the
   note stops, at a fixed level (it never runs away). The meter shows it. */
typedef struct {
  wk_c c;
  wk_trk trk;
  wk_onset on;
  svf_t res;
  float ms, msa, gain, A, drv, bl, bup, bhold, bdn, f, fk, rms, ra, lv, seed, pk, pkd;
  int mult, t, onset_n, cnt;
} howl_t;

static float howl_run(wk_c *c, float x, float in0, float *dry) {
  howl_t *s = (howl_t *)c;
  (void)dry;
  wk_trk_run(&s->trk, in0);
  float lv = wk_level(&s->ms, s->msa, x);
  int hold = lab_on(c, 0);
  int sounding = lv > 0.0025f;
  /* how loud you play: up at once, down slowly (held while HOLD is lit), so the howl sits at
     your playing level, like an amp's feedback, whatever the input */
  if (lv > s->pk) s->pk = lv;
  else if (!hold) s->pk += s->pkd * (lv - s->pk);
  if (wk_onset_run(&s->on, x)) s->t = 0, s->bl *= hold ? 1.f : 0.f; /* a new pick breaks it off */
  if (sounding) s->t++;
  else s->t = 0;
  if (s->trk.valid && s->trk.f0 > 20) {
    if (s->trk.newnote || s->f <= 0) s->f = s->trk.f0; /* the loop's filter sits on the note */
    else s->f += s->fk * (s->trk.f0 - s->f);
  }
  s->trk.newnote = 0;
  float want = 0;
  if (s->f > 0 && (hold || (sounding && s->t > s->onset_n))) want = 1;
  s->bl += (want > s->bl ? (hold ? s->bhold : s->bup) : s->bdn) * (want - s->bl);
  if (++s->cnt >= WK_CR && s->f > 0) s->cnt = 0, wk_set(&s->res, c->sr, s->f, 25);
  /* the loop: the string's note through a narrow filter, its own output fed back in while it
     howls, and its level held at one (so it can't run away) */
  float u0 = s->rms > 1e-9f ? s->seed : 0;
  float fb = s->bl > 0.02f ? 1.5f * u0 : 0.f;
  if (hold && s->rms < 1e-7f) fb += 1e-4f; /* a breath to start it from silence */
  float r = wk_bp(&s->res, x + fb);
  s->rms += s->ra * (r * r - s->rms);
  float n = 1.4142f * sh_sqrtf(s->rms);
  float u = r / (n > 1e-5f ? n : 1e-5f);
  u = u > 1 ? 1 : u < -1 ? -1 : u; /* a clean sine, so the folding below lands on one harmonic */
  s->seed = u;
  /* folded up to the harmonic (Chebyshev: the same note, 2, 3 or 4 times as high, in step) */
  float v;
  switch (s->mult) {
    case 2: v = 2 * u * u - 1; break;
    case 3: v = u * (4 * u * u - 3); break;
    case 4: v = 8 * u * u * (u * u - 1) + 1; break;
    default: v = u;
  }
  v = lab_sat(v, s->drv);
  float y = s->bl * s->A * s->pk * v;
  *c->show = s->bl * s->gain;
  return y;
}

static wk_c *howl_build(const sh_gear *g, sh_arena *a, double sr, int bass, const float *live) {
  howl_t *s = (howl_t *)ar_alloc(a, sizeof(howl_t));
  if (!s) return 0;
  wk_base(&s->c, WK_HOWLBACK, g, sr, bass, live, 1.f);
  s->c.add = 1; /* on top of your playing */
  s->gain = (float)sh_clamp(wk_raw(g, "gain", 6) / 10.0, 0, 1);
  s->A = 1.6f * s->gain; /* times your playing level */
  s->drv = 1.f + 2.5f * s->gain;
  static const int M[4] = {1, 2, 3, 4};
  s->mult = M[wk_sw(g, "harmonic", 1, 4)];
  s->onset_n = (int)(sh_clamp(wk_raw(g, "onset", 1.0f), 0.1, 5) * sr);
  wk_trk_init(&s->trk, sr, bass);
  wk_onset_init(&s->on, sr, bass, 0.004f);
  s->msa = wk_k(sr, 0.012); /* quick, so a stopped note stops it within about a tenth of a second */
  s->bup = wk_k(sr, 0.25), s->bhold = wk_k(sr, 0.08), s->bdn = wk_k(sr, 0.03);
  s->fk = wk_k(sr, 0.02);
  s->pkd = wk_k(sr, 3.0);
  s->ra = wk_k(sr, 0.004);
  s->c.run = howl_run;
  return &s->c;
}

/* ------------------------------------------------------------- CAROUSEL -- */
/* A rotary speaker cabinet: a bright horn and a deep drum, split at 800 Hz, each spinning, so the
   sound comes and goes (louder facing you) and bends in pitch as it swings past (Doppler). SLOW /
   FAST: the horn turns about 0.8 or 6.7 times a second, the drum 0.7 or 5.8, flipped while you
   play. Rise: how long the drum takes to get up to speed or slow down (the light horn takes about
   a third of that). Balance: more drum or more horn. Mono, like the rest of the pedals. */
typedef struct {
  wk_c c;
  svf_t xo;
  dl_t dh, dd;
  float hs, ds, hk, dk, hph, dph, gh, gdr, base;
} carou_t;

static float carou_run(wk_c *c, float x, float in0, float *dry) {
  carou_t *s = (carou_t *)c;
  (void)in0, (void)dry;
  int fast = c->lval > 0.5f;
  s->hs += s->hk * ((fast ? 6.7f : 0.8f) - s->hs);
  s->ds += s->dk * ((fast ? 5.8f : 0.7f) - s->ds);
  float isr = 1.f / (float)c->sr;
  s->hph += s->hs * isr;
  if (s->hph >= 1) s->hph -= 1;
  s->dph += s->ds * isr;
  if (s->dph >= 1) s->dph -= 1;
  float lp, bp, hp;
  svf_run(&s->xo, x, &lp, &bp, &hp);
  dl_push(&s->dh, hp);
  dl_push(&s->dd, lp);
  float sr = (float)c->sr;
  /* the delay swings with the rotor (Doppler); loudest a quarter turn later, facing you */
  float horn = dl_tapf(&s->dh, sr * (s->base + 0.00045f * sh_sin01(s->hph))) * (1.f - 0.6f * (0.5f + 0.5f * sh_sin01(s->hph + 0.25f)));
  float drum = dl_tapf(&s->dd, sr * (s->base + 0.00025f * sh_sin01(s->dph))) * (1.f - 0.35f * (0.5f + 0.5f * sh_sin01(s->dph + 0.25f)));
  return 1.25f * (s->gh * horn + s->gdr * drum);
}

static wk_c *carou_build(const sh_gear *g, sh_arena *a, double sr, int bass, const float *live) {
  carou_t *s = (carou_t *)ar_alloc(a, sizeof(carou_t));
  if (!s) return 0;
  wk_base(&s->c, WK_CAROUSEL, g, sr, bass, live, 1.f);
  float rise = (float)sh_clamp(wk_raw(g, "rise", 2.5f), 0.2, 8);
  /* Rise: the drum gets 95% of the way in that time (three time constants), the horn in a third */
  s->dk = wk_k(sr, rise / 3.0), s->hk = wk_k(sr, rise / 9.0);
  float b = (float)sh_clamp(wk_raw(g, "balance", 50) / 50.0 - 1.0, -1, 1); /* -1 drum .. +1 horn */
  s->gh = b < 0 ? 1 + b : 1, s->gdr = b > 0 ? 1 - b : 1;
  int fast = s->c.live[SHP_LABV0 + WK_CAROUSEL] > 0.5f;
  s->hs = fast ? 6.7f : 0.8f, s->ds = fast ? 5.8f : 0.7f; /* a new tone starts at speed */
  s->base = 0.0008f;
  wk_set(&s->xo, sr, 800 * s->c.fs, 0.7);
  if (!dl_init(&s->dh, a, (int)(sr * 0.004) + 8) || !dl_init(&s->dd, a, (int)(sr * 0.004) + 8)) return 0;
  s->c.run = carou_run;
  return &s->c;
}
