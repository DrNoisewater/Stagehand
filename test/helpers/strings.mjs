// A plucked string through a pickup, for transcription tests: overtones shaped by where
// it's picked and where the pickup sits, higher overtones dying faster, strings a touch
// sharp up high (as real strings are). Seeded, so every run is the same.
export function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
}

/** Adds one plucked note to x. o: { t, midi, dur, amp, pluck, pickup, rnd, sr, bend: [[dt, semis]] } */
export function addString(x, o) {
  const sr = o.sr || 48000;
  const rnd = o.rnd || seeded(9);
  const f0 = 440 * 2 ** ((o.midi - 69) / 12);
  const pluck = o.pluck ?? 0.13 + 0.08 * Math.abs(rnd());
  const pickup = o.pickup ?? 0.1 + 0.06 * Math.abs(rnd());
  const B = o.midi < 40 ? 0.00025 : 0.00008;
  const s = Math.round(o.t * sr);
  const e = Math.min(x.length, s + Math.round((o.dur ?? 1) * sr));
  const rel = Math.round(0.012 * sr); // the hand mutes it at the end
  const parts = [];
  for (let h = 1; h * f0 < 8000 && h <= 40; h++) {
    const a = (Math.abs(Math.sin(Math.PI * h * pluck)) / (h * h)) * Math.abs(Math.sin(Math.PI * h * pickup)) * h; // velocity pickup
    parts.push({ h, a, ph: rnd() * Math.PI, tau: 2.5 / (1 + 0.12 * (h - 1)) * (o.midi < 45 ? 1.4 : 1) });
  }
  const norm = parts.reduce((m, p) => Math.max(m, p.a), 0) || 1;
  const bend = o.bend || null;
  let phase = parts.map((p) => p.ph);
  for (let i = s; i < e; i++) {
    const t = (i - s) / sr;
    let semis = 0;
    if (bend) {
      for (let k = 0; k < bend.length; k++) if (bend[k][0] <= t) semis = bend[k + 1] && bend[k + 1][0] > t ? bend[k][1] + ((t - bend[k][0]) / (bend[k + 1][0] - bend[k][0])) * (bend[k + 1][1] - bend[k][1]) : bend[k][1];
    }
    const f = f0 * 2 ** (semis / 12);
    const g = Math.min(1, t / 0.002) * (i > e - rel ? (e - i) / rel : 1);
    let v = 0;
    for (let k = 0; k < parts.length; k++) {
      const p = parts[k];
      phase[k] += (2 * Math.PI * f * p.h * Math.sqrt(1 + B * p.h * p.h)) / sr;
      v += (p.a / norm) * Math.exp(-t / p.tau) * Math.sin(phase[k]);
    }
    x[i] += (o.amp ?? 0.3) * g * v;
  }
}
