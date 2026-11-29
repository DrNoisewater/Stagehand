/**
 * 4.36: the Floorboard, an on-screen floor unit that picks your tone slots (Jam and Tones).
 *
 * Five footswitches pick the five slots of one bank (4 banks of 5 = slots 1–20); the bank buttons
 * move between banks (the LCD lists that bank's tones, nothing changes until a switch is pressed,
 * like a real unit). The lit light is the slot playing. The five knobs are the playing tone's amp's
 * first controls and edit the tone the way the knobs on the Tones page do.
 *
 * Nothing here keeps its own idea of what plays: a press only asks (useSlot, the host's edit), and the
 * display is drawn from the app's real state after it changes (rig events), so keys 1–0 and
 * Shift + number, the highway's tone menu and the Loop switcher all show up on it too.
 *
 * Page picture: art/floorboard.avif (the user's picture with the screen and lights painted out; the
 * screen text and lights are drawn live here).
 */
import { h, icon } from './ui.js';
import { rig } from './rig.js';
import { on } from './store.js';
import { bySlot, useSlot, nowPlayingTone, orderedGear, knobsOf, slotKey, slotKeyWords, SLOT_COUNT } from './tonelib.js';
import { playingSlot } from './slotgrid.js';
import { gearInfo } from './gearspec.js';
import { knobDrag } from './knobdrag.js';
import { fmtKnob } from './rigui.js';
import { hasLoopSwitch, loopView } from './loopswitch.js';

const KEY = 'stagehand.floorboard';
export const BANKS = Math.ceil(SLOT_COUNT / 5);

// ------------------------------------------------------- pure helpers --
/** Which bank (0–3) a slot is in. */
export const bankOf = (slot) => Math.max(0, Math.min(BANKS - 1, Math.floor(((slot || 1) - 1) / 5)));

const pad2 = (n) => String(n).padStart(2, '0');

/** A piece of gear as a short word for the screen: CMP, OD, AMP, CAB, DLY, REV… */
export function gearAbbr(g) {
  const info = gearInfo(g.key) || {};
  const key = String(g.key || '');
  const cat = String(info.c || '');
  if (g.slot === 'amp') return 'AMP';
  if (g.slot === 'cab') return 'CAB';
  if (/LoopSwitch/i.test(key)) return 'LOOP';
  if (/Gate/i.test(key)) return 'GATE';
  if (/Comp|Limit|Sustain/i.test(key)) return 'CMP';
  if (/Wah/i.test(key)) return 'WAH';
  if (/Octav|Pitch|Whammy|Harmon/i.test(key) || cat === 'Pitch') return 'PIT';
  if (/Reverb|Chamber|Plate|Hall|Room|Spring/i.test(key) || cat === 'Reverb') return 'REV';
  if (/Delay|Echo/i.test(key) || cat === 'Delay') return 'DLY';
  if (/Chorus/i.test(key)) return 'CHR';
  if (/Flang/i.test(key)) return 'FLG';
  if (/Phas/i.test(key)) return 'PHS';
  if (/Trem/i.test(key) || cat === 'Tremolo') return 'TRM';
  if (/\bEQ|_EQ|Equal/i.test(key)) return 'EQ';
  if (/Fuzz|Buzz|Muff|Face/i.test(key)) return 'FUZZ';
  if (/Overdrive|Drive|Screamer|Boost|Blues|Tube/i.test(key)) return 'OD';
  if (cat === 'Distortion') return 'DIST';
  if (cat === 'Dynamics') return 'CMP';
  if (cat === 'Modulation') return 'MOD';
  if (cat === 'Filter') return 'FLT';
  if (cat === 'The Lab') return 'LAB';
  const name = String(info.n || key.replace(/^(Bass_)?(Amp|Cab|Pedal|Rack)_/i, ''));
  return name.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'FX';
}

/** The chain as [{ t: 'AMP', off: false }], in the same order the page shows it. */
export function chainItems(tone) {
  if (!tone) return [];
  const view = hasLoopSwitch(tone) ? loopView(tone, rig.loopSide()) : tone;
  return orderedGear(view).map((g) => ({ t: gearAbbr(g), off: !!g.bypass }));
}

/** The amp's first five main controls (the ones that sit on the faceplate, no switches). */
export function ampKnobs(tone) {
  if (!tone) return { amp: null, knobs: [] };
  const view = hasLoopSwitch(tone) ? loopView(tone, rig.loopSide()) : tone;
  const amp = orderedGear(view).find((g) => g.slot === 'amp') || null;
  if (!amp) return { amp: null, knobs: [] };
  return { amp, knobs: knobsOf(amp).filter((k) => !k.side && !k.labels).slice(0, 5) };
}

/** A knob's value for the screen: amps run 1–100, shown as 0–10 like the dials on a real amp. */
export function knobText(k, v) {
  if (k.max === 100 && k.min <= 1 && !k.unit && !k.labels) return (Math.round((v / 10) * 10) / 10).toFixed(1);
  return fmtKnob(k, v);
}

const share = (k, v) => {
  if (k.log && k.min > 0) return Math.log(v / k.min) / Math.log(k.max / k.min);
  return (v - k.min) / (k.max - k.min || 1);
};

// ------------------------------------------------------------ the board --
// positions on the picture (1774 × 887)
const W = 1774;
const H = 887;
const SW_X = [449, 716, 978, 1245, 1510]; // footswitches 1–5
const SW_Y = 691;
const KN_X = [462, 718, 977, 1235, 1495];
const KN_Y = 437;
const LED_Y = 553.5;
const BANK_X = 169;
const BANK_UP_Y = 317;
const BANK_DN_Y = 649;
const LCD = { x: 466, y: 185, w: 948, h: 116 };
const BLUE = '#98cfee';
const BOX = '#a8d8f5';
const INK = '#17324f';

const pct = (n, of) => `${((n / of) * 100).toFixed(3)}%`;
const place = (cx, cy, size) => ({ left: pct(cx - size / 2, W), top: pct(cy - size / 2, H), width: pct(size, W), height: pct(size, H) });
const svgNS = 'http://www.w3.org/2000/svg';
const se = (tag, attrs = {}) => {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};
const polar = (cx, cy, r, deg) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)];
const arc = (cx, cy, r, a0, a1) => {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};

/**
 * The board itself.
 * host: { tone(): the tone shown (default: the one playing), editable(): can the knobs edit it,
 *         setKnob(ampKey, knobKey, value): make the edit, settle(): a knob drag is over }
 */
export function floorboard(host = {}) {
  const getTone = () => (host.tone ? host.tone() : nowPlayingTone().tone);
  const canEdit = () => !!(host.setKnob && !rig.autoSong && (host.editable ? host.editable() : true));
  let bank = bankOf(playingSlot(rig) || 1);
  let lastSlot = playingSlot(rig);
  let msg = null; // what the screen shows for a moment: { kind: 'knob' | 'bank' | 'empty', until, ... }
  let msgTimer = 0;
  let raf = 0;
  let cur = { amp: null, knobs: [] };

  const el = h('div.fb', { role: 'group', 'aria-label': 'Floorboard' });
  const svg = se('svg', { class: 'fb-svg', viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' });
  const defs = se('defs');
  defs.innerHTML = `<radialGradient id="fbled"><stop offset="0" stop-color="#fff3e8"/><stop offset=".22" stop-color="#ff7a5c"/><stop offset=".6" stop-color="#ff2a1c"/><stop offset="1" stop-color="#b3120f"/></radialGradient>
<radialGradient id="fbglow"><stop offset="0" stop-color="#ff3a22" stop-opacity=".85"/><stop offset=".45" stop-color="#ff2a1c" stop-opacity=".3"/><stop offset="1" stop-color="#ff2a1c" stop-opacity="0"/></radialGradient>`;
  svg.append(defs);
  const lcd = h('canvas.fb-lcd', { 'aria-hidden': 'true' });
  Object.assign(lcd.style, { left: pct(LCD.x, W), top: pct(LCD.y, H), width: pct(LCD.w, W), height: pct(LCD.h, H) });
  const say = h('div.fb-sr', { 'aria-live': 'polite', 'aria-atomic': 'true' });

  // lights, knob rings and the little words under the picture's own numbers
  const leds = [];
  const keyTags = [];
  SW_X.forEach((x, i) => {
    const glow = se('circle', { cx: x, cy: LED_Y, r: 34, fill: 'url(#fbglow)', opacity: 0, class: 'fb-glow' });
    const dot = se('circle', { cx: x, cy: LED_Y, r: 11.5, fill: 'url(#fbled)', opacity: 0, class: 'fb-led' });
    leds.push({ glow, dot });
    svg.append(glow, dot);
    const tag = se('text', { x, y: 788, 'text-anchor': 'middle', class: 'fb-keytag' });
    keyTags.push(tag);
    svg.append(tag);
  });
  const rings = KN_X.map((x) => {
    const track = se('path', { d: arc(x, KN_Y, 72, -135, 135), class: 'fb-track' });
    const val = se('path', { class: 'fb-val' });
    const dot = se('circle', { r: 5.5, class: 'fb-dot' });
    const name = se('text', { x, y: 524, 'text-anchor': 'middle', class: 'fb-kname' });
    svg.append(track, val, dot, name);
    return { track, val, dot, name };
  });
  const bankWord = se('text', { x: BANK_X, y: 440, 'text-anchor': 'middle', class: 'fb-bankword' });
  bankWord.textContent = 'BANK';
  const bankNum = se('text', { x: BANK_X, y: 498, 'text-anchor': 'middle', class: 'fb-banknum' });
  svg.append(bankWord, bankNum);

  el.append(svg, lcd);

  // the footswitches and bank buttons: invisible buttons over the picture's
  const sw = SW_X.map((x, i) => {
    const b = h('button.fb-hit.fb-sw', { type: 'button', style: place(x, SW_Y, 136), 'data-sw': String(i + 1) });
    b.onclick = () => press(i);
    el.append(b);
    return b;
  });
  const bankBtn = (y, dir, label) => {
    const b = h('button.fb-hit.fb-bank', { type: 'button', style: place(BANK_X, y, 132), 'aria-label': label, title: label, 'data-bank': dir > 0 ? 'up' : 'down' });
    b.onclick = () => moveBank(dir);
    el.append(b);
    return b;
  };
  bankBtn(BANK_UP_Y, 1, 'Next bank (the screen shows its tones; press a switch to play one)');
  bankBtn(BANK_DN_Y, -1, 'Previous bank (the screen shows its tones; press a switch to play one)');

  // the knobs
  const kn = KN_X.map((x, i) => {
    const b = h('button.fb-hit.fb-knob', { type: 'button', role: 'slider', style: place(x, KN_Y, 132), 'data-knob': String(i + 1) });
    wireKnob(b, i);
    el.append(b);
    return b;
  });
  el.append(say);

  // ------------------------------------------------------------ actions --
  function showMsg(m, ms) {
    msg = { ...m, until: performance.now() + ms };
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => {
      msg = null;
      redraw();
    }, ms + 20);
    redraw();
  }

  function press(i) {
    const slot = bank * 5 + i + 1;
    if (slot > SLOT_COUNT) return;
    msg = null;
    clearTimeout(msgTimer);
    if (slot > 1 && !bySlot(slot)) return showMsg({ kind: 'empty', slot }, 2600);
    useSlot(slot); // the same as pressing the slot's key; the screen follows when the rig says it changed
    redraw();
  }

  function moveBank(dir) {
    bank = (bank + dir + BANKS) % BANKS;
    showMsg({ kind: 'bank' }, 3200);
  }

  function wireKnob(b, i) {
    const k = () => cur.knobs[i];
    const step = (kk) => kk.step || (kk.max - kk.min >= 20 ? 1 : (kk.max - kk.min) / 100);
    const toT = (kk, v) => share(kk, v);
    const fromT = (kk, t) => (kk.log && kk.min > 0 ? kk.min * Math.pow(kk.max / kk.min, t) : kk.min + t * (kk.max - kk.min));
    const set = (nv) => {
      const kk = k();
      if (!kk || !cur.amp || !canEdit() || !Number.isFinite(nv)) return;
      const st = step(kk);
      nv = Math.max(kk.min, Math.min(kk.max, kk.log ? nv : kk.min + Math.round((nv - kk.min) / st) * st));
      if (nv === kk.value) return;
      host.setKnob(cur.amp.key, kk.key, nv);
      // read it back from the tone: what the screen shows is what the tone holds
      refresh();
      const k2 = cur.knobs[i] || kk;
      showMsg({ kind: 'knob', name: k2.name, text: knobText(k2, k2.value), share: share(k2, k2.value) }, 1500);
    };
    let raw = 0;
    knobDrag(b, {
      start: () => {
        if (!k() || !canEdit()) return false;
        raw = k().value;
      },
      move: (px, ev) => {
        const kk = k();
        if (!kk) return;
        const span = 160;
        const fine = ev.shiftKey ? 600 : span;
        if (kk.log && kk.min > 0) {
          raw = fromT(kk, Math.max(0, Math.min(1, toT(kk, raw) + px / fine)));
        } else raw = Math.max(kk.min, Math.min(kk.max, raw + (px / fine) * (kk.max - kk.min)));
        set(raw);
      },
      end: () => host.settle && host.settle(),
    });
    const nudge = (n) => {
      const kk = k();
      if (!kk) return;
      set(kk.log && kk.min > 0 ? fromT(kk, Math.max(0, Math.min(1, toT(kk, kk.value) + n * 0.01))) : kk.value + n * step(kk));
      host.settle && host.settle();
    };
    b.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        nudge(-Math.sign(e.deltaY) * (e.shiftKey ? 1 : 3));
      },
      { passive: false }
    );
    b.addEventListener('keydown', (e) => {
      const key = e.key;
      if (key === 'ArrowUp' || key === 'ArrowRight') nudge(e.shiftKey ? 10 : 1);
      else if (key === 'ArrowDown' || key === 'ArrowLeft') nudge(e.shiftKey ? -10 : -1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    b.addEventListener('dblclick', () => {
      const kk = k();
      if (kk && canEdit()) {
        set(Number(kk.def));
        host.settle && host.settle();
      }
    });
  }

  // ------------------------------------------------------------- drawing --
  function refresh() {
    cur = ampKnobs(getTone());
  }

  function redraw() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      draw();
    });
  }

  function draw() {
    if (!el.isConnected || !el.offsetWidth) return;
    refresh();
    const slot = playingSlot(rig);
    if (slot !== lastSlot) {
      // the playing tone changed (a key, the tone menu, the song): the board goes to its bank
      lastSlot = slot;
      if (slot) bank = bankOf(slot);
      if (msg && msg.kind !== 'knob') msg = null;
    }
    if (msg && msg.until < performance.now()) msg = null;

    // lights: only the playing slot, and only while its bank is showing
    SW_X.forEach((_, i) => {
      const n = bank * 5 + i + 1;
      const t = n <= SLOT_COUNT ? bySlot(n) : null;
      const lit = !!slot && slot === n;
      leds[i].dot.setAttribute('opacity', lit ? 1 : 0);
      leds[i].glow.setAttribute('opacity', lit ? 1 : 0);
      keyTags[i].textContent = n <= SLOT_COUNT ? slotKey(n) : '';
      keyTags[i].classList.toggle('fb-none', n > 1 && !t);
      const b = sw[i];
      b.setAttribute('aria-pressed', String(lit));
      const what = n === 1 ? 'the song’s own tone' : t ? t.name : 'empty';
      b.setAttribute('aria-label', `Footswitch ${i + 1}: slot ${n}, ${what}`);
      b.title = n === 1 ? 'Slot 1: follows the song’s own tones' : t ? `${t.name} (key ${slotKeyWords(n)})` : `Slot ${n} is empty (key ${slotKeyWords(n)})`;
    });
    bankNum.textContent = String(bank + 1);

    // knobs
    const can = !!cur.amp && canEdit();
    rings.forEach((r, i) => {
      const k = cur.knobs[i];
      kn[i].classList.toggle('dim', !k || !can);
      if (!k) {
        r.val.setAttribute('d', '');
        r.dot.setAttribute('opacity', 0);
        r.name.textContent = '';
        r.track.setAttribute('opacity', cur.amp ? 0.25 : 0.15);
        kn[i].setAttribute('aria-label', 'Knob (no control)');
        kn[i].removeAttribute('aria-valuenow');
        return;
      }
      const t = Math.max(0, Math.min(1, share(k, k.value)));
      const a = -135 + 270 * t;
      r.track.setAttribute('opacity', 1);
      r.val.setAttribute('d', t > 0.004 ? arc(KN_X[i], KN_Y, 72, -135, a) : '');
      const [dx, dy] = polar(KN_X[i], KN_Y, 72, a);
      r.dot.setAttribute('cx', dx.toFixed(1));
      r.dot.setAttribute('cy', dy.toFixed(1));
      r.dot.setAttribute('opacity', 1);
      r.name.textContent = k.name.toUpperCase().slice(0, 11);
      const txt = knobText(k, k.value);
      kn[i].setAttribute('aria-label', `${k.name} ${txt}`);
      kn[i].setAttribute('aria-valuemin', String(k.min));
      kn[i].setAttribute('aria-valuemax', String(k.max));
      kn[i].setAttribute('aria-valuenow', String(k.value));
      kn[i].setAttribute('aria-valuetext', txt);
      kn[i].title = can ? `${k.name} ${txt}: drag up or right for more, down or left for less (Shift for fine), or scroll · double-click to reset` : rig.autoSong ? 'The song’s own tone is read-only: pick a saved tone to turn its knobs' : 'Pick a saved tone to turn its knobs';
    });
    el.classList.toggle('fb-nopatch', !cur.amp);

    drawLcd(slot);
  }

  // the screen: drawn in 948 × 116 steps whatever the size, with an LCD dot grid cut over it
  const lay = document.createElement('canvas');
  function drawLcd(slot) {
    const rect = lcd.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.max(200, Math.round(rect.width * dpr));
    const ph = Math.round((pw * LCD.h) / LCD.w);
    if (lcd.width !== pw || lcd.height !== ph) {
      lcd.width = lay.width = pw;
      lcd.height = lay.height = ph;
    }
    const sc = pw / LCD.w;
    const c = lay.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, pw, ph);
    c.setTransform(sc, 0, 0, sc, 0, 0);
    c.textBaseline = 'alphabetic';
    const MONO = '"Consolas","DejaVu Sans Mono","Menlo","Courier New",monospace';
    const font = (px, w = 700) => `${w} ${px}px ${MONO}`;
    const fit = (text, maxW, px, min = 24) => {
      c.font = font(px);
      while (c.measureText(text).width > maxW && px > min) {
        px -= 2;
        c.font = font(px);
      }
      let t = text;
      while (t.length > 1 && c.measureText(t).width > maxW) t = `${t.slice(0, -2)}…`;
      return { t, px };
    };
    const box = (x, y, w, hh, text, px) => {
      c.fillStyle = BOX;
      c.fillRect(x, y, w, hh);
      c.fillStyle = INK;
      c.font = font(px);
      c.textAlign = 'center';
      c.fillText(text, x + w / 2, y + hh - Math.round(hh * 0.18));
      c.textAlign = 'left';
    };
    let said = '';

    if (msg && msg.kind === 'knob') {
      const name = msg.name.toUpperCase();
      c.font = font(40);
      const bw = Math.max(136, Math.min(330, Math.ceil(c.measureText(name).width) + 30));
      const f = fit(name, bw - 18, 40, 22);
      box(61, 8, bw, 46, f.t, f.px);
      c.fillStyle = BLUE;
      c.font = font(52);
      c.fillText(msg.text, 61 + bw + 37, 46);
      // a bar of lit dots: how far round the knob is
      const n = 40;
      const on = Math.round(Math.max(0, Math.min(1, msg.share)) * n);
      for (let i = 0; i < n; i++) {
        c.globalAlpha = i < on ? 1 : 0.2;
        c.fillStyle = BLUE;
        c.fillRect(62 + i * 20, 76, 14, 20);
      }
      c.globalAlpha = 1;
      said = `${msg.name} ${msg.text}`;
    } else if (msg && msg.kind === 'bank') {
      const from = bank * 5 + 1;
      const to = Math.min(SLOT_COUNT, bank * 5 + 5);
      box(61, 8, 136, 46, `BANK ${bank + 1}`, 38);
      c.fillStyle = BLUE;
      c.font = font(44);
      c.fillText(`Slots ${from}-${to}`, 234, 44);
      for (let i = 0; i < 5; i++) {
        const n = bank * 5 + i + 1;
        if (n > SLOT_COUNT) break;
        const t = bySlot(n);
        const x = 30 + i * 180;
        const label = `${slotKey(n)} ${n === 1 ? 'Song' : t ? t.name : '–'}`;
        const f = fit(label, 168, 25, 16);
        const playing = n === slot;
        if (playing) {
          c.fillStyle = BOX;
          c.fillRect(x - 6, 68, 174, 34);
        }
        c.fillStyle = playing ? INK : BLUE;
        c.globalAlpha = n > 1 && !t ? 0.4 : 1;
        c.font = font(f.px);
        c.fillText(f.t, x, 94);
        c.globalAlpha = 1;
      }
      said = `Bank ${bank + 1}, slots ${from} to ${to}`;
    } else if (msg && msg.kind === 'empty') {
      box(61, 8, 136, 46, `P${pad2(msg.slot)}`, 44);
      c.fillStyle = BLUE;
      c.globalAlpha = 0.55;
      c.font = font(52);
      c.fillText('empty', 234, 46);
      c.globalAlpha = 1;
      const f = fit(`Nothing on key ${slotKeyWords(msg.slot)} yet. Put a tone on it in Tones.`, 840, 30, 20);
      c.fillStyle = BLUE;
      c.font = font(f.px);
      c.fillText(f.t, 62, 96);
      said = `Slot ${msg.slot} is empty`;
    } else {
      const np = nowPlayingTone();
      const tone = getTone() || np.tone;
      const tag = slot ? `P${pad2(slot)}` : rig.mode === 'song' ? 'SONG' : 'LIVE';
      box(61, 8, 136, 46, tag, slot ? 44 : 36);
      // right side: the Loop switcher's side and the key
      let right = 920;
      const loop = hasLoopSwitch(np.tone) ? rig.loopSide() : '';
      if (loop) {
        const lw = 156;
        box(right - lw, 14, lw, 36, `LOOP ${loop}`, 26);
        right -= lw + 14;
      }
      if (slot && slot > 1) {
        c.fillStyle = BLUE;
        c.globalAlpha = 0.7;
        c.font = font(30);
        const k = slotKey(slot);
        c.textAlign = 'right';
        c.fillText(k, right, 44);
        c.textAlign = 'left';
        c.globalAlpha = 1;
        right -= c.measureText(k).width + 18;
      }
      const f = fit(np.name || 'Tone', right - 234, 52, 28);
      c.fillStyle = BLUE;
      c.font = font(f.px);
      c.fillText(f.t, 234, 46);
      // line 2: the chain, bypassed parts dim
      const items = chainItems(tone);
      if (!items.length) {
        c.globalAlpha = 0.5;
        c.font = font(30);
        c.fillStyle = BLUE;
        c.textAlign = 'center';
        c.fillText('no gear', LCD.w / 2, 97);
        c.textAlign = 'left';
        c.globalAlpha = 1;
      } else {
        const sep = ' > ';
        let px = 32;
        const widths = () => {
          c.font = font(px);
          return items.map((it) => c.measureText(it.t).width).reduce((a, b) => a + b, 0) + c.measureText(sep).width * (items.length - 1);
        };
        while (widths() > 860 && px > 16) px -= 2;
        c.font = font(px);
        let x = (LCD.w - widths()) / 2;
        items.forEach((it, i) => {
          c.fillStyle = BLUE;
          c.globalAlpha = it.off ? 0.32 : 1;
          c.fillText(it.t, x, 97);
          x += c.measureText(it.t).width;
          if (i < items.length - 1) {
            c.globalAlpha = 0.75;
            c.fillText(sep, x, 97);
            x += c.measureText(sep).width;
          }
        });
        c.globalAlpha = 1;
      }
      said = `${tag === 'SONG' || tag === 'LIVE' ? '' : `${tag} `}${np.name}. ${items.map((it) => it.t).join(' to ')}${loop ? `. Loop ${loop}` : ''}`;
    }

    // the dot grid of the glass, cut over the letters
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'destination-out';
    const s = Math.max(2, Math.round(3 * sc));
    c.fillStyle = 'rgba(0,0,0,0.55)';
    for (let x = s - 1; x < pw; x += s) c.fillRect(x, 0, 1, ph);
    for (let y = s - 1; y < ph; y += s) c.fillRect(0, y, pw, 1);
    c.globalCompositeOperation = 'source-over';

    const m = lcd.getContext('2d');
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.clearRect(0, 0, pw, ph);
    m.shadowColor = 'rgba(120,190,255,0.75)';
    m.shadowBlur = 7 * sc;
    m.drawImage(lay, 0, 0);
    m.shadowBlur = 0;
    if (said !== say.textContent && !(msg && msg.kind === 'knob')) say.textContent = said;
    lcd.dataset.text = said;
  }

  // follow the app: the rig (any change to what plays, a knob, the Loop switcher) and the saved tones
  rig.addEventListener('change', redraw);
  rig.addEventListener('loop', redraw);
  on('tones', redraw);
  if (typeof ResizeObserver === 'function') new ResizeObserver(redraw).observe(el);
  el.redraw = redraw;
  el.state = () => ({ bank, slot: playingSlot(rig), msg: msg && msg.kind });
  redraw();
  return el;
}

// ---------------------------------------------------------- the panel --
const panels = new Set();
const isOpen = () => {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch (_) {
    return true;
  }
};
const remember = (open) => {
  try {
    localStorage.setItem(KEY, open ? '1' : '0');
  } catch (_) {}
};

/** The Floorboard as a collapsible panel (remembered open or closed, shared by Jam and Tones). */
export function floorboardPanel(host = {}) {
  const board = floorboard(host);
  const head = h('button.fbp-head', { type: 'button', 'aria-expanded': 'true' });
  const body = h('div.fbp-body', null, board);
  const root = h('section.fbp', { 'aria-label': 'Floorboard' }, head, body);
  const set = (open) => {
    head.setAttribute('aria-expanded', String(open));
    head.innerHTML = `<span class="fbp-chev">${icon(open ? 'chevron' : 'chevronRight')}</span><span class="fbp-title">Floorboard</span><span class="fbp-hint">${open ? 'Footswitches pick a tone · the arrows change bank · knobs turn the amp' : 'Pick tones with footswitches'}</span>`;
    body.hidden = !open;
    if (open) requestAnimationFrame(() => board.redraw());
  };
  head.onclick = () => {
    const open = head.getAttribute('aria-expanded') !== 'true';
    remember(open);
    for (const p of panels) p.set(open);
  };
  root.set = set;
  root.board = board;
  panels.add(root);
  set(isOpen());
  return root;
}
