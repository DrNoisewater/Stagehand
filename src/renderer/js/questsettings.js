/** Settings › Quest headset (4.16): the Quest companion switch, the address and code, the headsets it knows. */
import { mark } from './settingsmap.js';
import { api } from './api.js';
import { h, icon, toast } from './ui.js';
import { soundChoice } from './headsound.js';

const ago = (t) => {
  if (!t) return 'never';
  const s = (Date.now() - t) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400 * 2) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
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

/** The card that puts Stagehand's Quest app on the headset. It updates in place, so nothing moves under the pointer. */
async function appCard() {
  const pics = ['headset', 'cable', 'computer'].map((k) => h('span.qapp-pic', { html: PICS[k] }));
  const stage = h('div.qapp-stage');
  const card = h('div.quest-card.qapp', null, h('div.qapp-head', null, h('div.quest-k', { text: 'The Stagehand app for your Quest' }), h('div.qapp-row', null, ...pics)), stage);
  let shown = null;
  let bar = null;
  let late = null;

  const button = (text, cls, run, ico) => {
    const b = h(`button.btn${cls}`, { type: 'button', html: `${ico ? icon(ico) : ''}<span></span>` });
    b.querySelector('span').textContent = text;
    b.onclick = run;
    return b;
  };
  const start = () => api.questapp.install().then(draw, (e) => toast({ title: 'That didn’t work', message: e.message, kind: 'err' }));
  const hint = (n, ico, ...what) => h('div.qapp-hint', null, h('span.quest-n', { text: String(n) }), h('span', { html: ico }), h('div', null, ...what));

  const build = (st) => {
    const step = st.step;
    const cancel = () => button('Cancel', '.small.ghost', () => api.questapp.cancel().then(draw), 'x');
    bar = null;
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
        h('div.quest-d', { text: 'From now on just open it: it finds this computer by itself. You can unplug the cable.' }),
        st.fresh ? h('div.quest-d', { text: 'It’s a fresh copy, so show it where your piano is once more.' }) : null,
        button('Put it on again', '.small.ghost', start, 'refresh'),
      ];
    }
    return [
      step === 'error' ? h('div.quest-note.bad.qapp-bad', null, h('span', { html: icon('alert') }), h('span', { text: st.error })) : null,
      button(step === 'error' ? 'Try again' : 'Put it on my Quest', '.primary.qapp-go', start, step === 'error' ? 'refresh' : 'download'),
      h('div.quest-d', { text: 'One USB cable, one time. After that it’s all over Wi-Fi.' }),
    ];
  };

  const draw = (st) => {
    if (!st || !st.step) return;
    const key = `${st.step}|${st.error}|${st.fresh}`;
    if (key !== shown) {
      shown = key;
      clearTimeout(late);
      stage.replaceChildren(...build(st).filter(Boolean));
      const lit = LIT[st.step];
      // computer is pics[2], cable pics[1], headset pics[0]
      pics.forEach((p, i) => {
        const at = 2 - i;
        p.classList.toggle('lit', lit !== undefined && (lit > at || lit === 4));
        p.classList.toggle('now', lit === at);
      });
    }
    if (bar) {
      const known = st.step === 'tools' || st.step === 'app';
      bar.classList.toggle('loose', !known || !st.pct);
      bar.style.width = known && st.pct ? `${st.pct}%` : '';
    }
  };

  draw(await api.questapp.status().catch(() => ({ step: 'idle' })));
  let on = false;
  const off = api.on('questapp:status', (st) => {
    if (on && !card.isConnected) return off && off();
    on = on || card.isConnected;
    draw(st);
  });
  return card;
}

export async function pane(el, setting) {
  let st = await api.companion.status().catch(() => null);
  if (!st) st = { on: false, wanted: false, devices: [] };

  const sw = h('input.toggle', { type: 'checkbox', 'aria-label': 'Quest companion' });
  sw.checked = !!st.on;
  const body = h('div.quest-body');
  if (api.questapp) el.append(mark(await appCard(), 'quest-app'));
  el.append(
    mark(setting(
      'Quest companion',
      'Play from a Meta Quest headset: the highway and your backgrounds all around you, or falling notes on your real piano. Your guitar and piano stay plugged into this PC, exactly as now. Off: Stagehand doesn’t use your network for this.',
      sw
    ), 'quest-companion'),
    body
  );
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

  const draw = () => {
    body.innerHTML = '';
    if (!st.on) {
      if (st.error) body.append(h('p.quest-note.bad', { text: `It couldn’t start: ${st.error}` }));
      if (st.devices.length) body.append(devices());
      return;
    }
    const url = st.url || (st.port ? `https://<this PC>:${st.port}` : '');
    const addr = url.replace(/^https:\/\//, '');
    body.append(h('h3.qapp-or', { text: 'Or use the headset’s browser' }));
    const card = h(
      'div.quest-card',
      null,
      h('div.quest-step', null, h('span.quest-n', { text: '1' }), h('div', null, h('div.quest-k', { text: 'On the Quest, open the Browser and type this in the address bar' }), h('div.quest-addr', { text: `https://${addr}` }))),
      h('div.quest-step', null, h('span.quest-n', { text: '2' }), h('div', null, h('div.quest-k', { text: 'The first time, it warns “Your connection is not private”' }), h('div.quest-d', { text: 'That’s expected: Stagehand made its own certificate for your home network. Tap Advanced, then “Proceed to …”. It only asks once.' }))),
      h('div.quest-step', null, h('span.quest-n', { text: '3' }), h('div', null, h('div.quest-k', { text: 'Type this code in the headset' }), h('div.quest-code', { text: st.code || '····' })))
    );
    const newCode = h('button.btn.small.ghost', { type: 'button', text: 'New code' });
    newCode.onclick = async () => {
      st = await api.companion.newCode();
      draw();
    };
    const where = (st.where || []).slice(1);
    card.append(h('div.quest-foot', null, h('span.quest-d', { text: where.length ? `If that address doesn’t open, try: ${where.map((w) => `https://${w.address}:${st.port} (${w.name})`).join(', ')}` : 'The Quest must be on the same home network as this PC.' }), newCode));
    body.append(card);
    if (!st.devices.some((d) => d.online)) body.append(reach());
    body.append(h('div.quest-card', null, h('div.quest-k', { text: 'Play the music through' }), soundChoice(h)));
    body.append(h('p.quest-note', { text: 'The headset remembers this PC: next time, open the same address and it connects by itself.' }));
    body.append(devices());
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
    else line('warn', 'Nothing has reached this PC from the headset yet', 'If the page never loads in the headset, something is stopping it on the way. The likeliest is below.');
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
          if (res && res.ok) toast({ title: 'Done', message: 'Windows Firewall now lets devices on your home network open Stagehand’s Quest page.' });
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
        h('li', { text: 'Typed exactly, with the numbers and the :port at the end. The PC’s name won’t work; the numbers will (Pi-hole doesn’t matter for those).' }),
        h('li', { text: 'Try the address on a phone on the same Wi-Fi. If the phone opens it too, the problem is in the headset; if not, it’s this PC or the router.' })
      )
    );
    box.append(tips);
    return box;
  };

  const devices = () => {
    const box = h('div.quest-devices');
    box.append(h('div.quest-k', { text: st.devices.length ? 'Headsets' : 'No headset yet' }));
    for (const d of st.devices) {
      const forget = h('button.btn.small.ghost', { type: 'button', text: 'Forget' });
      forget.onclick = async () => {
        st = await api.companion.forget(d.id);
        draw();
      };
      let copy = null;
      if (COPY[d.copy]) {
        const [kind, news, what] = COPY[d.copy];
        copy = h('div.quest-dev-copy', null, h('div', null, h(`span.status-pill.${kind}`, { text: d.copy === 'current' && st.version ? `${news} with Stagehand ${st.version}` : news }), what ? h('div.quest-d', { text: what }) : null));
        if (d.copy === 'bad' && api.companion.tryCode) {
          const again = h('button.btn.small', { type: 'button', text: 'Try it again' });
          again.onclick = async () => {
            again.disabled = true;
            st = await api.companion.tryCode(d.id).catch(() => st);
            if (!d.online) toast({ title: 'Ready for another try', message: 'Open Stagehand on the headset and it gets the newest one again.' });
            draw();
          };
          copy.append(again);
        }
      }
      box.append(h('div.quest-dev', null, h(d.online ? 'span.status-pill.ok' : 'span.status-pill', { text: d.online ? 'Connected' : 'Not connected' }), h('span.quest-dev-name', { text: d.name }), h('span.quest-d', { text: d.online ? '' : `last seen ${ago(d.seen)}` }), forget, copy));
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
