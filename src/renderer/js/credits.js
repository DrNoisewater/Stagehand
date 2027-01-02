/**
 * The credits (4.75), opened from Settings › About and help › Roll credits: three big numbers that
 * count up, the makers in four groups, and every name and licence. The words are in creditsbook.js.
 */
import { api } from './api.js';
import { h, modal } from './ui.js';
import { NUMBERS, FRONT, FULL } from './creditsbook.js';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.calm === 'true';
const commas = (n) => n.toLocaleString('en-US');

let open = null;

export function openCredits() {
  if (open) return open;
  const counts = [
    [NUMBERS.hours, 'hours in the studio (about)'],
    [NUMBERS.lines, 'lines of code, written one at a time'],
    [NUMBERS.versions, 'versions, all of them “final”'],
  ].map(([n, label]) => {
    const figure = h('div.crd-num', { 'aria-hidden': 'true', text: commas(still() ? n : 0) });
    return { n, figure, el: h('div', { role: 'group', 'aria-label': `${commas(n)} ${label}` }, figure, h('div.crd-label', { text: label })) };
  });
  const more = h('button.crd-more', { type: 'button', text: 'Every name and licence', onclick: () => fullList(), autofocus: true });
  const root = h(
    'div.crd',
    null,
    h(
      'div.crd-side',
      null,
      h('img', { src: 'splash/logo-256.png', alt: 'Noisewater Labs', width: '72', height: '72' }),
      h('h1', { text: 'Stagehand' }),
      h('div.crd-by', { text: 'Made by Noisewater Labs' }),
      h('div.crd-claude', { text: 'Session musician: Claude' }),
      h('div.crd-nums', null, ...counts.map((c) => c.el)),
      h('div.crd-from', { text: `Counted from Stagehand’s own history, up to ${NUMBERS.upTo}.` })
    ),
    h(
      'div.crd-main',
      null,
      h(
        'div.crd-groups',
        null,
        ...FRONT.map(([title, rows]) => h('section', null, h('h2', { text: title }), h('ul', null, ...rows.map(([who, what, lic]) => h('li', null, h('b', { text: who }), h('span', { text: what }), h('i', { text: lic }))))))
      ),
      h('div.crd-foot', null, more, h('p', { text: 'No drummers were harmed. One was asked to turn down.' }))
    )
  );
  let timer = 0;
  const m = modal({
    title: 'Credits',
    body: root,
    onClose: () => {
      clearInterval(timer);
      open = null;
    },
  });
  m.el.classList.add('crd-modal');
  if (!still()) {
    let k = 0;
    timer = setInterval(() => {
      const t = Math.min(1, ++k / 36);
      const ease = 1 - (1 - t) ** 3;
      for (const c of counts) c.figure.textContent = commas(Math.round(c.n * ease));
      if (t >= 1) clearInterval(timer);
    }, 40);
  }
  open = m;
  return m;
}

const link = (text, url) =>
  url
    ? h('a', { href: url, text, title: url, onclick: (e) => (e.preventDefault(), api.shell.openExternal(url)) })
    : h('span', { text });

function fullList() {
  const m = modal({
    title: 'Every name and licence',
    body: h(
      'div.crd-list',
      null,
      h('p.crd-lead', { text: 'The full list, for the people who read the small print. We love you.' }),
      ...FULL.map(([title, items]) =>
        h(
          'section',
          null,
          h('h3', { text: title }),
          h(
            'ul',
            null,
            ...items.map((x) =>
              h(
                'li',
                null,
                h('div.crd-name', null, link(x.name, x.url), h('i', null, link(x.licence, x.licenceUrl))),
                h('div.crd-what', { text: x.note ? `${x.what}. ${x.note}` : `${x.what}.` })
              )
            )
          )
        )
      )
    ),
  });
  m.el.classList.add('crd-full');
  const body = m.body;
  body.tabIndex = 0; // the arrow keys scroll it
  setTimeout(() => body.focus(), 40);
}
