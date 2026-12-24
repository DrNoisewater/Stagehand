# Drums: the plan (nothing in the app yet)

The user (2026-12-24): drums with the same look as the guitar highway, the part read off the drum stem; accuracy, fun and playability are key; smart features and recording your own beats. They have no drum kit and don't play drums. A playable mockup was made with `highway3d.js`; waiting for their verdict on it.

**The road (mockup):** one lane per piece in the order you see them from the stool: crash, hi-hat, snare, tom 1, tom 2, floor tom, ride. Drums and cymbals are drawn as themselves, all on one plane (raised cymbals were rejected: notes played together must line up). The kick is a bar right across, split left/right for two feet. Size = how hard (ghost notes small, accents ringed). Lanes light up half a bar at a time where they're needed, so a fill is seen coming. An open hi-hat has a tail until it closes. The count (1 & 2 &) runs down the left. The Guitar Hero layout (5 shared colours) stays as an option.

**Easy reading beats looking like Guitar Hero (the user, 2026-12-24):** keep the feel of it, but wherever the road should be built differently so a drummer can play a song at first sight, do that. Drummers read grooves, not single notes: say when a bar is the same as the last one, point out what changed, warn of fills early, keep the same number of beats in view when a song speeds up, and keep far-off notes apart enough to read.

**In the headset too (the user, 2026-12-24): "Drums, piano, guitar and bass all need to work flawlessly on the VR app as well."** Drums are built for the Quest in the same steps as the PC, not afterwards: a kit around you, the controllers as sticks, the same parts, looks and scoring. Every change to the shared highway is checked for all four instruments in the headset's page as well as on the PC; only the user can judge it in the headset itself.

**Looks (the user, 2026-12-24: "the exact same customization options" as guitar and bass):** one shared setting, not a drum copy: style, background and venues, brightness and effects per style, hit feedback, graphics quality. Proven in the mockup: `hdstyle.js` and all six HD styles run on the drum road as they are, with two small changes: evenly spaced lanes in place of the neck's frets (`uGrid`: left edge, lane width), and Frozen Lake and Deep Ocean fading their floor at the road's own sides (they fade at x = -6 to 1, made for a neck). The drums and cymbals get a finish per style (lava rock, cut glass, chrome, ice, mother of pearl, eclipse). Classic keeps polished drums.

**Reading the drum stem** (researched, nothing run here yet):
- Which piece and when: ADTOF (github.com/MZehren/ADTOF), about 0.88 overall on real recordings in an outside test (kick .96, hi-hat .89, cymbals .87, snare .84, toms .59; github.com/miraer/drum2midi). Run it on the whole drum stem, not on split pieces.
- How hard, open or closed, which tom, ride or crash: split the stem into pieces (LarsNet: clear licence; MDX23C DrumSep: better, but its licence and hosting are unclear) and measure each hit.
- Licences: both are CC BY-NC-SA / CC BY-NC (free apps only): download from the source on first use, credit them, never pack them in. The small PyTorch port of ADTOF has no licence: don't copy its code. Cleaner but weaker: ADT_STR (CC BY-SA).
- Nothing hears the hi-hat pedal on its own. Hits that sound unsure should be marked, and any note must be fixable by hand and saved.

**Playing without a kit:** computer keys, game controller, Rock Band or Guitar Hero drums, any USB electronic kit (a "hit each pad" setup screen), and the Quest: a kit around you, controllers as sticks.

**Order:** 1. test the reading on real songs, before anything else; 2. the drum highway, keys and electronic kits, scoring; 3. beats of your own (loop, tighten, keep) into Jam; 4. practice help (the pocket, fills on a loop, a part built up piece by piece, the drummer covers for you); 5. the kit in the headset.
