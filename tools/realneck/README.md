# Watch on real guitar: the pictures, and how to look at it

The view is `src/renderer/js/neckview.js`; the pictures it uses are in `src/renderer/art/neck/` and are made here.

- **The guitars** (`LOOKS` and `LOOK` in the view): `bird` "Free Bird" (the user plays a PRS), `stage` rosewood, `sun` maple,
  `studio` ebony. Each is a board, body, metal, light and floor. A new one also needs a pick (`picks.py`).
- **How it works:** the string shapes, note lights and swings go to the shaders as uniforms (`U`), so string shadows, dirt
  beside frets and coloured light are worked out per dot (`neckLight`); a ringing string is a ribbon (`blurMat`) whose
  see-through-ness is the time spent at each place; `lens` blurs only past the hand; the floor is one blurred picture.
- **The birds** (`birds.py`) are our own drawings, feather by feather: don't copy PRS's own birds, headstock or name.
- **Making them again:** in an empty folder with `art/` and `dl/wm/rose1_diff.png` ("Rosewood veneer1 diff", Poly Haven, CC0,
  3840 px, from Wikimedia Commons): `bake.py guitar`, `bake.py bass`, `floors.py`, `picks.py` (Python, numpy, scipy, Pillow);
  copy `art/` over. Boards are 24 frets long. `apartment.bin` is Poly Haven's room light from `@pmndrs/assets` (CC0),
  512 × 256 half floats.
- **Looking at it** (Chromium): `node tools/realneck/still.js <out> bird 1440 810 1.4 5.0` (`CHART=bass` or `riff` for other
  demo songs), `node tools/realneck/swap.js` checks swapping guitars while a song plays (30 seconds).
