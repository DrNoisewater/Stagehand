/** The box that asks for a tone's name when it's saved (the rules: tonename.js). */
import { h, modal } from './ui.js';
import { NAME_MAX, nameProblem, suggestName, tidy } from './tonename.js';

/** Asks for the name of a tone about to be saved. Resolves to the name, or null when you change your mind. */
export function askToneName({ suggest = '', list = [], id = null, title = 'Name this tone', save = 'Save tone' } = {}) {
  return new Promise((resolve) => {
    let name = null;
    const input = h('input.input.tn-in', { type: 'text', value: id ? suggest : suggestName(suggest, list), maxlength: String(NAME_MAX), placeholder: 'Like “Muddy Fuzz”', 'aria-label': 'Tone name', spellcheck: 'false', autocomplete: 'off' });
    const count = h('span.tn-count', { 'aria-hidden': 'true' });
    const why = h('p.tn-why', { role: 'status' });
    const ok = h('button.btn.primary', { type: 'button', text: save });
    const no = h('button.btn', { type: 'button', text: 'Cancel' });
    const paint = (told = false) => {
      const bad = nameProblem(input.value, list, id);
      count.textContent = `${input.value.length}/${NAME_MAX}`;
      ok.disabled = !!bad;
      why.textContent = bad && (told || tidy(input.value)) ? bad : 'You’ll see this name when you switch tones.';
      why.classList.toggle('bad', !!bad && (told || !!tidy(input.value)));
      return bad;
    };
    const m = modal({ title, body: h('div.tn', null, h('div.tn-row', null, input, count), why), footer: [no, ok], onClose: () => resolve(name) });
    const go = () => {
      if (paint(true)) return input.focus();
      name = tidy(input.value);
      m.close();
    };
    input.oninput = () => paint();
    input.onkeydown = (e) => {
      e.stopPropagation(); // (letters and numbers are for the name, not for switching tones)
      if (e.key === 'Enter') go();
      else if (e.key === 'Escape') m.close();
    };
    ok.onclick = go;
    no.onclick = () => m.close();
    paint();
    setTimeout(() => (input.focus(), input.select()), 40);
  });
}
