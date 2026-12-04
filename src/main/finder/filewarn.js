/**
 * 4.46: in the song finder's window, song files of the wrong kind get a red box and a warning.
 * Rocksmith files end in _p (PC, the one Stagehand plays), _m (Mac), or other systems' endings.
 * On any page (CustomsForge, Google Drive, other file hosts) the names are found as the page
 * draws, the wrong ones boxed in red with a warning to get the _p one, the PC ones ticked in green.
 * Runs in the page; builds its own elements (no innerHTML: Drive refuses it).
 */
const FILE_WARN_JS = `(() => {
  if (window.__shFileWarn) return;
  window.__shFileWarn = true;
  // a song file's name ends _p / _m / _ps3 / _ps4 / _xbox360 …, then .psarc (or nothing): "Song_v2_m.psarc"
  const RE = /_(p|m|ps3|ps4|xbox360|xbox|xb360|xb1)(?:\\.(?:psarc|zip|rar|7z))?(?=$|[\\s)\\],;:!?"'])/i;
  const WRONG = { m: 'Mac', ps3: 'PlayStation 3', ps4: 'PlayStation 4', xbox: 'Xbox', xbox360: 'Xbox 360', xb360: 'Xbox 360', xb1: 'Xbox One' };
  const css = document.createElement('style');
  css.textContent = [
    '.sh-fw-bad{outline:3px solid #ff3b3b !important;outline-offset:2px;border-radius:6px;box-shadow:0 0 0 6px rgba(255,59,59,.18),0 0 18px rgba(255,59,59,.55) !important;position:relative}',
    '.sh-fw-good{outline:2px solid #3ddc84 !important;outline-offset:2px;border-radius:6px}',
    '.sh-fw-tag{display:inline-block;margin:0 0 0 8px;padding:2px 8px;border-radius:99px;font:700 12px/1.5 system-ui,sans-serif;vertical-align:middle;white-space:nowrap;pointer-events:none}',
    '.sh-fw-tag.bad{background:#ff3b3b;color:#fff;animation:shFwPulse 1.4s ease-in-out infinite}',
    '.sh-fw-tag.good{background:#3ddc84;color:#05210f}',
    '@keyframes shFwPulse{50%{box-shadow:0 0 0 5px rgba(255,59,59,.35)}}',
    '@media (prefers-reduced-motion:reduce){.sh-fw-tag.bad{animation:none}}',
  ].join('');
  (document.head || document.documentElement).append(css);
  // the box goes round the row the name sits in (a list row, a table row, a link), not the whole page
  const boxOf = (el) => el.closest('[role="row"],[role="gridcell"],[role="option"],tr,li,a,[data-id]') || el;
  const mark = (el, kind) => {
    if (!el || el.__shFw === kind || el.closest('.sh-fw-tag')) return;
    const box = boxOf(el);
    if (box.__shFw) return;
    box.__shFw = kind;
    const bad = kind !== 'p';
    box.classList.add(bad ? 'sh-fw-bad' : 'sh-fw-good');
    const tag = document.createElement('span');
    tag.className = 'sh-fw-tag ' + (bad ? 'bad' : 'good');
    tag.textContent = bad ? '✕ ' + WRONG[kind] + ' file: get the one ending in _p (PC)' : '✓ PC file: this one';
    tag.title = bad ? 'Stagehand plays the PC version. Its name ends in _p.' : 'The PC version: Stagehand plays this one.';
    el.after(tag);
  };
  const scan = (root) => {
    const walk = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
    const hits = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = n.nodeValue;
      if (t.length < 4 || t.length > 400 || !/_/.test(t)) continue;
      const m = RE.exec(t);
      if (m && n.parentElement && !n.parentElement.closest('script,style,textarea,input,.sh-fw-tag')) hits.push([n.parentElement, m[1].toLowerCase()]);
    }
    // link titles and Drive's labels hold the name too
    for (const el of (root || document.body).querySelectorAll('[aria-label*="_"],[title*="_"],[data-tooltip*="_"]')) {
      const t = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('data-tooltip') || '';
      const m = RE.exec(t);
      if (m && !el.querySelector('.sh-fw-tag') && !el.closest('.sh-fw-tag')) hits.push([el, m[1].toLowerCase()]);
    }
    for (const [el, k] of hits) mark(el, k === 'xbox360' || k === 'xb360' ? 'xbox360' : k);
  };
  let timer = 0;
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => scan(document.body), 400); };
  scan(document.body);
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, characterData: true });
})();`;

module.exports = { FILE_WARN_JS };
