# Watch on real guitar: the more realistic look (mock-ups, 2026-12-30)

Not in the app yet. `neckview-next.js` is a working copy of `src/renderer/js/neckview.js` (4.70.0) with a new
scene; the clips shown to the user were filmed from it in Chromium. Once a look is picked, move it over the original.

- **Looks** (`LOOK` near the top): `stage` rosewood, `sun` maple, `studio` ebony, `bird` ("Free Bird":
  the user plays a PRS: rosewood with birds in flight, teal flame top, three posts a side). Each is a board, body, metal, light and floor.
- **How it works:** the string shapes, note lights and swings go to the shaders as uniforms (`U`), so string shadows, dirt
  beside frets and coloured light are worked out per dot (`neckLight`); a ringing string is a ribbon (`blurMat`) whose
  see-through-ness is the time spent at each place; `lens` blurs only past the hand; the floor is one blurred picture.
- **Chords** (the user, 2026-12-30: make the shape stand out, open strings looked strange): the hand shape is one gold outline
  with a warm pool of light under it, the rest steps back (`pool`, `LOOK.spot`); the next shape shows dashed, and the shape
  glides there just before the beat (`GLIDE`). Open strings ring as plain metal with a small ring at the nut (`inChord`,
  `run` in the shaders). Single notes light their whole string as before.
- **The birds** (`tools/birds.py`) are our own drawings, feather by feather: don't copy PRS's own birds, headstock or name.
- **Pictures** (`art/`, served as `/neckart/`): made by `tools/bake.py` and `tools/floors.py` from "Rosewood veneer1 diff"
  (Poly Haven, CC0, on Wikimedia Commons, 3840 px). `apartment.bin` is Poly Haven's room light from `@pmndrs/assets` (CC0).
- **Before release:** move `art/` into `src/renderer/art/`; bass needs its own boards (`bake.py` has guitar measures and
  22 frets, a PRS may have 24); draw the looks' choice; remove `window.__nv` and `window.__ms`; try it at full speed on a real graphics card.
