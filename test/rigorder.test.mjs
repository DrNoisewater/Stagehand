/** 4.71: gear goes to the right place by itself, and the app's own tones are never called wrong.
 *   node test/rigorder.test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const js = (f) => import(pathToFileURL(path.join(ROOT, 'src/renderer/js', f)).href);
const { setGear } = await js('gearspec.js');
const db = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/renderer/data/gear2014.json'), 'utf8'));
setGear(db);
const O = await js('rigorder.js');
const show = (g) => g.map((x) => `${x.slot}:${x.key.replace(/^(Bass_)?Pedal_|^Rack_/, '')}`).join(' > ');

// every pedal and rack unit has a place and says why (the Lab's slicers before the amp are a matter of taste)
const quiet = [];
for (const [k, g] of Object.entries(db)) {
  if (g.t === 'amp' || g.t === 'cab' || /^Util_/.test(k)) continue;
  assert.ok(O.kindOf(k), `${k} has a place`);
  if (!O.whyHere(k)) quiet.push(g.n);
}
assert.ok(quiet.length <= 10, `nearly every piece says why it goes there (${quiet.join(', ')})`);

// put on in any order, a board comes out right
const parts = ['Pedal_DigitalVerb', 'Pedal_SuperDrive', 'Pedal_AnalogueDelay', 'Pedal_UKWah', 'Pedal_Compression', 'Pedal_Chorus', 'Pedal_NoiseGate', 'Pedal_EQ8', 'Pedal_Octavius', 'Rack_StudioVerb', 'Rack_StudioEQ'];
const want = 'pre:NoiseGate > pre:Octavius > pre:UKWah > pre:Compression > pre:SuperDrive > pre:EQ8 > amp:Amp_CA100 > post:Chorus > post:AnalogueDelay > post:DigitalVerb > rack:StudioEQ > rack:StudioVerb';
const SL = { pre: 0, amp: 1, post: 2, cab: 3, rack: 4 };
const sorted = (g) => [...g].sort((a, b) => SL[a.slot] - SL[b.slot] || a.order - b.order);
for (let t = 0; t < 60; t++) {
  const shuffled = parts.map((k, i) => [Math.sin(t * 97 + i * 13.7), k]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const gear = [{ slot: 'amp', key: 'Amp_CA100', order: 0 }];
  for (const key of shuffled) { const slot = O.homeSlot(key); gear.push({ slot, key, order: O.placeFor(gear, key, slot) }); }
  assert.equal(show(sorted(gear)), want, `added as ${shuffled.join(', ')}`);
  assert.equal(O.outOfPlace({ gear }).length, 0);
  // the same gear thrown on any old way: called out, and one press puts it right
  const mess = [...shuffled.map((key, i) => ({ slot: /^Rack/.test(key) ? 'rack' : i % 2 ? 'pre' : 'post', key, order: i, at: [9, 9] })), { slot: 'amp', key: 'Amp_CA100', order: 3 }];
  assert.ok(O.outOfPlace({ gear: mess }).length > 0);
  const neat = O.putInOrder({ gear: mess });
  assert.equal(O.outOfPlace({ gear: neat }).length, 0);
  assert.equal(neat.length, mess.length);
  assert.ok(neat.every((g) => !g.at));
}
// a Loop switcher or a Junction: someone's own wiring, left alone
assert.equal(O.outOfPlace({ gear: [{ slot: 'pre', key: 'Pedal_DigitalVerb', order: 0 }, { slot: 'pre', key: 'Util_Junction', order: 1 }, { slot: 'amp', key: 'Amp_CA100', order: 2 }] }).length, 0);

// one reverb in front of the amp is one odd piece, not the drive after it as well
assert.deepEqual(O.outOfPlace({ gear: [['pre', 'Pedal_DigitalVerb'], ['pre', 'Pedal_SuperDrive'], ['amp', 'Amp_AT120']].map(([slot, key], order) => ({ slot, key, order, knobs: {} })) }).map((g) => g.key), ['Pedal_DigitalVerb']);

// "Put it there" moves only that piece, and every piece can say why it stands where it does
{
  const t = { gear: [['pre', 'Pedal_DigitalVerb'], ['pre', 'Pedal_SuperDrive'], ['pre', 'Pedal_UKWah'], ['amp', 'Amp_AT120'], ['post', 'Pedal_AnalogueDelay'], ['cab', 'Cab_TW112C_57_Cone']].map(([slot, key], order) => ({ slot, key, order, knobs: {} })) };
  assert.equal(O.placeWord(t, t.gear[0]).state, 'odd');
  assert.equal(O.placeWord(t, t.gear[1]).state, 'fine');
  const to = O.placeBack(t, 0);
  assert.deepEqual(to.gear.map((g) => g.key), ['Pedal_SuperDrive', 'Pedal_UKWah', 'Amp_AT120', 'Pedal_AnalogueDelay', 'Pedal_DigitalVerb', 'Cab_TW112C_57_Cone']);
  assert.equal(to.gear[to.i].key, 'Pedal_DigitalVerb');
  assert.equal(O.placeWord(to, to.gear[to.i]).state, 'right');
  assert.equal(t.gear[0].slot, 'pre'); // (the tone itself is untouched until you press it)
}

// the page that puts gear on the board asks with the piece's own name (once it asked with nothing, and reverbs went in front)
const bench = fs.readFileSync(path.join(ROOT, 'src/renderer/js/gearbench.js'), 'utf8');
assert.match(bench, /for \(const \[key, g\] of[\s\S]*?const slot = homeSlot\(key\);/);
assert.deepEqual(['Pedal_DigitalVerb', 'Pedal_AnalogueDelay', 'Pedal_Chorus', 'Pedal_Bifrost', 'Rack_StudioEQ', 'Pedal_SuperDrive', 'Pedal_Sustaint'].map(O.homeSlot), ['post', 'post', 'post', 'post', 'rack', 'pre', 'pre']);

// the tones that come with Stagehand are never told they're wrong
const { FAMOUS, famousTone } = await js('famous-tones.js');
for (const f of FAMOUS) assert.deepEqual(O.outOfPlace(famousTone(f)).map((g) => g.key), [], f.id || f.name);
console.log(`rig order: ${Object.keys(db).length} pieces placed, 60 shuffled boards came out right, ${FAMOUS.length} famous tones left alone`);
