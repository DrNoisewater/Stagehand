/**
 * The drum patterns and voices (synthesised), and a groove rebuilt as audio for your
 * Jam riffs. No player here, so it runs anywhere (the tests too). drums.js plays them live.
 */
export const PATTERNS = [
  { id: 'click', name: 'Click', k: [], s: [], h: [], c: [0, 4, 8, 12] },
  { id: 'rock', name: 'Rock', k: [0, 8, 10], s: [4, 12], h: [0, 2, 4, 6, 8, 10, 12, 14] },
  { id: 'shuffle', name: 'Shuffle', k: [0, 8, 11], s: [4, 12], h: [0, 2, 4, 6, 8, 10, 12, 14], swing: true },
  { id: 'metal', name: 'Metal', k: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], s: [4, 12], h: [0, 4, 8, 12] },
  {id:'funk',name:'Funk',k:[0,3,6,10,14],s:[4,12],h:[0,2,4,6,8,10,12,14],ghost:[7,15]},
  {id:'disco',name:'Disco',k:[0,4,8,12],s:[4,12],h:[2,6,10,14],open:[2,10]},
  {id:'soul',name:'Soul',k:[0,7,8],s:[4,12],h:[0,2,4,6,8,10,12,14],ghost:[3,11]},
  {id:'reggae',name:'Reggae',k:[8],s:[8],h:[2,6,10,14],rim:[4,12]},
  {id:'punk',name:'Punk',k:[0,6,8,14],s:[4,12],h:[0,2,4,6,8,10,12,14],open:[14]},
  {id:'blues',name:'Blues shuffle',k:[0,8,10],s:[4,12],h:[0,2,4,6,8,10,12,14],swing:true,ghost:[7,15]},
  {id:'jazz',name:'Jazz ride',k:[0,8],s:[4,12],h:[0,4,6,8,12,14],swing:true,ghost:[3,10]},
  {id:'bossa',name:'Bossa',k:[0,6,8,14],s:[],h:[0,2,4,6,8,10,12,14],rim:[0,6,12]},
  {id:'hiphop',name:'Hip-hop',k:[0,3,10],s:[4,12],h:[0,2,4,6,8,10,12,14],swing:true,ghost:[15]},
  {id:'dnb',name:'Drum & bass',k:[0,10],s:[4,12],h:[0,2,3,6,8,10,11,14],ghost:[7,15]},
  {id:'pop',name:'Pop',k:[0,8,11],s:[4,12],h:[0,2,4,6,8,10,12,14],open:[14]},
  {id:'train',name:'Train beat',k:[0,8],s:[0,2,4,6,8,10,12,14],h:[4,12],ghost:[1,5,9,13]},
  { id: 'half', name: 'Half-time', k: [0, 6], s: [8], h: [0, 2, 4, 6, 8, 10, 12, 14] },
];

function noise(n) {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = Math.random() * 2 - 1;
  return a;
}

export function makeVoices(ctx) {
  const r = ctx.sampleRate;
  const buf = (secs, fn) => {
    const n = Math.round(secs * r);
    const b = ctx.createBuffer(1, n, r);
    const d = b.getChannelData(0);
    fn(d, n);
    return b;
  };
  const kick = buf(0.4, (d, n) => {
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / r;
      const f = 45 + 110 * Math.exp(-t * 28);
      ph += (2 * Math.PI * f) / r;
      d[i] = Math.sin(ph) * Math.exp(-t * 9) * 0.95 + (i < 40 ? (Math.random() - 0.5) * 0.4 : 0);
    }
  });
  const snare = buf(0.25, (d, n) => {
    const z = noise(n);
    let lp = 0;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / r;
      lp += 0.55 * (z[i] - lp);
      const hp = z[i] - lp;
      ph += (2 * Math.PI * 190) / r;
      d[i] = (hp * 0.75 * Math.exp(-t * 18) + Math.sin(ph) * 0.45 * Math.exp(-t * 30)) * 0.8;
    }
  });
  const hat = buf(0.07, (d, n) => {
    const z = noise(n);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += 0.8 * (z[i] - lp);
      d[i] = (z[i] - lp) * Math.exp(-(i / r) * 60) * 0.45;
    }
  });
  const click = (hz) =>
    buf(0.03, (d, n) => {
      for (let i = 0; i < n; i++) d[i] = Math.sin((2 * Math.PI * hz * i) / r) * Math.exp(-(i / r) * 140) * 0.6;
    });
  const open=buf(.35,(d,n)=>{const z=noise(n);let lp=0;for(let i=0;i<n;i++){lp+=.8*(z[i]-lp);d[i]=(z[i]-lp)*Math.exp(-i/r*12)*.5;}});
  return { kick, snare, hat, open, rim:click(700), click: click(1000), accent: click(1600) };
}

/**
 * Your Jam riffs: the groove you jammed over, rebuilt exactly (same pattern, tempo and
 * swing) as audio, so a riff plays back with it. Before `from` seconds it's a count-in
 * (clicks on the beat); from there the groove, its first step on `firstBeat`.
 * pattern null: silence. Returns { L, R } at `rate`.
 */
export async function renderGroove({ pattern, bpm, volume = 0.7, firstBeat = 0, from = 0, seconds, rate = 48000 }) {
  const n = Math.ceil(seconds * rate);
  const off = new OfflineAudioContext(2, n, rate);
  if (pattern) {
    const p = PATTERNS.find((x) => x.id === pattern) || PATTERNS[0];
    const v = makeVoices(off);
    const out = off.createGain();
    out.gain.value = volume * volume;
    out.connect(off.destination);
    const hit = (buf, when, g = 1) => {
      if (when < 0 || when >= seconds) return;
      const s = off.createBufferSource();
      s.buffer = buf;
      const gg = off.createGain();
      gg.gain.value = g;
      s.connect(gg);
      gg.connect(out);
      s.start(when);
    };
    const sd = 60 / bpm / 4;
    const k0 = Math.ceil((0 - firstBeat) / sd - 1e-9);
    for (let k = k0; firstBeat + k * sd < seconds; k++) {
      const t = firstBeat + k * sd;
      const i = ((k % 16) + 16) % 16;
      if (t < from) {
        // the count-in: a click on each beat, the bar's first one higher
        if (i % 4 === 0) hit(i === 0 ? v.accent : v.click, t);
        continue;
      }
      const swing = p.swing && i % 4 === 2 ? sd * 0.66 : 0;
      const at = t + swing;
      if ((p.k || []).includes(i)) hit(v.kick, at);
      if ((p.ghost || []).includes(i)) hit(v.snare, at, 0.25);
      if ((p.rim || []).includes(i)) hit(v.rim, at, 0.6);
      if ((p.open || []).includes(i)) hit(v.open, at, 0.8);
      if ((p.s || []).includes(i)) hit(v.snare, at);
      if ((p.h || []).includes(i)) hit(v.hat, at, i % 4 === 0 ? 1 : 0.7);
      if ((p.c || []).includes(i)) hit(i === 0 ? v.accent : v.click, at);
    }
  }
  const buf = await off.startRendering();
  return { L: buf.getChannelData(0), R: buf.getChannelData(1) };
}

/** 16-bit stereo WAV, what the player reads. */
export function wav16(L, R, rate) {
  const n = L.length;
  const buf = new ArrayBuffer(44 + n * 4);
  const dv = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  dv.setUint32(4, 36 + n * 4, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 2, true);
  dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * 4, true);
  dv.setUint16(32, 4, true);
  dv.setUint16(34, 16, true);
  w(36, 'data');
  dv.setUint32(40, n * 4, true);
  const out = new Int16Array(buf, 44);
  for (let i = 0; i < n; i++) {
    out[i * 2] = Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767)));
    out[i * 2 + 1] = Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767)));
  }
  return new Uint8Array(buf);
}

/** Beats and bars of a riff over a groove (none for a riff over nothing: free time). */
export function riffBeats(firstBeat, bpm, seconds) {
  if (!bpm) return [];
  const spb = 60 / bpm;
  const out = [];
  let bar = 0;
  for (let j = Math.ceil(-firstBeat / spb - 1e-9); firstBeat + j * spb < seconds; j++) {
    const t = firstBeat + j * spb;
    const down = ((j % 4) + 4) % 4 === 0;
    out.push({ t: Math.round(t * 1000) / 1000, m: down ? ++bar : -1 });
  }
  return out;
}
