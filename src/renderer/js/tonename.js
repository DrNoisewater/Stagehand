/**
 * Naming a tone. Every new tone gets a name of its own when it's saved: short enough to read at a glance on the
 * highway, the tone menu and the headset, never empty, never one you already have, never just "Default".
 * The rules; the box that asks is toneask.js.
 */
export const NAME_MAX = 24;
const PLAIN = /^(my tone|new tone|unsaved tone|tone|default|base|untitled|preset|my sound)( \d+| copy)*$/i;

export const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const same = (a, b) => tidy(a).toLowerCase() === tidy(b).toLowerCase();

/** What's wrong with this name, in words, or '' when it's fine. list: your tones; id: the tone being named. */
export function nameProblem(name, list = [], id = null) {
  const n = tidy(name);
  if (!n) return 'Give it a name first.';
  if (n.length > NAME_MAX) return `Up to ${NAME_MAX} letters, so it fits on the highway.`;
  if (PLAIN.test(n)) return 'Pick a name you’ll know in a hurry.';
  if (list.some((t) => t.id !== id && same(t.name, n))) return `You already have a tone called “${n}”.`;
  return '';
}

/** A name to start from: cut at a word, a number added when it's taken, '' when there's nothing good to offer. */
export function suggestName(from, list = []) {
  let n = tidy(from);
  if (!n || PLAIN.test(n)) return '';
  if (n.length > NAME_MAX) {
    const cut = n.slice(0, NAME_MAX + 1);
    const at = Math.max(cut.lastIndexOf(' '), 0);
    n = tidy(at > 8 ? cut.slice(0, at) : n.slice(0, NAME_MAX)).replace(/[\s·,(–-]+$/, '');
  }
  if (!nameProblem(n, list)) return n;
  const stem = n.slice(0, NAME_MAX - 3).trim();
  for (let i = 2; i < 100; i++) if (!nameProblem(`${stem} ${i}`, list)) return `${stem} ${i}`;
  return '';
}
