// Earlier versions of a tone are kept when its sound changes (tones.json), and old files load as they were.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ToneStore } = require('../src/main/services/tones.js');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagehand-tones-'));
  const file = path.join(dir, 'tones.json');
  const amp = (Gain) => [{ slot: 'amp', key: 'Amp_TW22', knobs: { Gain }, order: 0 }];
  const old = { id: 'old', name: 'Keep me', kind: 'guitar', slot: 3, gear: amp(10) };
  fs.writeFileSync(file, JSON.stringify({ seeded: true, tones: [old] }));
  const st = new ToneStore(file);
  await st.load();
  assert.deepEqual(st.get().tones[0], old, 'an old file is as it was');

  let t = st.save({ ...old, name: 'New name' });
  assert.ok(!t.past && !t.first, 'a new name is not a new version');
  t = st.save({ ...t, slot: 4 });
  assert.ok(!t.past, 'nor is a new key');
  t = st.save({ ...t, gear: amp(20), past: [{ bogus: 1 }], first: { bogus: 1 } });
  assert.equal(t.first.gear[0].knobs.Gain, 10, 'how it started');
  assert.equal(t.past.length, 1);
  assert.equal(t.past[0].gear[0].knobs.Gain, 10);
  assert.equal(t.past[0].name, 'New name');
  for (let n = 21; n <= 35; n++) t = st.save({ ...t, gear: amp(n) });
  assert.equal(t.past.length, 8, 'eight kept');
  assert.equal(t.past[0].gear[0].knobs.Gain, 34, 'newest first');
  assert.equal(t.first.gear[0].knobs.Gain, 10);
  t = st.save({ ...t, gear: amp(34), undo: true });
  assert.equal(t.past[0].gear[0].knobs.Gain, 33, 'Undo takes the newest one off');
  assert.ok(!('undo' in t));

  const made = st.save({ name: 'Fresh', gear: [...amp(5), { slot: 'pre', key: 'P', knobs: {}, order: 1, path: 'B' }] });
  assert.equal(made.first.gear.length, 2);
  assert.equal(made.gear[1].path, 'B', 'a Junction path is kept');
  await st.flush();
  fs.rmSync(dir, { recursive: true });
  console.log('tonestore: earlier versions passed');
})();
