/**
 * 4.58: a real grand piano. Every note is a recording of a Yamaha C5 concert grand: the Salamander Grand
 * Piano by Alexander Holm (CC BY 3.0, see sounds/grand/CREDITS.txt), every third key at four strengths,
 * trimmed and packed (9 MB). How hard a key is struck picks the recording (a hard blow is brighter, not only
 * louder) and sets its loudness smoothly between them. Dampers fall as on the piano: slower on the long bass
 * strings, and none at all on the top notes.
 * pianosound.js plays it for Grand piano and Honky-tonk piano; until it has loaded (a moment, the first
 * time) the sound made on the fly fills in.
 */
const FIRST = 21; // the lowest A; a recording every three keys from there
const LAYERS = [4, 8, 12, 15]; // the recordist's names for the four strengths
const STRUCK = [40, 60, 92, 112]; // how hard (1 to 127) each was played
/** How loud each recording is as packed, and how loud that strike really was (dB, evened out between neighbours). */
const PACKED = [
  [-13.3, -14.2, -13.2, -13.5, -13, -14.1, -12.8, -11.8, -13.4, -13.7, -13.5, -14, -13.2, -14.1, -16, -13, -13.8, -13.6, -14.1, -13.5, -16.7, -21.1, -17.3, -19.6, -18.6, -20.2, -21.5, -23.3, -22.7, -22.9],
  [-13.9, -14.1, -13.3, -13.7, -13, -14.1, -12.5, -11.8, -13.7, -13.7, -13.5, -14.3, -14.3, -14.2, -16.2, -13.3, -13.9, -13.7, -14.2, -13.5, -17.7, -20.7, -17.3, -19.8, -18.3, -20.2, -21.3, -23.2, -22.5, -21.5],
  [-13.6, -14.4, -13.1, -13.9, -13.5, -14.3, -12.9, -12.2, -13.5, -13.9, -13.6, -14.4, -15, -14.2, -16.4, -13.4, -13.9, -13.8, -14, -13.6, -17.9, -18.4, -17.1, -20, -18.1, -20.4, -21.5, -23.1, -22.8, -23.9],
  [-14.1, -14.7, -13, -14.1, -13.7, -13.8, -12.9, -12.5, -13.7, -14.1, -14, -14.1, -15.8, -14.5, -16.2, -13.5, -14.4, -13.7, -14.2, -13.8, -18.3, -18.4, -16.9, -20.4, -18.2, -20.7, -21.9, -22.5, -23.5, -25.5],
];
const LOUD = [
  [-22.9, -22.7, -22.2, -22.4, -22.7, -22.5, -22.2, -22.5, -23.4, -23.6, -24.4, -25.7, -26.1, -26.4, -25.9, -27, -26.5, -26.7, -26.4, -28.6, -31, -32.8, -33.9, -34.1, -36.6, -39.4, -40.9, -43.1, -42.3, -43.7],
  [-19.9, -19.6, -19.2, -19.1, -19.6, -19.8, -19.3, -19.7, -20.2, -20.9, -21.1, -22.2, -22.2, -22.5, -22, -22.6, -22.6, -23.2, -23.3, -24.7, -26.4, -27, -28.1, -28.5, -30.9, -32.8, -34.5, -36.8, -37.2, -38.1],
  [-17.5, -17.2, -17.1, -16.9, -17.3, -17.4, -17.2, -17.5, -17.9, -18.6, -18.9, -19.4, -18.6, -18.9, -18.7, -19.6, -19, -19.3, -19.4, -21, -21.6, -22.5, -23, -23.8, -25.7, -27.2, -29, -30.5, -31.7, -32.6],
  [-15.2, -14.8, -14.7, -14.3, -14.5, -14.2, -13.8, -13.9, -14.3, -15, -15.5, -15.9, -15.4, -15.9, -15.5, -16.1, -15.2, -14.9, -14.6, -16.3, -18, -18.9, -19.6, -19.8, -21.3, -22.1, -23.7, -25, -25.9, -26.2],
];
/** Cents to bring each recorded string in tune. */
const TUNE = [10, 13, 11, -3, -9, -9, -11, -7, -4, 0, -6, -3, -3, -6, -3, 0, -4, -8, -8, -5, -7, -8, -12, -13, -12, -17, -17, -27, -38, -38];

export const GRAND = new Set(['grand', 'upright']);

const buffers = LAYERS.map(() => new Array(TUNE.length).fill(null));
let loading = null;

/** Loads the recordings (the middle strength first, so it can be played almost at once). */
export function loadGrand(ctx, base = new URL('../sounds/grand/', import.meta.url)) {
  if (loading) return loading;
  const one = async (l, i) => {
    const res = await fetch(new URL(`${FIRST + i * 3}-${LAYERS[l]}.ogg`, base));
    if (!res.ok) throw new Error(`piano recording ${res.status}`);
    buffers[l][i] = await ctx.decodeAudioData(await res.arrayBuffer());
  };
  loading = (async () => {
    for (const l of [1, 2, 0, 3]) await Promise.all(TUNE.map((_, i) => one(l, i)));
  })().catch((err) => {
    loading = null; // tried again with the next note
    console.warn('The piano recordings didn’t load', err);
  });
  return loading;
}

/** How loud a key struck this hard should be (dB). */
function loudness(i, vel) {
  if (vel <= STRUCK[0]) return LOUD[0][i] - (STRUCK[0] - vel) * 0.3;
  for (let l = 1; l < STRUCK.length; l++) if (vel <= STRUCK[l]) return LOUD[l - 1][i] + ((LOUD[l][i] - LOUD[l - 1][i]) * (vel - STRUCK[l - 1])) / (STRUCK[l] - STRUCK[l - 1]);
  return LOUD[3][i] + (vel - STRUCK[3]) * 0.15;
}

/**
 * One note. S: { ctx, clean, wet }; vel 0 to 1. Null while its recording hasn't loaded.
 * Returns { release(t), stop(t, fade) } like every other sound.
 */
export function grandVoice(S, kind, midi, vel, start = 0) {
  const v = Math.max(1, Math.min(127, vel * 127));
  const i = Math.max(0, Math.min(TUNE.length - 1, Math.round((midi - FIRST) / 3)));
  let l = v < 50 ? 0 : v < 76 ? 1 : v < 102 ? 2 : 3;
  if (!buffers[l][i]) l = buffers.findIndex((b) => b[i]);
  if (l < 0) return null;
  const ctx = S.ctx;
  const t = Math.max(ctx.currentTime, start);
  const g = ctx.createGain();
  const level = Math.pow(10, (loudness(i, v) - PACKED[l][i]) / 20);
  g.gain.value = level;
  let out = g;
  if (kind === 'upright') {
    // an old bar-room upright: two strings a little out with each other, less bottom, more knock
    const thin = ctx.createBiquadFilter();
    thin.type = 'peaking';
    thin.frequency.value = 1800;
    thin.Q.value = 0.8;
    thin.gain.value = 6;
    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 220;
    low.gain.value = -6;
    g.connect(thin).connect(low);
    out = low;
  }
  out.connect(S.clean);
  const room = ctx.createGain();
  room.gain.value = 0.35;
  out.connect(room).connect(S.wet);
  const srcs = (kind === 'upright' ? [-9, 13] : [0]).map((off) => {
    const s = ctx.createBufferSource();
    s.buffer = buffers[l][i];
    s.playbackRate.value = Math.pow(2, (midi - FIRST - i * 3) / 12 + (TUNE[i] + off) / 1200);
    s.connect(g);
    s.start(t);
    return s;
  });
  if (kind === 'upright') g.gain.value = level * 0.62;
  let done = false;
  const end = (at, tau) => {
    if (done) return;
    done = true;
    g.gain.cancelScheduledValues(at);
    g.gain.setTargetAtTime(0, at, tau);
    for (const s of srcs) s.stop(at + tau * 8);
    srcs[0].onended = () => out.disconnect();
  };
  return {
    // the top octave and a half has no dampers: it rings on
    release: (at) => end(at, midi >= 90 ? 0.7 : midi < 45 ? 0.13 : midi < 64 ? 0.09 : 0.06),
    stop: (at, fade) => {
      done = false;
      end(at, Math.max(0.005, fade / 4));
    },
  };
}
