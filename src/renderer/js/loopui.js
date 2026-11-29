/**
 * The Loop switcher on screen: the small "Both · A · B" chip that puts a piece of gear in a loop,
 * and the switcher's own face (a big footswitch and two lights, A and B). See loopswitch.js.
 */
import { h } from './ui.js';
import { rig } from './rig.js';
import { gearFaceplate } from './rigui.js';
import { LOOP_KEY } from './loopswitch.js';

const CHOICES = [['', 'Both', 'Shared: always plays'], ['A', 'A', 'Only plays in loop A'], ['B', 'B', 'Only plays in loop B']];

/** Both / A / B for one piece of gear. value: '', 'A' or 'B'. onPick(value) makes the edit. */
export function loopChip({ value = '', name = 'this', onPick }) {
  const seg = h('div.seg.loop-chip', { role: 'radiogroup', 'aria-label': `Which loop ${name} is in` });
  for (const [v, text, tip] of CHOICES) {
    const on = (value || '') === v;
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), 'aria-pressed': String(on), 'data-loop': v || 'both', text, title: tip });
    b.onclick = () => {
      if (on) return;
      onPick(v);
    };
    seg.append(b);
  }
  return h('div.loop-bar', null, h('span.loop-lbl', { text: 'Loop' }), seg);
}

/** The switcher's face: a big footswitch that flips A/B at once, and a light for the loop playing. */
export function loopFace() {
  const led = (id) => h(`div.loop-led-wrap`, null, h('span.loop-led', { 'data-led': id }), h('b', { text: id }));
  const a = led('A');
  const b = led('B');
  const stomp = h('button.loop-stomp', { type: 'button', 'aria-label': 'Loop switcher footswitch: jump to the other loop', title: 'Stomp to jump to the other loop' });
  const side = () => (rig.hasLoopSwitch() ? rig.loopSide() : 'A');
  const paint = () => {
    const s = side();
    a.firstChild.classList.toggle('lit', s === 'A');
    b.firstChild.classList.toggle('lit', s === 'B');
    stomp.setAttribute('data-side', s);
    stomp.setAttribute('aria-label', `Loop switcher: loop ${s} is playing. Stomp to jump to loop ${s === 'A' ? 'B' : 'A'}.`);
  };
  stomp.onclick = () => {
    rig.toggleLoop();
    paint();
  };
  // 4.36: its picture (the Switchback): the footswitch on it jumps loops, its light is lit on loop B
  const pic = gearFaceplate(LOOP_KEY, h('div'));
  if (pic) pic.querySelector('.gear-face-help')?.remove();
  const el = h('div.loop-face', null, pic, h('div.loop-leds', null, a, b), stomp, h('small', { text: 'Stomp to jump between loops' }));
  const on = () => (el.isConnected ? paint() : (rig.removeEventListener('loop', on), pic && pic.dispose && pic.dispose())); // gone from the page: stop listening
  rig.addEventListener('loop', on);
  rig.addEventListener('change', on);
  paint();
  return el;
}

/**
 * 4.35: the A/B switch for the tone that's playing (the highway's tone menu and Sound & settings).
 * Null when that tone has no Loop switcher. Same as pressing B.
 */
export function loopStomp(rig) {
  if (!rig.hasLoopSwitch()) return null;
  const side = rig.loopSide();
  const row = h('div.loop-stompbar', { role: 'group', 'aria-label': 'Loop switcher' });
  row.append(h('span.loop-lbl', { text: 'Loop switcher' }));
  for (const s of ['A', 'B']) {
    const b = h(`button.loop-side.${s}${side === s ? '.on' : ''}`, { type: 'button', text: s, title: `Play loop ${s} (B switches)`, 'aria-pressed': String(side === s) });
    b.onclick = () => rig.setLoop(s);
    row.append(b);
  }
  row.append(h('kbd.loop-key', { text: 'B', title: 'Press B to switch loops while you play' }));
  return row;
}
