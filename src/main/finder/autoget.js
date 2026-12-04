/**
 * 4.46: on a file host's page (not CustomsForge: its clicks stay yours), the song finder presses the
 * Download button for you. Google Drive, Dropbox, MediaFire (its button's link, plain or scrambled) and Pixeldrain: their usual pages lead
 * straight to the file. A Mac or console file (name ending _m, _ps3, _xbox360 …) is never taken: the
 * red box (filewarn.js) shows instead. Drive folders, Mega and the rest stay yours to click.
 */

/** Read in the page: its title, MediaFire's button, Drive's "download anyway" form. */
const LOOK_JS = `(() => {
  // MediaFire: the button's link, or (newer pages) the same link kept scrambled in data-scrambled-url
  const b = document.querySelector('a#downloadButton, a[aria-label="Download file"], .download_link a.input');
  let mf = b && /^https?:/.test(b.href) ? b.href : '';
  if (!mf && b && b.dataset.scrambledUrl) {
    try {
      mf = atob(b.dataset.scrambledUrl);
    } catch (_) {}
  }
  const f = document.querySelector('form#download-form[action], form[action*="/download"]');
  const fields = f ? [...f.querySelectorAll('input[name]')].map((i) => [i.name, i.value]) : [];
  return { title: document.title || '', mediafire: mf, form: f ? f.action : '', fields };
})()`;

const WRONG = /_(m|ps3|ps4|xbox360|xbox|xb360|xb1)(\.(psarc|zip|rar|7z))?(?=$|[\s)\],;:!?"'-])/i;
/** Whether a file name (or a page title holding it) is a Mac or console file. */
const wrongFile = (s) => WRONG.test(String(s || ''));

/**
 * Where to go for the file itself, from the page's address and what LOOK_JS read (look).
 * Returns { url, host } or null (nothing to press here, or the wrong file).
 */
function downloadFor(pageUrl, look = {}) {
  let u;
  try {
    u = new URL(pageUrl);
  } catch (_) {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const name = decodeURIComponent(u.pathname);
  if (wrongFile(name) || wrongFile(look.title)) return null;
  // Drive: a file's page (/file/d/ID/view, /open?id=ID, /uc?id=ID) → the file itself
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    const id = (/\/file\/d\/([\w-]{10,})/.exec(u.pathname) || [])[1] || (/^\/(open|uc)$/.test(u.pathname) && u.searchParams.get('id'));
    if (id && /^[\w-]+$/.test(id)) return { url: `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`, host: 'Google Drive' };
    return null;
  }
  // Drive's "can't scan this file for viruses" page: its own Download anyway form
  if (host === 'drive.usercontent.google.com' && look.form) {
    try {
      const f = new URL(look.form, pageUrl);
      if (f.hostname !== 'drive.usercontent.google.com') return null;
      for (const [k, v] of look.fields || []) f.searchParams.set(k, v);
      return { url: f.href, host: 'Google Drive' };
    } catch (_) {
      return null;
    }
  }
  // Dropbox: the same link with dl=1 is the file
  if (host === 'www.dropbox.com' || host === 'dropbox.com') {
    if (!/^\/(s|scl\/fi)\//.test(u.pathname) || u.searchParams.get('dl') === '1') return null;
    u.searchParams.set('dl', '1');
    return { url: u.href, host: 'Dropbox' };
  }
  // MediaFire: its big Download button's link
  if (/(^|\.)mediafire\.com$/.test(host) && look.mediafire) {
    try {
      const d = new URL(look.mediafire);
      if (!/(^|\.)mediafire\.com$/.test(d.hostname) || wrongFile(decodeURIComponent(d.pathname))) return null;
      return { url: d.href, host: 'MediaFire' };
    } catch (_) {
      return null;
    }
  }
  // Pixeldrain: /u/ID → the file
  if (host === 'pixeldrain.com') {
    const id = (/^\/u\/(\w+)$/.exec(u.pathname) || [])[1];
    if (id) return { url: `https://pixeldrain.com/api/file/${id}?download`, host: 'Pixeldrain' };
  }
  return null;
}

module.exports = { LOOK_JS, downloadFor, wrongFile };
