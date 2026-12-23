# Logo ideas, kept for later

`devil.png` is the user's favourite so far: a devil's hand under a holy note (`devil-small.png` is its simpler drawing
for the taskbar, 48 pixels and under). Put aside on 2026-12-22, not in the app. Not shipped with Stagehand.

What the user said on the way: no mascots or jokes; it's a stage hand that helps you with the music; the music note says
more than a pick; Guitar Hero in feel. Two more were liked, a melting ghoul and a marble hand with a hellfire note:
their recipes are in `make/` too.

**Drawing it again** (`make/`): `parts.html` poses the hand and writes each part's surface as a picture, `ink.py` inks
them, `tile.html` puts the result on the icon's tile, `serve.js` runs a page in Chromium. They need, from npm, in
`make/pkg/`: `three` 0.170.0 (`three/package/`), `three-subdivide` (`sub/package/`), `@webxr-input-profiles/assets`
1.0.20 (`hands/package/`), and Python with numpy, scipy and Pillow. Then: `bash parts.sh`, `python3 ink.py devil`,
`node serve.js tile.html t-devil.png 900 900 "?i=art-devil"`; `devil_s` is the small one.

The hand's shape is the generic hand of `@webxr-input-profiles/assets` (MIT, © 2019 Amazon): if the logo goes into the
app, its licence goes in beside it.

**When it goes in:** `build/icon.*` and the mark in `src/renderer/index.html`; give the .ico a new file name (Windows
remembers the old picture by its path) in `main.js`, `setup.c`, `setup.rc` and `install.ps1`.
