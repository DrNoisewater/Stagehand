/**
 * The take card: what you see when you press Stop on Record take. Your take's
 * waveform with a light sweeping across while Stagehand listens, then the
 * notes it heard dropping onto a little six-lane (or four-lane) tab under it
 * in string colours, three steps lighting up while it works, tiles for notes,
 * chords and spots to check, and the next
 * steps: Listen, Play my part. One of the crew drops by (bass players on a
 * bass take, the riff scribes on a guitar take).
 *
 *   const card = takeCard({ kind, title, L, R, rate, seconds });
 *   card.done(part, { onPlay }) · card.failed(message, retry) · card.close()
 */
import { h, icon, modal } from './ui.js';
import { cameo, scrap } from './cameo.js';

const STRING = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff'];
const PX_PER_S = 110; // how wide a second of your take is on the card
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.calm === 'true';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function css(name, fallback) {
  return getComputedStyle(document.body).getPropertyValue(name).trim() || fallback;
}

/** Min/max per pixel column, for drawing the waveform. */
function peaks(L, R, cols) {
  const n = L.length;
  const out = new Float32Array(cols * 2);
  const step = n / cols;
  for (let c = 0; c < cols; c++) {
    let lo = 0;
    let hi = 0;
    for (let i = Math.floor(c * step), e = Math.min(n, Math.floor((c + 1) * step)); i < e; i++) {
      const v = R ? (L[i] + R[i]) / 2 : L[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    out[c * 2] = lo;
    out[c * 2 + 1] = hi;
  }
  return out;
}

export function takeCard({ kind = 'guitar', title = 'Your take', song = '', L, R, rate = 48000, seconds, riff = false, stem = false }) {
  const bass = kind === 'bass';
  const lanes = bass ? 4 : 6;
  const dur = seconds || (L ? L.length / rate : 1);
  let W = Math.max(520, Math.min(6000, Math.ceil(dur * PX_PER_S))); // widened to the card once it's open (a whole song stays under 6000 px)
  const WAVE_H = 74;
  const LANE = 17;
  const TAB_H = lanes * LANE + 10;
  const H = WAVE_H + TAB_H;
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  const canvas = h('canvas.tkc-canvas', { width: String(W * dpr), height: String(H * dpr), style: { width: `${W}px`, height: `${H}px` }, 'aria-hidden': 'true' });
  const sweep = h('div.tkc-sweep', { 'aria-hidden': 'true' });
  const head = h('div.tkc-playhead', { 'aria-hidden': 'true', hidden: true });
  const stageEl = h('div.tkc-stage', { style: { width: `${W}px`, height: `${H}px` } }, canvas, sweep, head);
  stageEl.style.setProperty('--tkc-w', `${W}px`);
  const scroller = h('div.tkc-scroll', null, stageEl);
  const tape = scrap('cream-masking-tape', { cls: 'tkc-tape', enter: 'slap' });
  const waveBox = h('div.tkc-wavebox', null, scroller, tape || '');
  const status = h('div.tkc-status', { role: 'status' }, h('span.tkc-dot'), h('span', { text: 'Listening for notes…' }));
  const chips = h('div.tkc-chips');
  const savedAs = h('button.rf-saved', { type: 'button', hidden: true, title: 'Show it in the list' });
  let open = true;
  // three steps that light up as Stagehand works: kept, notes and chords, strings and frets
  const STEPS = [stem ? 'Stem ready' : 'Recording kept', 'Notes and chords', 'Strings and frets'];
  const stepEls = STEPS.map((t) => h('div.tkc-step', null, h('span.tkc-stepdot'), h('span', { text: t })));
  const steps = h('div.tkc-steps', { 'aria-hidden': 'true' }, ...stepEls);
  const setStep = (n) => stepEls.forEach((el, i) => {
    el.classList.toggle('done', i < n);
    el.classList.toggle('now', i === n);
    el.firstChild.innerHTML = i < n ? icon('check') : '';
  });
  setStep(0);
  const stats = h('div.tkc-stats', { hidden: true });
  const crew = cameo(bass ? 'event-take-bass' : 'event-take-guitar', { cls: 'tkc-cameo', enter: 'rise', delay: 150 });
  const body = h('div.tkc', null,
    crew || '',
    h('div.tkc-head', null,
      h('span.tkc-kind', { html: `${icon('record')}<span>${bass ? 'Bass' : 'Guitar'} ${riff ? 'riff' : stem ? '· from the stems' : 'take'}</span>` }),
      h('b.tkc-title', { text: title }),
      h('span.tkc-sub', { text: [song, fmt(dur)].filter(Boolean).join(' · ') })
    ),
    savedAs,
    steps,
    waveBox,
    stats,
    status,
    chips
  );

  // what Listen plays: your take through your tone (it arrives a moment after Stop)
  let aL = null;
  let aR = null;
  const listen = h('button.btn.soft', { type: 'button', html: `${icon('ear')}<span>Listen</span>`, disabled: true, title: 'Your take, as you heard it' });
  const closeBtn = h('button.btn.ghost', { type: 'button', text: 'Close' });
  const editBtn = h('button.btn.soft', { type: 'button', html: `${icon('edit')}<span>Edit chart</span>`, title: 'Check and fix the notes', hidden: true });
  const play = h('button.btn.primary', { type: 'button', html: `${icon('play')}<span>${riff ? 'Play my riff' : 'Play my part'}</span>`, disabled: true });
  const m = modal({ title: riff ? 'Riff saved' : stem ? 'Part charted' : 'Take saved', body, footer: [listen, editBtn, closeBtn, play], wide: true, onClose: () => ((open = false), stopListen()) });
  closeBtn.onclick = () => m.close();

  // ---- drawing: as wide as the card, or wider (it scrolls) for a long take
  W = Math.max(W, scroller.clientWidth || 0);
  canvas.width = Math.round(W * dpr);
  canvas.style.width = `${W}px`;
  stageEl.style.width = `${W}px`;
  stageEl.style.setProperty('--tkc-w', `${W}px`);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const pk = L ? peaks(L, R, W) : null;
  let notes = []; // [{ x, s, f, unsure, chordId }]
  let shown = 0; // how many notes have dropped in (they arrive left to right)

  function draw() {
    ctx.clearRect(0, 0, W, H);
    // the waveform: quiet ink, brighter where notes were heard
    const mid = WAVE_H / 2;
    ctx.fillStyle = css('--ink-3', '#97a3aa');
    ctx.globalAlpha = notes.length ? 0.45 : 0.7;
    if (pk) {
      for (let x = 0; x < W; x++) {
        const lo = pk[x * 2];
        const hi = pk[x * 2 + 1];
        const a = Math.max(1, (hi - lo) * mid * 1.6);
        ctx.fillRect(x, mid - Math.min(mid, hi * mid * 1.6), 1, Math.min(WAVE_H, a));
      }
    }
    ctx.globalAlpha = 1;
    // the strings: thin at the top, as you look down at the neck
    const y0 = WAVE_H + 6;
    for (let i = 0; i < lanes; i++) {
      const s = lanes - 1 - i;
      ctx.fillStyle = STRING[s];
      ctx.globalAlpha = 0.28;
      ctx.fillRect(0, y0 + i * LANE + LANE / 2, W, 1);
    }
    ctx.globalAlpha = 1;
    // the notes heard, as frets on their strings
    ctx.font = `700 11px ${css('--font', 'Archivo, system-ui, sans-serif')}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let k = 0; k < Math.min(shown, notes.length); k++) {
      const n = notes[k];
      const lane = lanes - 1 - n.s;
      const y = y0 + lane * LANE + LANE / 2;
      const label = String(n.f);
      const w = Math.max(16, ctx.measureText(label).width + 8);
      // where it was heard, on the waveform
      ctx.fillStyle = STRING[n.s];
      ctx.globalAlpha = 0.5;
      ctx.fillRect(n.x, 4, 1.5, WAVE_H - 8);
      // a held note rings on along its string, as on the highway
      if (n.w > w / 2) {
        ctx.globalAlpha = 0.55;
        ctx.fillRect(n.x, y - 2, n.w, 4);
      }
      ctx.globalAlpha = 1;
      roundRect(ctx, n.x - w / 2, y - 7.5, w, 15, 4);
      ctx.fillStyle = n.unsure ? '#2a2418' : '#14171d';
      ctx.fill();
      ctx.lineWidth = n.unsure ? 1.5 : 1.25;
      ctx.strokeStyle = n.unsure ? css('--tungsten', '#ffb547') : STRING[n.s];
      if (n.unsure) ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = n.unsure ? css('--tungsten', '#ffb547') : '#fff';
      ctx.fillText(label, n.x, y + 0.5);
    }
  }
  draw();

  // ---- listening back (the take as you heard it, with a playhead)
  let src = null;
  let raf = 0;
  // Listen goes through Stagehand's sound path (the song's output), never Windows' default
  let t0 = 0;
  let out = null;
  function stopListen() {
    cancelAnimationFrame(raf);
    head.hidden = true;
    if (src) {
      try {
        src.stop();
      } catch (_) {}
      src.disconnect();
    }
    src = null;
    listen.innerHTML = `${icon('play')}<span>Listen</span>`;
  }
  listen.onclick = async () => {
    if (src) return stopListen();
    if (!aL) return;
    const { engine } = await import('./stage.js');
    out = await engine.extraOut();
    const ac = out.ctx;
    const buf = ac.createBuffer(2, aL.length, rate);
    buf.copyToChannel(aL, 0);
    buf.copyToChannel(aR || aL, 1);
    src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(out.node);
    t0 = ac.currentTime;
    const me = src;
    src.onended = () => src === me && stopListen();
    src.start();
    head.hidden = false;
    listen.innerHTML = `${icon('stop')}<span>Stop</span>`;
    const tick = () => {
      if (!src) return;
      const x = ((ac.currentTime - t0) / dur) * W;
      head.style.transform = `translateX(${x}px)`;
      // keep the playhead in view
      if (x > scroller.scrollLeft + scroller.clientWidth - 40) scroller.scrollLeft = x - 60;
      raf = requestAnimationFrame(tick);
    };
    tick();
  };

  function stat(cls, ic, n, label, title) {
    return h(`div.tkc-stat${cls ? `.${cls}` : ''}`, { title: title || '' }, h('span.tkc-static', { html: icon(ic) }), h('div', null, h('b', { text: String(n) }), h('small', { text: label })));
  }

  return {
    /** Still on screen? */
    get open() {
      return open;
    },
    /** The riff is on disk: its name and where to find it. */
    saved(part) {
      savedAs.innerHTML = `${icon('check')}<span></span>`;
      savedAs.lastChild.textContent = `Saved as ${part.name} in My riffs`;
      savedAs.hidden = false;
      savedAs.onclick = async () => {
        m.close();
        (await import('./riffs.js')).showRiff(part.id);
      };
    },
    /** Which step Stagehand is on (0 keeping the recording, 1 notes and chords, 2 strings and frets). */
    step(n) {
      setStep(n);
    },
    /** How far the listening has got (0–1): the second step's bar fills. */
    listening(d) {
      const el = stepEls[1];
      if (el) el.style.setProperty('--done', String(Math.round(d * 100) / 100));
    },
    /** Your take through your tone, for Listen. */
    setAudio(L2, R2) {
      aL = L2;
      aR = R2;
      listen.disabled = !aL;
    },
    /** The part is charted: show what was heard and offer to play it. */
    done(part, { onPlay } = {}) {
      body.classList.add('tkc-done');
      sweep.hidden = true;
      setStep(3);
      const tab = part.tab;
      // recording time of each chart note: song time less the take's offset
      const offs = (part.events || []).filter((e) => e.rt !== undefined).map((e) => e.t - e.rt).sort((a, b) => a - b);
      const off = offs.length ? offs[Math.floor(offs.length / 2)] : 0;
      const xOf = (t) => ((t - off) / dur) * W;
      notes = [];
      for (const n of tab.notes) notes.push({ x: xOf(n.t), w: (n.sus / dur) * W, s: n.s, f: n.f, unsure: !!n.unsure });
      for (const c of tab.chordEvents) for (const st of c.strings) notes.push({ x: xOf(c.t), w: (c.sus / dur) * W, s: st.s, f: st.f, unsure: !!c.unsure });
      notes.sort((a, b) => a.x - b.x);
      const nN = tab.notes.length;
      const nC = tab.chordEvents.length;
      const check = tab.notes.filter((x) => x.unsure).length + tab.chordEvents.filter((x) => x.unsure).length;
      const names = [...new Set(tab.chordEvents.map((c) => (tab.chords[c.chord] || {}).name).filter(Boolean))];
      status.replaceChildren();
      if (!nN && !nC) {
        status.classList.add('tkc-empty');
        status.append(h('span', { text: 'No notes heard. Your recording is kept: was your instrument plugged in and turned up?' }));
        shown = 0;
        draw();
        return;
      }
      status.append(h('span.tkc-ok', { html: icon('check') }), h('span', { text: check ? 'Charted. A few spots are marked to check.' : 'Charted. Ready to play.' }));
      stats.hidden = false;
      stats.replaceChildren(
        stat('tkc-notes', 'music', nN, nN === 1 ? 'note' : 'notes'),
        stat('tkc-chords', 'grid', nC, nC === 1 ? 'chord' : 'chords', names.join(', ')),
        stat(check ? 'tkc-warn' : 'tkc-good', check ? 'flag' : 'check', check, 'to check', check ? 'Ringed with dashes: Stagehand wasn’t sure. Check them in the edit screen.' : 'Nothing to check')
      );
      chips.replaceChildren(...names.slice(0, 8).map((n) => h('span.tkc-chip.tkc-name', { text: n })));
      editBtn.innerHTML = check ? `${icon('hand')}<span>Check the ${check}</span>` : `${icon('edit')}<span>Edit chart</span>`;
      editBtn.hidden = false;
      editBtn.onclick = async () => {
        m.close();
        (await import('./charteditor.js')).openEditor({ songId: part.songId, partId: part.id });
      };
      // looped a section: pick the pass that becomes the chart (the others are kept)
      if (part.passes && part.passes.length > 1) {
        const pick = h('div.tkc-passes', { role: 'group', 'aria-label': 'Which time round' }, h('span', { text: 'Times round:' }));
        part.passes.forEach((p, i) => {
          const b = h('button.chip', { type: 'button', text: `Pass ${i + 1}`, 'aria-pressed': String(i === part.pass), title: 'Make this pass the chart (the others are kept)' });
          b.onclick = async () => {
            if (i === part.pass) return;
            const { choosePass } = await import('./takepart.js');
            this.done(await choosePass(part.songId, part.id, i), { onPlay });
          };
          pick.append(b);
        });
        chips.append(pick);
      }
      play.disabled = false;
      play.onclick = () => {
        m.close();
        if (onPlay) onPlay(part);
      };
      play.focus();
      // the notes drop in left to right
      if (calm()) {
        shown = notes.length;
        draw();
        return;
      }
      const start = performance.now();
      const span = Math.min(900, 120 + notes.length * 18);
      const step = () => {
        shown = Math.ceil(((performance.now() - start) / span) * notes.length);
        draw();
        if (shown < notes.length) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    /** Charting failed: the recording is kept; offer to try again. */
    failed(message, retry) {
      sweep.hidden = true;
      body.classList.add('tkc-failed');
      status.replaceChildren(h('span.tkc-bad', { html: icon('alert') }), h('span', { text: `Couldn’t chart it: ${message} Your recording is kept.` }));
      if (retry) {
        const again = h('button.btn.small', { type: 'button', text: 'Try again' });
        again.onclick = () => {
          body.classList.remove('tkc-failed');
          sweep.hidden = false;
          status.replaceChildren(h('span.tkc-dot'), h('span', { text: 'Listening for notes…' }));
          retry();
        };
        status.append(again);
      }
    },
    close: () => m.close(),
  };
}

function roundRect(ctx, x, y, w, hgt, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + hgt, r);
  ctx.arcTo(x + w, y + hgt, x, y + hgt, r);
  ctx.arcTo(x, y + hgt, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
