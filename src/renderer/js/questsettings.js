/** Settings › Quest headset (4.16): one card that says how your Quest stands and what to press, then the code,
 * the sound and the headsets it knows. */
import { mark } from './settingsmap.js';
import { api } from './api.js';
import { h, icon, toast } from './ui.js';
import { soundChoice } from './headsound.js';

const ago = (t) => {
  if (!t) return 'never';
  const s = (Date.now() - t) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000);
  if (!days) return `${Math.round(s / 3600)} h ago`;
  return days === 1 ? 'yesterday' : new Date(t).toLocaleDateString();
};

const svg = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const PICS = {
  headset: svg('<path d="M4 8h16a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 20 17h-4.5l-2-2.5h-3L8.5 17H4a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 4 8z"/>'),
  cable: svg('<path d="M2 12h4M18 12h4"/><rect x="6" y="9" width="4" height="6" rx="1"/><rect x="14" y="9" width="4" height="6" rx="1"/><path d="M10 12h4"/>'),
  computer: svg('<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20"/>'),
};
const BUSY = { tools: 'Getting ready…', app: 'Getting the app…', copy: 'Copying to your Quest…', start: 'Opening it…' };
// how a headset's app stands with this computer's Stagehand (companion.js _copyOf): colour, the news, what to do
const COPY = {
  current: ['ok', 'Up to date'],
  updating: ['ok', 'Getting the newest Stagehand…'],
  soon: ['ok', 'The newest Stagehand is on the headset', 'It switches over by itself once nothing is playing.'],
  reopen: ['warn', 'The newest Stagehand is ready on the headset', 'Quit Stagehand there and open it again to use it.'],
  bad: ['bad', 'The newest Stagehand didn’t work on this headset', 'It’s using an older one for now, so newer things are missing. If trying again doesn’t help, the next update should.'],
  dark: ['bad', 'The picture stopped on the headset', 'Quit Stagehand there and open it again.'],
};
// how far along the picture is at each step: computer, then cable, then headset
const LIT = { tools: 0, app: 0, plug: 1, allow: 2, copy: 2, start: 3, done: 4 };
const DRIVER = 'https://developers.meta.com/horizon/downloads/package/oculus-adb-drivers/';

/**
 * What the top card says, from what's known and nothing else.
 * → { tone: 'ok' | 'warn' | 'off', title, sub, dev (the app's headset, if any), press: { text, main } | null, done, again }
 */
export function headline(st) {
  const apps = (st.devices || []).filter((d) => d.isApp).sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0) || (b.seen || 0) - (a.seen || 0));
  const dev = apps[0] || null;
  const put = { text: 'Put it on my Quest', main: true };
  const update = { text: 'Update it', main: true };
  const quiet = { text: 'Put it on again', main: false };
  if (!st.on) return { tone: 'off', title: 'Switched off', sub: 'Flip the switch to use your Quest.', dev, press: dev ? null : put };
  const browser = (st.devices || []).find((d) => !d.isApp && d.online);
  if (!dev || (!dev.online && browser)) {
    if (browser) return { tone: 'ok', title: 'Connected in the headset’s browser', sub: 'With the app there’s no address to type.', dev: null, press: put };
    return { tone: 'off', title: 'Your Quest hasn’t connected yet', sub: 'One USB cable, one time. After that it’s all Wi-Fi.', dev: null, press: put };
  }
  const news = COPY[dev.copy];
  if (!dev.online) {
    const sub = `Last seen ${ago(dev.seen)}${dev.vr ? `, on Stagehand ${dev.vr}` : ''}.`;
    if (dev.cable) return { tone: 'warn', title: 'Your Quest needs an update', sub, dev, press: update };
    if (news && news[0] !== 'ok') return { tone: news[0], title: news[1], sub: news[2], dev, press: quiet };
    return { tone: 'off', title: 'Your Quest is asleep or away', sub: `${sub} Open Stagehand on it.`, dev, press: quiet };
  }
  if (dev.cable) return { tone: 'warn', title: 'Your Quest needs an update', sub: 'This one needs the cable, once.', dev, press: update };
  if (news && dev.copy !== 'current') return { tone: news[0] === 'ok' ? 'ok' : 'warn', title: news[1], sub: news[2] || '', dev, press: quiet, again: dev.copy === 'bad' };
  return { tone: 'ok', title: 'Your Quest is connected', sub: '', dev, press: quiet, done: dev.copy === 'current' };
}

/**
 * The top card: how your Quest stands, the one thing to press, and the switch. Putting the app on happens inside it.
 * It's made once and updates in place, so nothing moves under the pointer. → { card, draw(status) }
 */
async function nowCard(switchRow, redraw) {
  const face = h('span.qnow-face', { html: PICS.headset });
  const title = h('div.qnow-title');
  const sub = h('div.quest-d');
  const vers = h('div.qnow-vers');
  const stage = h('div.qapp-stage');
  const card = h('div.quest-card.qnow', null, h('div.qnow-head', null, face, h('div', null, title, sub)), vers, stage, switchRow);
  let st = null;
  let app = api.questapp ? await api.questapp.status().catch(() => ({ step: 'idle' })) : null;
  let shown = null;
  let bar = null;
  let late = null;

  const button = (text, cls, run, ico) => {
    const b = h(`button.btn${cls}`, { type: 'button', html: `${ico ? icon(ico) : ''}<span></span>` });
    b.querySelector('span').textContent = text;
    b.onclick = run;
    return b;
  };
  const start = () => api.questapp.install().then(onApp, (e) => toast({ title: 'That didn’t work', message: e.message, kind: 'err' }));
  const hint = (n, ico, ...what) => h('div.qapp-hint', null, h('span.quest-n', { text: String(n) }), h('span', { html: ico }), h('div', null, ...what));

  // while it's being put on (or has just failed): the steps
  const steps = () => {
    const step = app.step;
    const cancel = () => button('Cancel', '.small.ghost', () => api.questapp.cancel().then(onApp), 'x');
    if (BUSY[step]) {
      bar = h('div.qapp-fill');
      return [h('div.quest-k', { text: BUSY[step] }), h('div.qapp-bar', null, bar), cancel()];
    }
    if (step === 'plug') {
      const driver = h('a', { href: '#', text: 'Meta’s USB driver' });
      driver.onclick = (e) => (e.preventDefault(), api.shell.openExternal(DRIVER));
      const stuck = h('div.quest-d.qapp-stuck', null, 'Still nothing? Some computers need ', driver, ' first.');
      stuck.hidden = true;
      late = setTimeout(() => (stuck.hidden = false), 25000);
      const how = h('details', null, h('summary.quest-d', { text: 'How?' }), h('div.quest-d', { text: 'Make a free developer account at developers.meta.com, then in the Meta Horizon phone app: Devices › your headset › Headset settings › Developer mode.' }));
      return [
        hint(1, icon('person'), h('div.quest-k', { text: 'Developer mode is on' }), how),
        hint(2, PICS.cable, h('div.quest-k', { text: 'Plug the headset into this computer' })),
        hint(3, PICS.headset, h('div.quest-k', { text: 'Put it on and press Allow' })),
        stuck,
        cancel(),
      ];
    }
    if (step === 'allow') {
      return [h('div.qapp-big', null, h('span.qapp-pulse', { html: PICS.headset }), h('div', null, h('div', { text: 'Put the headset on and press Allow' }), h('div.quest-d', { text: 'Tick “Always allow from this computer”.' }))), cancel()];
    }
    if (step === 'done') {
      return [
        h('div.qapp-big.ok', null, h('span', { html: icon('check') }), h('div', { text: 'It’s on your Quest. Look for Stagehand in your apps, under Unknown sources.' })),
        h('div.quest-d', { text: 'You can unplug the cable.' }),
        app.fresh ? h('div.quest-d', { text: 'It’s a fresh copy, so show it where your piano is once more.' }) : null,
      ];
    }
    return [
      h('div.quest-note.bad.qapp-bad', null, h('span', { html: icon('alert') }), h('span', { text: app.error })),
      button('Try again', '.primary.qapp-go', start, 'refresh'),
    ];
  };

  // otherwise: a tick when there's nothing to do, and the one thing to press
  const next = (v) => {
    const out = [];
    if (v.done) out.push(h('div.qapp-big.ok', null, h('span', { html: icon('check') }), h('div', { text: 'Up to date' })));
    if (v.again && api.companion.tryCode) out.push(button('Try it again', '.primary.qapp-go', async () => redraw(await api.companion.tryCode(v.dev.id).catch(() => st)), 'refresh'));
    if (v.press && api.questapp) out.push(button(v.press.text, v.press.main && !v.again ? '.primary.qapp-go' : '.small.ghost', start, v.press.main ? 'download' : 'refresh'));
    return out;
  };

  const chip = (who, version) => h('span.qnow-ver', null, h('span.quest-d', { text: who }), h('b', { text: version ? `Stagehand ${version}` : 'not known yet' }));
  function draw(status) {
    st = status || st;
    if (!st) return;
    const v = headline(st);
    card.dataset.tone = v.tone;
    title.textContent = v.title;
    sub.textContent = v.sub;
    sub.hidden = !v.sub;
    vers.replaceChildren();
    if (v.dev) {
      if (v.dev.online) vers.append(chip('On the headset', v.dev.vr), chip('This computer', st.version));
      vers.append(h('div.quest-d.qnow-app', { text: v.dev.app ? `App put on with ${v.dev.app}` : 'An older app: put it on again once and it can tell its version.' }));
    }
    vers.hidden = !v.dev;
    // done putting it on, and the headset is here: the card says how things stand again
    const busy = !!app && app.step !== 'idle' && !(app.step === 'done' && v.dev && v.dev.online);
    const key = busy ? `${app.step}|${app.error}|${app.fresh}` : JSON.stringify([v.done, v.again, v.press, v.dev && v.dev.id]);
    if (key !== shown) {
      shown = key;
      clearTimeout(late);
      bar = null;
      stage.replaceChildren(...(busy ? steps() : next(v)).filter(Boolean));
    }
    if (bar) {
      const known = app.step === 'tools' || app.step === 'app';
      bar.classList.toggle('loose', !known || !app.pct);
      bar.style.width = known && app.pct ? `${app.pct}%` : '';
    }
  }
  function onApp(s) {
    if (!s || !s.step) return;
    app = s;
    draw();
  }

  if (api.questapp) {
    let on = false;
    const off = api.on('questapp:status', (s) => {
      if (on && !card.isConnected) return off && off();
      on = on || card.isConnected;
      onApp(s);
    });
  }
  return { card, draw };
}

export async function pane(el, setting) {
  let st = await api.companion.status().catch(() => null);
  if (!st) st = { on: false, wanted: false, devices: [] };

  const sw = h('input.toggle', { type: 'checkbox', 'aria-label': 'Quest companion' });
  sw.checked = !!st.on;
  const body = h('div.quest-body');
  const switchRow = mark(setting('Quest companion', 'Off: Stagehand doesn’t use your network for the headset.', sw), 'quest-companion');
  const now = await nowCard(switchRow, (s) => ((st = s), draw()));
  el.append(mark(now.card, 'quest-app'), body);
  sw.onchange = async () => {
    sw.disabled = true;
    try {
      st = await api.companion.setOn(sw.checked);
    } catch (err) {
      toast({ title: 'The Quest companion didn’t start', message: err.message, kind: 'err' });
      st = await api.companion.status().catch(() => st);
    }
    sw.disabled = false;
    sw.checked = !!st.on;
    draw();
  };

  let unfolded = false; // (stays as you left it while the page redraws)
  const draw = () => {
    now.draw(st);
    body.innerHTML = '';
    if (!st.on) {
      if (st.error) body.append(h('p.quest-note.bad', { text: `It couldn’t start: ${st.error}` }));
      if (st.devices.length) body.append(devices());
      return;
    }
    const newCode = h('button.btn.small.ghost', { type: 'button', text: 'New code' });
    newCode.onclick = async () => {
      st = await api.companion.newCode();
      draw();
    };
    body.append(h('div.quest-card.qnow-code', null, h('span.quest-d', { text: 'First time only, if it asks for a code' }), h('b.quest-code', { text: st.code || '····' }), newCode));
    body.append(h('div.quest-card', null, h('div.quest-k', { text: 'The music' }), soundChoice(h)));
    body.append(devices());
    if (!st.devices.some((d) => d.online)) body.append(reach());
    body.append(browser());
  };

  /** The old way, still there for a headset without the app: its browser, at this address. */
  const browser = () => {
    const url = st.url || (st.port ? `https://<this PC>:${st.port}` : '');
    const where = (st.where || []).slice(1);
    const fold = h('details.quest-fold', null,
      h('summary', { text: 'Without the app: the headset’s browser' }),
      h('div.quest-card', null,
        h('div.quest-step', null, h('span.quest-n', { text: '1' }), h('div', null, h('div.quest-k', { text: 'On the Quest, open the Browser and type this' }), h('div.quest-addr', { text: url }))),
        h('div.quest-step', null, h('span.quest-n', { text: '2' }), h('div', null, h('div.quest-k', { text: '“Your connection is not private”? Tap Advanced, then Proceed' }), h('div.quest-d', { text: 'Only the first time: Stagehand made its own certificate for your home network.' }))),
        h('div.quest-step', null, h('span.quest-n', { text: '3' }), h('div', null, h('div.quest-k', { text: 'Type the code above' }))),
        where.length ? h('div.quest-d', { text: `If that address doesn’t open, try: ${where.map((w) => `https://${w.address}:${st.port} (${w.name})`).join(', ')}` }) : null
      )
    );
    fold.open = unfolded;
    fold.ontoggle = () => (unfolded = fold.open);
    return fold;
  };

  /** Can the headset get to this PC? What the PC has seen so far, and what to do about it. */
  const reach = () => {
    const box = h('div.quest-card');
    const r = st.reach;
    const fw = st.firewall;
    const line = (kind, title, text) => box.append(h('div', null, h(`span.status-pill.${kind}`, { text: title }), text ? h('div.quest-d', { text, style: { marginTop: '4px' } }) : null));
    if (r && r.step === 'link') line('ok', 'The headset reached Stagehand', 'Type the code in the headset.');
    else if (r && r.step === 'page') line('ok', 'The page opened in the headset', `From ${r.from}. Type the code there.`);
    else if (r && r.step === 'cert') line('warn', 'The headset found this PC', `From ${r.from}. On its warning page, tap Advanced, then “Proceed to …”.`);
    else if (r) line('warn', 'Another device reached this PC', `From ${r.from}, but the page hasn’t opened yet. Check the address starts with https://.`);
    else line('warn', 'Nothing has reached this PC from the headset yet', 'If the headset keeps looking for your computer, something is in the way. The likeliest is below.');
    if (r && r.step !== 'knock') return box;

    if (fw && fw.network === 'Public') {
      line('bad', 'Windows treats this network as Public', `On a Public network Windows keeps other devices out. If ${fw.netName ? `“${fw.netName}”` : 'this'} is your home network, set it to Private: Windows Settings › Network & internet › Wi-Fi (or Ethernet) › your network › Private network.${api.companion.allowFirewall ? ' Or use the button below.' : ''}`);
    }
    if (fw && (fw.state === 'blocked' || fw.state === 'no-rule')) {
      line('bad', fw.state === 'blocked' ? 'Windows Firewall is blocking Stagehand' : 'Windows Firewall probably blocks Stagehand', fw.state === 'blocked' ? 'This happens when Windows asked whether Stagehand may use the network and the question was closed (it often hides behind the window).' : 'Stagehand isn’t on Windows Firewall’s allowed list yet.');
    } else if (fw && (fw.state === 'allowed' || fw.state === 'off') && fw.network !== 'Public') {
      line('ok', 'Windows Firewall lets the headset in', 'If you have another security program (Norton, McAfee, Bitdefender, Avast…), it may have its own firewall: allow Stagehand there too.');
    }
    if (fw && (fw.state === 'blocked' || fw.state === 'no-rule' || fw.network === 'Public')) {
      if (api.companion.allowFirewall) {
        const fix = h('button.btn.small', { type: 'button', text: 'Let the headset in' });
        fix.onclick = async () => {
          fix.disabled = true;
          fix.textContent = 'Windows will ask for permission…';
          const res = await api.companion.allowFirewall().catch(() => null);
          if (res && res.ok) toast({ title: 'Done', message: 'Windows Firewall now lets your headset reach Stagehand.' });
          else toast({ title: res && res.cancelled ? 'Nothing changed' : 'That didn’t work', message: 'You can do it by hand: see the steps here.', kind: 'err' });
          st = await api.companion.status().catch(() => st);
          draw();
        };
        box.append(h('div', null, fix, h('span.quest-d', { text: ' Adds one rule to Windows Firewall for Stagehand’s Quest page, for home-network devices only.' })));
      }
      box.append(h('div.quest-d', { text: 'By hand: open Start, type Firewall, open “Allow an app through Windows Firewall”, click Change settings, find Stagehand (there may be two lines) and tick Private on each (Public too if your home network shows as Public), then OK.' }));
    }
    if (st.vpn) line('warn', `A VPN is on (${st.vpn})`, 'VPNs often hide this PC from other devices at home. Switch it off, or turn on its “allow local network” option.');
    const tips = h(
      'details',
      null,
      h('summary.quest-d', { text: 'More things to check' }),
      h('ul.quest-d', { style: { margin: '6px 0 0', paddingLeft: '18px' } },
        h('li', { text: 'The Quest and this PC on the same home network. A guest Wi-Fi keeps devices apart, and some routers do on their 5 GHz or mesh network too (“AP isolation”).' }),
        h('li', { text: 'Changed something? Close Stagehand on the headset and open it again.' }),
        h('li', { text: 'In the headset’s browser: type the address exactly, numbers and all. The PC’s name won’t work.' })
      )
    );
    box.append(tips);
    return box;
  };

  const devices = () => {
    const box = h('div.quest-devices');
    box.append(h('div.quest-k', { text: st.devices.length ? 'Your headsets' : 'No headset yet' }));
    for (const d of st.devices) {
      const forget = h('button.btn.small.ghost', { type: 'button', text: 'Forget' });
      forget.onclick = async () => {
        st = await api.companion.forget(d.id);
        draw();
      };
      const what = [d.worn ? 'on your head' : d.online ? 'not on your head' : `last seen ${ago(d.seen)}`, d.vr ? `Stagehand ${d.vr}` : '', d.app ? `app ${d.app}` : ''].filter(Boolean).join(' · ');
      box.append(h('div.quest-dev', null, h(d.online ? 'span.status-pill.ok' : 'span.status-pill', { text: d.online ? 'Connected' : 'Not connected' }), h('span.quest-dev-name', { text: d.name }), h('span.quest-d', { text: what }), forget));
    }
    return box;
  };

  draw();
  const off = api.on('companion:status', (s) => {
    if (!el.isConnected) return off && off();
    st = s;
    sw.checked = !!s.on;
    draw();
  });
}
