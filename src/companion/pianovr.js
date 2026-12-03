/**
 * 4.43: the piano in the headset: a real-size keyboard with the notes falling onto it, PianoVision style.
 * Right hand teal, left hand orange; a key lights in its hand's colour while its note sounds. Put it on
 * your own piano with "Line it up with my piano" (pianolay.js fromTips), or anywhere from the menu.
 */
import { keyLayout, nearNotes, WHITE_L, BLACK_L } from './pianolay.js';

const HAND = ['#ff8a3d', '#33d6f0']; // left, right
const SPEED = 0.32; // metres a second, falling
const AHEAD = 3.2; // seconds of notes shown
const MAXN = 400;

export function createPianoView(THREE) {
  const root = new THREE.Group();
  const keysG = new THREE.Group();
  root.add(keysG);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const keyMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.05 });
  const noteMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92, toneMapped: false });
  const lineMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, toneMapped: false });
  let whites = null;
  let blacks = null;
  let lay = null;
  let idx = new Map(); // midi → [mesh, index]
  const notes = new THREE.InstancedMesh(box, noteMat, MAXN);
  notes.frustumCulled = false;
  notes.count = 0;
  root.add(notes);
  const line = new THREE.Mesh(box, lineMat); // the line the notes land on, at the back of the keys
  root.add(line);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const white = new THREE.Color('#f4f1ea');
  const ebony = new THREE.Color('#15151b');
  const handCol = HAND.map((h) => new THREE.Color(h));
  let partKey = '';
  let list = [];

  function build(lo, hi) {
    for (const m of [whites, blacks]) if (m) (keysG.remove(m), m.dispose());
    lay = keyLayout(lo, hi);
    const ws = lay.keys.filter((k) => !k.black);
    const bs = lay.keys.filter((k) => k.black);
    whites = new THREE.InstancedMesh(box, keyMat, ws.length);
    blacks = new THREE.InstancedMesh(box, keyMat, Math.max(1, bs.length));
    idx = new Map();
    const half = lay.width / 2;
    ws.forEach((k, i) => {
      whites.setMatrixAt(i, m4.compose(v.set(k.x - half, -0.01, 0), q.identity(), sc.set(k.w * 0.94, 0.02, WHITE_L)));
      whites.setColorAt(i, white);
      idx.set(k.midi, [whites, i, white]);
    });
    bs.forEach((k, i) => {
      blacks.setMatrixAt(i, m4.compose(v.set(k.x - half, 0.006, -(WHITE_L - BLACK_L) / 2), q.identity(), sc.set(k.w, 0.022, BLACK_L)));
      blacks.setColorAt(i, ebony);
      idx.set(k.midi, [blacks, i, ebony]);
    });
    if (!bs.length) blacks.count = 0;
    keysG.add(whites, blacks);
    line.scale.set(lay.width, 0.003, 0.004);
    line.position.set(0, 0.02, -WHITE_L / 2);
  }

  /** The part from the PC: { lo, hi, notes: [[t, d, midi, hand (0 left, 1 right)]] }. */
  function setPart(p) {
    const key = `${p.lo}|${p.hi}|${p.notes.length}|${p.level || ''}|${p.notes.length ? p.notes[0][0] : 0}`;
    if (key === partKey) return;
    partKey = key;
    list = p.notes;
    build(p.lo, p.hi);
  }

  function update(p, now) {
    if (!p || !Array.isArray(p.notes)) return;
    setPart(p);
    // the keys: back to their colour, then lit where a note sounds now
    for (const [mesh, i, base] of idx.values()) mesh.setColorAt(i, base);
    const half = lay.width / 2;
    let n = 0;
    for (const [t, d, midi, h] of nearNotes(list, now, AHEAD)) {
      const k = idx.get(midi);
      const key = lay.keys.find((x) => x.midi === midi);
      if (!k || !key) continue;
      const hc = handCol[h ? 1 : 0];
      const end = t + Math.max(d, 0.08);
      if (t <= now) k[0].setColorAt(k[1], col.copy(hc).lerp(k[2], 0.25));
      if (n >= MAXN) continue;
      // the bar: its bottom on the keys when it sounds, shrinking as it plays
      const y0 = Math.max(0, (t - now) * SPEED);
      const y1 = (end - now) * SPEED;
      if (y1 <= y0) continue;
      const w = key.black ? key.w * 0.9 : key.w * 0.78;
      notes.setMatrixAt(n, m4.compose(v.set(key.x - half, 0.02 + (y0 + y1) / 2, -WHITE_L / 2 - 0.006), q.identity(), sc.set(w, y1 - y0, 0.008)));
      notes.setColorAt(n, col.copy(hc).multiplyScalar(key.black ? 0.75 : 1).multiplyScalar(t <= now ? 1.35 : 1));
      n++;
    }
    notes.count = n;
    notes.instanceMatrix.needsUpdate = true;
    if (notes.instanceColor) notes.instanceColor.needsUpdate = true;
    for (const m of [whites, blacks]) if (m && m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  /** Where it sits: { x, y, z, yaw, scale } from placement (place.js). */
  function place(pp) {
    root.position.set(pp.x, pp.y, pp.z);
    root.rotation.set(0, pp.yaw || 0, 0);
    root.scale.setScalar(pp.scale || 1);
  }

  return { root, update, place };
}
