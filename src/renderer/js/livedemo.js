/**
 * The demo riff, live: it plays through the gear as the gear is set right now, so turning a knob,
 * pressing a footswitch or swapping a pedal is heard in the riff as you do it, like real equipment.
 * (Until 4.69 it was a finished recording: a knob did nothing until you pressed play again.)
 *
 * The sound is made in workers/demo-worker.js a moment ahead of the speakers and played by
 * worklets/demo-worklet.js. The tone is looked at 30 times a second here, so nobody has to say when
 * it changed.
 */
import { P, rig } from './rig.js';
import { toSpec, loadGear, labLatch, labVals, LAB_WORD0, LAB_VAL0 } from './gearspec.js';
import { resolveCapture } from './captures.js';
import { cabinetFor, cabSamples } from './cabinets.js';

const LOOK = 33; // ms between two looks at the knobs
const AHEAD = 2560; // samples in hand before it starts

const added = new WeakSet(); // sound outputs that have the worklet

/** The pedals' footswitches, levers and switches as they are now (they never rebuild the tone). */
function liveOf(tone) {
  const out = new Map([[P.labHold, rig.lab.labHold], [P.labLever, rig.lab.labLever], [P.labLatch, labLatch(tone)]]);
  for (const [n, bits] of Object.entries(rig.labWords)) out.set(LAB_WORD0 + Number(n), bits);
  for (const [n, v] of Object.entries({ ...labVals(tone), ...rig.labLevers })) out.set(LAB_VAL0 + Number(n), v);
  return out;
}

/** The real amp and the cabinet the live rig would use with it. */
async function capsOf(tone, cap, cab, rate) {
  const caps = { key: cap ? `${cap.path}|${cap.gainRef}|${cap.fullRig ? 1 : 0}` : '', nam: null, irKey: cab || '', ir: null };
  const [nam, ir] = await Promise.all([
    cap ? fetch(cap.url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null) : null,
    cab ? cabSamples(cab, rate).catch(() => null) : null,
  ]);
  if (nam) caps.nam = { bytes: new Uint8Array(nam), fullRig: cap.fullRig, gainRef: cap.gainRef };
  else caps.key = '';
  caps.ir = ir;
  if (!ir) caps.irKey = '';
  return caps;
}

/**
 * Plays di (a dry recording) through getTone()'s gear into `out`, round and round (loop) or once.
 * Returns { stop() }. onEnd: it's over (not after stop()). onError(message).
 */
export async function playLive({ ctx, out, di, getTone, loop = true, knobs = {}, onEnd, onError }) {
  await loadGear();
  if (!added.has(ctx)) {
    await ctx.audioWorklet.addModule(new URL('../worklets/demo-worklet.js', import.meta.url));
    added.add(ctx);
  }
  const rate = ctx.sampleRate;
  const k = { input: 0.5, volume: 0.7, bass: 0.5, mid: 0.5, treble: 0.5, fx: 0.5, gain: -1, room: 0.5, ...knobs };
  let over = false;
  let timer = 0;
  let was = ''; // the tone it has now
  let wasCaps = null;
  let wasLive = new Map();
  let looking = false;

  /** What changed since the last look, or null. */
  const look = async () => {
    const tone = getTone();
    if (!tone || !tone.gear || !tone.gear.length) return null;
    const spec = toSpec(tone);
    const cap = resolveCapture(tone);
    const cab = tone.ir ? null : cabinetFor(tone, cap);
    const capsKey = `${cap ? `${cap.path}|${cap.gainRef}` : ''}\n${cab || ''}`;
    if (spec === was && capsKey === wasCaps) return null;
    const caps = capsKey === wasCaps ? null : await capsOf(tone, cap, cab, rate);
    was = spec;
    wasCaps = capsKey;
    return { spec, caps, live: [...liveOf(tone)] };
  };

  const first = await look();
  if (!first) throw new Error('There’s no gear in this tone yet.');
  const node = new AudioWorkletNode(ctx, 'stagehand-demo', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { start: AHEAD } });
  const worker = new Worker(new URL('../workers/demo-worker.js', import.meta.url));
  const { port1, port2 } = new MessageChannel();
  const end = () => {
    if (over) return;
    over = true;
    clearInterval(timer);
    worker.terminate();
    node.disconnect();
  };
  node.port.onmessage = () => {
    const mine = !over;
    end();
    if (mine && onEnd) onEnd();
  };
  worker.onmessage = (e) => onError && e.data.type === 'error' && onError(e.data.message);
  worker.onerror = () => onError && onError('The demo stopped by itself.');
  node.connect(out);
  node.port.postMessage({ port: port1 }, [port1]);
  const dry = new Float32Array(di);
  const params = Object.entries(k).map(([name, v]) => [P[name], v]);
  worker.postMessage({ type: 'start', wasmUrl: new URL('../worklets/rig-dsp.wasm', import.meta.url).href, rate, di: dry, loop, params, tone: first, port: port2 }, [dry.buffer, port2]);

  timer = setInterval(async () => {
    if (over || looking) return;
    looking = true;
    try {
      const t = await look();
      if (over) return;
      if (t) worker.postMessage({ type: 'tone', tone: t });
      // the footswitches: pressed and let go between two tones
      const now = liveOf(getTone() || {});
      const list = [...now].filter(([id, v]) => (wasLive.get(id) || 0) !== v);
      for (const [id, v] of wasLive) if (v && !now.has(id)) list.push([id, 0]);
      wasLive = now;
      if (list.length) worker.postMessage({ type: 'live', list });
    } catch (err) {
      console.warn('demo riff', err);
    } finally {
      looking = false;
    }
  }, LOOK);

  return {
    stop() {
      if (over) return;
      clearInterval(timer);
      node.port.postMessage({ stop: true }); // a couple of milliseconds to fade, then it lets go
      setTimeout(end, 60);
    },
  };
}
