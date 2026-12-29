/*
 * Stagehand DSP engine, public API (used by the native host and by WebAssembly).
 */
#ifndef SH_ENGINE_H
#define SH_ENGINE_H

#include <stddef.h>
#include <stdint.h>

#define SH_SLOTS 8
#define SH_MAX_BLOCK 4096

typedef struct sh_engine sh_engine;

/* mem: a caller-provided region (or NULL to let the host allocate). */
size_t sh_engine_mem_needed(void);
sh_engine *sh_engine_init(void *mem, size_t bytes, double sr);

/* Builds a tone into a slot from a gear spec (see sh_spec.c). Returns 1 on success.
 * Not real-time safe; the host builds off the audio thread and then calls
 * sh_engine_select. */
int sh_engine_build(sh_engine *e, int slot, const char *spec);
/* 4.21: a built tone (not the one playing) put back to its just-built state: nothing left ringing
   or held in it. 0 if it isn't built or is playing. */
int sh_engine_refresh(sh_engine *e, int slot);
/* 4.69: the tone that is playing, with knobs turned: spec is the same gear in the same places with
   other settings. Takes over from it in `slot` with everything still ringing, and louder or quieter
   as the knob says (its loudness isn't evened out). Works it out off the audio thread; the switch
   itself happens in sh_engine_process, after any crossfade: sh_engine_turning is 1 until then, and
   sh_engine_turned says if it took. 0 = can't be turned: build it instead. */
int sh_engine_turn(sh_engine *e, int slot, const char *spec);
int sh_engine_turning(const sh_engine *e);
int sh_engine_turned(const sh_engine *e);
/* Gives a slot a custom cabinet impulse response (mono floats at the engine rate). */
int sh_engine_set_ir(sh_engine *e, int slot, const float *ir, int len);
/* Puts a real amp capture (.nam file text) in a slot's amp place; json NULL clears it.
 * full_rig: the capture includes the speaker cabinet (no cab is added).
 * gain_ref: the tone gain-knob position (0..1) that plays the capture as made.
 * trim_db: input level correction. Rebuild the slot afterwards. Returns 0 on
 * failure (sh_engine_nam_error says why); never on a slot that is playing. */
int sh_engine_set_nam(sh_engine *e, int slot, const char *json, int len, int full_rig, float gain_ref, float trim_db);
const char *sh_engine_nam_error(void);
void sh_engine_select(sh_engine *e, int slot); /* short crossfade */
int sh_engine_selected(const sh_engine *e);

enum {
  SHP_INPUT = 0, /* 0..1, 0.5 = 0 dB, ±12 dB */
  SHP_VOLUME,    /* 0..1, 0.7 = unity */
  SHP_GAIN,      /* 0..1 amp gain override, <0 = tone's own */
  SHP_BASS,      /* 0..1, 0.5 = as the tone says */
  SHP_MID,
  SHP_TREBLE,
  SHP_FX,        /* 0..1, 0.5 = as the tone says */
  SHP_GATE,      /* dB offset for the noise gate, 0 = auto */
  SHP_BYPASS,    /* 1 = dry input (for testing) */
  SHP_DROP,      /* pitch drop in semitones (0 = off, 1..12; 12 = an octave), like a DigiTech Drop */
  SHP_ROOM,      /* 0..1 stereo room around the cabinet (0.5 = default) */
  /* 4.20: the wacky pedals' live controls (never part of a tone, so they never rebuild it) */
  SHP_WK_HOLD,   /* footswitches held down: bit (1 << pedal number) per wacky pedal (see sh_wacky.h) */
  SHP_WK_LEVER,  /* Boing's Bend lever, 0..1 (springs back to 0) */
  SHP_WK_LATCH,  /* switches that change while you play: bit per pedal (Haunt: 1 = Fast) */
  SHP_TEMPO,     /* the song's (or the drums') beats a minute, 0 = none; Invader's Sync follows it */
  /* 4.20: each Lab pedal's own live slot, by its number in sh_wacky.h (never part of a tone):
     LABW: footswitches and buttons held or latched (a bit each, in the order of the pedal's list);
     LABV: one live value (a lever, or a control that moves while you play, such as Blue Prince's room) */
  SHP_LABW0,
  SHP_LABV0 = SHP_LABW0 + 64,
  /* 4.36: what each Lab pedal shows while it plays (Chop Shop's step, Howlback's level), by its
     number; written by the pedals, read with sh_engine_show (never set from outside) */
  SHP_SHOW0 = SHP_LABV0 + 64,
  SHP_COUNT = SHP_SHOW0 + 64
};
/* 4.36: the Junction (the parallel mixer) uses the live slot after the last Lab pedal:
   SHP_LABW0 + SH_JUNCTION, a bit per path (A, B, C) that is switched off */
#define SH_JUNCTION 59
void sh_engine_param(sh_engine *e, int id, float v);

/* in: mono input. outL/outR: stereo output. n <= SH_MAX_BLOCK */
void sh_engine_process(sh_engine *e, const float *in, float *outL, float *outR, int n);

/* 4.36: the singer's microphone for the next sh_engine_process call (n samples at the engine's
   rate), or NULL when none is on. Mouthpiece shapes the guitar with it; it is never heard itself. */
void sh_engine_mouth(sh_engine *e, const float *mic);
/* 4.36: what the Lab pedals show (64 values, by pedal number; see SHP_SHOW0) */
const float *sh_engine_show(const sh_engine *e);

/* meters since last read: in rms, in peak, out rms, out peak, gate open (0/1) */
void sh_engine_meters(sh_engine *e, float out[5]);

/* name of the amp in a slot (for display), or "" */
const char *sh_engine_describe(sh_engine *e, int slot);

#endif
