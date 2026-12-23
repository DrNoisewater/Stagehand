/**
 * The Quest app's first moments (4.64). It runs the newest of two copies of Stagehand's VR code: the one packed in
 * the app, or one the computer handed over later (kept here), so a new Stagehand brings the headset along and the app
 * itself hardly ever has to be put on again. This little file is the only part that stays as it was installed, so what
 * it gives quest.js (below) has to stay the same:
 *   boot = { code: { hash, files }, bad, keep(code), restart(code), fine(), quit() }
 */
const KEPT = 'stagehand-code'; // the cache the newer copy is in
const AT = '/kept-code.json';
const NOTE = 'stagehand.boot'; // { over: the packed copy it replaced, trying: { hash, n }, bad }
const TRIES = 3; // starts that never got going before a newer copy is given up

const note = () => {
  try {
    return JSON.parse(localStorage.getItem(NOTE) || '{}') || {};
  } catch (_) {
    return {};
  }
};
const jot = (more) => {
  try {
    localStorage.setItem(NOTE, JSON.stringify({ ...note(), ...more }));
  } catch (_) {}
};

/** The copy packed in the app: { hash, files: { address: hash } }. */
const packed = await (await fetch('/built.json')).json();
packed.text = async (at) => (await fetch(at)).text();

/** The copy the computer sent, if there is one, it's whole, and the app hasn't been put on again since. */
async function kept() {
  try {
    if (!globalThis.__native && !globalThis.__hostModuleSources) return null; // (a browser, in tests: only the packed one)
    const n = note();
    const hit = n.over === packed.hash && (await (await caches.open(KEPT)).match(AT));
    if (!hit) return null;
    const code = await hit.json();
    if (!code.files || Object.keys(code.files).some((at) => typeof code.texts[at] !== 'string') || code.hash === n.bad) return null;
    return { hash: code.hash, files: code.files, texts: code.texts, text: async (at) => code.texts[at] };
  } catch (_) {
    return null;
  }
}

/** Puts a copy from the computer by: m = { hash, all: { address: hash }, files: { address: text } } (only what differs is sent). */
async function keep(now, m) {
  const texts = {};
  for (const [at, hash] of Object.entries(m.all)) {
    if (typeof m.files[at] === 'string') texts[at] = m.files[at];
    else if (now.files[at] === hash) texts[at] = await now.text(at);
    else throw new Error(`Missing ${at}`);
  }
  const code = { hash: m.hash, files: m.all, texts };
  await (await caches.open(KEPT)).put(AT, new Response(JSON.stringify(code), { headers: { 'content-type': 'application/json' } }));
  jot({ over: packed.hash, trying: null });
  return { ...code, text: async (at) => texts[at] };
}

async function run(code) {
  const mine = code.texts ? `blob:stagehand-${code.hash}` : '';
  if (mine) {
    const was = note().trying;
    const n = was && was.hash === code.hash ? was.n + 1 : 1;
    if (n > TRIES) return jot({ bad: code.hash, trying: null }), run(packed);
    jot({ trying: { hash: code.hash, n } });
    // (the app looks up a script with such an address here, and whatever it asks for in turn beside it)
    const table = (globalThis.__hostModuleSources = globalThis.__hostModuleSources || {});
    for (const [at, text] of Object.entries(code.texts)) table[mine + at] = text;
  }
  let next = null;
  const boot = {
    code: { hash: code.hash, files: code.files },
    bad: note().bad || null,
    keep: async (m) => void (next = await keep(code, m)),
    restart: () => next && run(next),
    fine: () => jot({ trying: null }),
    quit() {
      jot({ trying: null });
      window.close();
    },
  };
  try {
    await (await import(`${mine}/quest.js`)).start(boot);
  } catch (e) {
    console.error(`Stagehand ${code.hash} didn’t start: ${(e && e.stack) || e}`);
    if (!mine) throw e;
    jot({ bad: code.hash, trying: null });
    await run(packed);
  }
}

// the lettering, before anything is written with it
await Promise.all(
  [500, 700, 800].map(async (weight) => {
    try {
      const face = new FontFace('Archivo', `url(/fonts/Archivo-${weight}.ttf)`, { weight: String(weight) });
      document.fonts.add(await face.load());
    } catch (e) {
      console.warn(`Lettering ${weight}: ${e && e.message}`);
    }
  })
);
await run((await kept()) || packed);
