# Stagehand handoff

Read this file whole at the start of a session; it is kept short on purpose. Older releases and notes are in
`docs/HISTORY.md`: search it for a version or file name when you need one, never read it whole.

## The user

The user plays guitar and bass, is good at Rocksmith, and is not a programmer. Write to them in plain words: what
changed and what to do, with no code talk. They install updates by unzipping `Stagehand-Windows.zip` and running
`Install Stagehand.bat`. They try every change on their own PC, so "how does it feel/sound/look" questions go to them.
They use Claude a lot and want usage kept low (2026-11-29): small checks, no full test runs here, short notes.

## Standing rules for what we build

- **Visual first (the user's standing rule for everything we make):** "why read when you can see immediately?" Convey state with colour, icons, glow, motion and position before words; keep text short and secondary. Example: a volume at 0 shows as a red, pulsing, crossed-out speaker, not a paragraph.
- **Key controls always in reach:** song volume is in the bottom bar, your guitar's volume on the guitar card (bottom left); a short toast with "Turn it up" appears if you press play with either at 0 (the user lost time hunting for a 0 volume).
- **UI copy:** plain and friendly, typographic apostrophes (’), no jargon.
- **CSS class names:** check for collisions before adding.
- **Menus and toasts:** z-index 300 so they show above the highway (z 200).
- **Renderer:** no frameworks, `h()` / `icon()` / `showMenu()` / `toast()` from `ui.js`.
- **Stems are kept as FLAC (the user's choice, Settings › Storage and add-ons › How songs are split; `settings.stems.format`):** never change that default or convert their stems another way. Anything that reads stems (e.g. `stempart.js`) goes through `loadTrackData`, which decodes FLAC.
- **Add-ons (the user's rule, 2026-12-01):** every optional download is listed in Settings › Storage with Get and Delete, and anything that needs one asks for it (`extras.js`: an entry in `EXTRAS`, `needExtra(id, why)`), never fails silently. The chord transcriber and Rocksmith export tools go there too.
- **Don't tune note detection** (`detect.js`) unless the user asks.
- **Encore shows off every new feature** (the user, 2026-12-01): with each release that adds something, add an entry to `FEATURES` in `encore.js` (what to point at, his line, a move, optional Show me page) and drop entries older than a release or two.
- **Every instrument, one path (the user, 2026-12-24):** Stagehand is to be the place for all music on all instruments, more are coming. Each new one goes the drums' and piano's way: the part is made from the psarc song itself when you pick the instrument (split, read, saved), played on the main highway from the same song list. **Drums, changed by the user the same evening:** an accurate chart made by a player comes first, their own part only when there's none.
- **All four instruments in the headset too (2026-12-24):** guitar, bass, piano and (when built) drums must work flawlessly in the Quest app as well as on the PC. A change to a shared part is checked in both.

## How to add an entry

Put the new release at the top of "Latest releases": a heading line, then **Asked**, **Changed** (a few bullets, the
files touched), **Checked**, **Not done / open**, **Ask the user**. Aim for 10–15 lines, not a page. Keep only the two
newest releases here: move the older one to the top of `docs/HISTORY.md` (under its header) in the same commit.

## Next session

**Drums closer to 100 (asked 2026-12-24: 89 "isn't acceptable" for a music app; to be done in a new session).** Now, on songs the listener never learned from: 23 real ones 0.85, the 15 that aren't jazz 0.90; One 0.92 and Stairway 0.89 against players' charts. How it works: "Reading" under 4.65.0. Scripts and steps: `tools/drums/data/README.md`; nothing of the prepared music is kept, redoing it takes 2 to 3 hours in the background.
- *Where it goes wrong:* which tom (0.73), ride or crash or hat, faint hi-hats under a kick or snare, soft snares. On songs it learned from it does much better than on new real ones, so **more real recordings** is the first thing to get.
- *Try, in this order:* (1) ask the user for 10 to 20 `.psarc` songs with real drumming: with a player's chart laid on (`drumfit.js`) each is a real, marked rock song, exactly what's missing (keep One and Stairway for testing only); (2) three or four times as many STAR and E-GMD clips, BabySlakh (zenodo 4603870, CC BY); (3) finer hearing for the metals (64 to 80 bands instead of 40) and a bigger network, trained longer.
- *Tried, no use:* the beat and the bars around as evidence, limits per song, one tuning for the whole kit, a song's sure hits teaching the listener that kit, deciding hat or ride by the stretch around (it learns that itself).
- *Tried 2026-12-24 with 7 of the user's songs* (a bigger listener: the 6 split pieces plus the whole song and its sides, 64 bands): not in the app. Same test, songs it never learned from: 23 marked ones 0.849 → 0.865, the 15 not jazz 0.899 → 0.933; but on 4 of the user's songs against players' charts 0.738 → 0.735 (Sweet Child 0.60: its ride is heard as a hi-hat). Of 48 official songs tried, 21 have a pro drum chart online. The user must decide: charts first where one fits, and teaching it overnight from their own library.
- *Don't:* train with bfloat16 on the processor (wrong gradients). ADTOF, TensorFlow and madmom were never approved for this. ENST-Drums and IDMT-SMT-Drums are "no derivatives": for testing at most.

**Agreed plan (2026-12-05), in this order:** (1) **Sounds:** a 128-instrument recorded set (GeneralUser GS, check licence) as an add-on for every voice in the picker, plus better dedicated sets where they exist (Salamander grand for Grand piano (done in 4.58), real Rhodes/Wurlitzer, maybe VSCO 2 CE orchestra, all CC0/CC-BY: verify, credit makers); electric piano/synths stay electric because they're recorded from the real ones; fun sounds are real recordings since 4.58 (the user asked for realistic). Needs a soundfont reader and player in plain JS (no npm). (2) **MIDI import:** drop a MIDI file, name auto-filled and editable, saved in a **My songs** section of the songs list (apart from PSARCs; MIDI has no recording, so it isn't forced into PSARC), played with those sounds; piano tracks as falling notes, guitar/bass on the highway later. (3) **Piano screen complete rework** (the user: "it is trash, not easy to navigate in any way"): preview page first. One screen: find a song, pick level, hands, sound, play: everything one click away, no menus. Starting a song from the songs list must stay. Then carry that layout to the rest of the app for cohesion.

**Pop2Piano:** removed in 4.67 at the user's word (Stagehand's own part is better). Don't bring it back.

**Planned next (asked 2026-12-03):** (1) and (2), the edit screen and the fret placement, came in 4.68. (3) Piano: the user wants any song turned into a piano part that's as accurate as possible and fun to play, like a top-difficulty song in PianoVision (falling notes, both hands busy); print-quality notation is NOT the goal. Falling notes, levels (`KEYS_LEVELS`) and the arranger (`piano-arrange.js`, from tabs/lyrics/vocal line) already exist: make the arrangement richer and truer to the recording. Candidates: Tonal (small MIT music-theory library: chord reading, voicings; the user said yes), MMA (backing band from chords, GPL, runs beside the app) explained to the user, no decision. (4) Quest headset piano: the companion has no piano mode yet (`src/companion/app.js` only says "The PC is playing piano"). The user wants a glow-up like PianoVision: easy to pick your piano and start, falling notes onto the keyboard in the headset. (5) Play your piano through Stagehand: the user's piano is a Williams Allegro IV (USB-MIDI). `midi.js` only listens today ("the piano plays its own sound"). Wanted: Stagehand makes the sound, with a sound picker (piano, trumpet and other instruments, fun ones like fart noises). Ideas: a free General MIDI sound set (e.g. FluidR3, MIT) plus CC0 fun samples; play through the low-delay sound path the guitar rig uses; the user turns the piano's own speakers off.

**Kept on purpose, don't clear out:** the flat highway (`highway-classic.js`: the only one a PC without working 3D gets), `levels-legacy.js` and the old highway style names (they convert old saves), the Rocksmith profile writer (Discover › Imports), both listening engines (`vendor/onnxruntime`: the graphics-card one gives the same notes but was about 40% slower on the processor), the original artwork in `docs/`.

**Still open from the chart editor:** editing a song's *own* parts (a fix to an official part needs its overlay on `tab:load`). Which string a bass note was on: only guessed from how the hand moves (`stiffness.js` has no bass measured).

**Open from 4.37.0 (the user hasn't tried any of it yet):** Encore, the App tour, and the lessons' backing sound.

## Latest releases

### 4.71.0 (not released) — Tones and Gear laid out anew, a rig that plugs itself in, real racks (2026-12-30; not tried on Windows)

**Asked:** Gear and Tones nicer and better thought out; the Reliquary pedal gone for “a simpler, normal pedal looking infinite” sustain with wear; footswitches that click on and off (“we don't have a way to actually use a foot pedal”); the cords tidier and everything snapping together; “I would really like it to know where these are supposed to go. And you can override it”; a guitar that looks like one, and picking your own; the rack units realistic like the rest.
**Changed:**
- **Pages:** `css/sound.css` (new, before the skins), `tonespage.js`, `showroom.js`, `gearStrip` in `gearbench.js`.
- **The board** (`rigboard.js`, new, out of `gearbench.js`): numbered groups in signal order, pedalboards and a rack case, plugs that meet, drag with a landing slot; everything snaps, `at` (nudging) is gone. Your guitar or bass at the start is a button (`myguitar.js`; pictures in `art/rig`, free 3D models, credits beside them, tools in `tools/gear/rig-props`).
- **Where gear goes** (`rigorder.js`, new): new and swapped gear finds its place (rig room, tone wizard, MX-50); every piece says why it stands there (`placeWord`); an odd one is only pointed out, one press fixes it, × keeps it your way (kept in `stagehand.rigMyWay`). Nothing on a board moves by itself. Boards with a Loop switcher or Junction, and spring reverb before the amp, are left alone.
- **Endless** took Reliquary's place (key still `Pedal_Sustaint`; Sustain and Level). Old tones keep their hold but lose Bloom, Halo and the Miracle.
- **Footswitches** only click on and off (`lablive.js`; the Hold mode choice is gone; the Drop's own MOMENTARY stays).
- **13 rack units** had drawings: now photographed 3D models with turning knobs (`tools/gear/racks`: `rack.py`, `save-racks.py`).
**Checked:** `rigorder.test.mjs` (new: 672 pieces, 60 shuffled boards, 59 famous tones), `wacky-pedals.cjs Sustaint`, `famous-tones`, `rig`, `gear-about`, `gear-controls`, `gearart`, `tonerecipes`, `css-names` and a few more; `board-audit.js`, the Tones part of `ui3-chromium.js` (`SH_TONES_ONLY=1`) and pictures in Chromium, light looks too. The sound engine isn't touched.
**Not done / open:** `gear-audit`, `famous-audit`, `switch-audit`, `multifx-audit`, `tones-look-audit`, `themes-audit` and `wacky-audit` (rewritten for the footswitches) in `test/e2e` weren't run after the new layout. Old `.ts-*`, `.te-*` rules in the skins are unused.
**Ask the user:** does the order feel right for their own tones; does Endless hold long enough; is their guitar among the ten.

### 4.70.0 — Watch on real guitar teaches you the part (2026-12-29; not tried on Windows)

**Asked:** the dots on the neck were hard to see and chords worse (“we definitely want to show chords in a better way”); three looks were drawn and filmed on the user's own Sweet Child chart, they picked B; “somebody [should] be able to look at this and be able to understand how to play the song better”; bent strings must not cross, “like how real guitar is played”.
**Changed** (`neckview.js` rewritten from the notes up, `nv-` rules in `app.css`):
- **When:** a coming dot fills from the middle and is solid on the beat; a ring round a held note runs down. **Where:** the view is worked out for the whole song when it opens (`simulate`), so it holds still while the hand does and glides ahead of a shift; a long jump is announced (“17th fret”). **How:** pull-off, hammer-on, slide, bend and vibrato are named where they happen.
- **Chords:** one gold hand shape (a barre is one bar), a paper card with name and chord box, the next chord under it, “Same shape, up 1 fret”. Between chords the card shows where the index finger sits and the coming notes.
- **Bends:** `carry` pushes the neighbouring strings along, bunched under the finger (`BUNCH`); strings run straight from finger to nut and bridge (`kink`); vibrato goes one way and never past the note; bends inside chords move too.
- Numbers: frets on single notes (as in the tab above), fingers on chords; the top button turns those into frets. The lens blur and glow passes are gone.
**Checked:** no two strings touch at any bend in Sweet Child (4063 moments); pictures at three window sizes, bass, charts without names, fingers or chords; play, seek, half speed, close and reopen, all in Chromium. Never run on Windows or at full speed on a real graphics card.
**Not done / open:** how far a bend moves (`cm` in `SHAPES`) is set by eye. The card follows the chart's hand position, which can be a fret or more off for a moment in fast runs. Offered: a row of coming chords along the top (look C had it).
**Ask the user:** is it smooth; does a full bend move far enough; can you follow a solo at half speed.
