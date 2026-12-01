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
- **Don't tune note detection** (`detect.js`) unless the user asks.
- **Encore shows off every new feature** (the user, 2026-12-01): with each release that adds something, add an entry to `FEATURES` in `encore.js` (what to point at, his line, a move, optional Show me page) and drop entries older than a release or two.

## How to add an entry

Put the new release at the top of "Latest releases": a heading line, then **Asked**, **Changed** (a few bullets, the
files touched), **Checked**, **Not done / open**, **Ask the user**. Aim for 10–15 lines, not a page. Keep only the two
newest releases here: move the older one to the top of `docs/HISTORY.md` (under its header) in the same commit.

## Next session (the user, 2026-12-01): a chart editor, and parts made from stems

The user wants these built to a very high standard: take the time, test properly. Start a fresh session from `main` once 4.37.0 is merged.

**1. Chart editor.** Fix wrong notes, add a missing solo, or chart a song by playing it in.
- The part format to edit is the one the highway already plays (`sng.js` `toTab` / `xmlarr.js`; a hand-built example is `lessons.js` `lessonChart`): `notes` (t, s, f, sus, techniques, `bends`, `slideTo`), `chords` + `chordEvents`, `anchors`, `sections`, `beats`.
- Edits must never touch the song file: keep them beside it (a new main service, e.g. `charts/<songKey>-<part>.json`, backed up like `careerBackups`) and lay them over the part when `tab:load` (`main.js` ~981) loads it.
- Editing on the Tab view (`tab.js`) or a piano-roll over the waveform; snap to `beats`; Play from here; Undo. "Play it in": record with the rig and turn detected notes (`detect.js`, don't retune it) into notes on the grid.

**2. Parts made from stems.** For songs missing Lead, Rhythm or Bass (`store.js` `missingParts`, the crossed-out buttons in `playmodes.js`).
- The stems exist already (Demucs `htdemucs_6s`: guitar, bass…; `engine/stagehand_stems.py`). Reading pitch off a stem is done for vocals in `vocal-melody.js`, and `piano-arrange.js` writes a part from the song's own parts: follow their approach.
- Needs a polyphonic transcriber for guitar (chords); bass is mostly one note at a time. Choose the method first (a model in the Python engine vs. JS), with a plan for frets and strings (lowest reachable position, hand-position anchors).
- Generated parts are marked as such, open in the chart editor for fixing, and get an entry in Encore's `FEATURES`.

**Open from 4.37.0 (the user hasn't tried any of it yet):** how the bends look, the Coach, Encore, the App tour, Lessons (real scoring with a guitar, and how strictly bends are judged), and the lessons' backing sound.

## Latest releases

### 4.37.0 — Coach page, Encore the shadow maestro, clearer bends and vibrato on the highway (2026-12-01; nothing tried on the user's PC)

**Asked:** a coach; better suggestions of songs like the ones mastered or nearly mastered, and styles to try; a quick way into a song's section or riff. Bends on the highway: unclear how far, and a held bend turned into a "2D squiggle" (vibrato? bend up and down? whammy?).

**Changed:**
- Highway (`highway.js` `buildTrail`/`buildBendGauge`, `highway-classic.js`): the ribbon's height is only the bend now (vibrato used to dip it a whole half step ×2 and lean it sideways: the squiggle). Vibrato is a smooth white wave inside the ribbon (also on HD styles). A ladder on the note: a rung per half step up to a gold bar, amount on top. Held-on parts say "hold ↑full", "↓ let down", "〰 vibrato". The neck gauge has rungs and the amount. Amounts round to the nearest quarter step (charts give 1.97 for full). Rocksmith charts never use the whammy bar; vibrato is the fretting hand.
- Coach (new page under Progress; `coach.js`, `coach-math.js`, `css/coach.css`, `services/coach.js`, `actions.practiseSection`; page wiring in `shell.js`, `sidebar.js`, `identity*.js`, `index.html`, `v3.css`, `main.js`, `preload.js`, icon `target` in `ui.js`): Today (warm up, two fix-its, run your closest song, something new), Fix these spots (sections costing most notes, loop at 60–90% with the speed trainer), Nearly there (best vs the 90% line, section strip in your colours), Play next (Because you mastered…, likeness by artist, style, tuning, tempo, year and how busy the part is), Your styles / Try some…, Jump in (any song → section → loop). Styles are MusicBrainz artist tags, learned in the background (one artist per 1.5 s, max 400 per start) into `artist-tags.json`.

- Encore (`encore.js`, `css/encore.css`, `art/encore/*.webp`: the user's character, made with ChatGPT, cut into tail/body/arm/hair/face/eyes, each turning on its joint): swirls in from shadow (dark vortex → black silhouette with only eye, grin and earring glowing → colour), floats, blinks, points at what he means, one-line bubble with choices, spins back into smoke. Shows: after a scored song (`highway.js` `showCard`, loops the weakest section), once per update on the Coach menu item (`main.js` → `news()`), once a day on the Coach page (`coachHello`). Never while a song plays. Settings › Display › Encore: After every song / Just the big moments / Never (localStorage `stagehand.encore`). Moves (`ACTS` in `encore.js`, each a pose over time + effects): wave, nod, beckon, bow, headbang, conduct (fingertip ember trail), sing (♪ from the mic), fistpump, shrug, laugh (HA), spin. After a song: mastered → bow + conduct, best → fist pump, rough → shrug, else nod. Cameos (`ambient()`, on page change): a line and a move per page, at an edge or corner, sometimes only a shadow with glowing eyes; "After every song" only, not with Less decoration, max once per 6 min, 45% chance. Click him: a random move and quip. Calmer interface = no motion. He lives at the bottom of the left menu (`.enc-home`, made in `sidebar.js`; sticky on windows 760 px+ tall): small, a move every 9–21 s, click → "What now?" (Practise, Surprise me, Just jam, Tell me something). For everything else he swirls out of home and in at the spot, then back home (`show()` travels; `hide()` at home only closes the bubble). `moment()` speaks from home: level ups (`rewards.js`), stems split (`activity.js`), a daily hello (`welcome()`, from `main.js` when there's no news). Page lines come from home 60% of the time, else he wanders to an edge; max once per 3 min. Not on the song screen or while playing. What's new is a tour (`news()`, `FEATURES`): each new thing once, pointed at or said from home, Next / Skip / Show me, 1/4 counter; "What now?" › What's new replays it. Getting started (`guide.js`): Encore lives in its side column while it's open (`.gs-enc-home`; he moves there from the menu and back), each page has his line on top (`says: [text, move]`) and he makes that move. New pages: Coach, Encore, The Lab, Looks; the highway (bends, views), Songs (tidy up), Discover (Roadie, Official DLC, Updates, Watch for downloads), Tones (MX-50) and Keys (PgUp/PgDn) pages filled in. The old "new tour" toast is now his tour stop (guideVersion 4; the toast only when he's off). Then split (the user): **Getting started** is only the basics (Welcome, Your guitar, Get songs, Tune up, The highway, You’re set; `end: true` stops Next there), the other pages are "Read more" groups. **App tour** (`tour.js`, menu entry under Getting started, end of Getting started, What now? › Show me around): Encore opens each part of the real app, glides to it (`E.glide`), points, a ring round it (`.tour-ring`), Next/Back/Read more (`openGuideAt`)/End tour; `force` shows him even when switched off; `setTouring` keeps his other pop-ups away; his bubble never covers what he points at. **Lessons** (`lessons.js`, `test/lessons.test.mjs`): 18 short songs (10 guitar, 8 bass), one technique each, three levels (Slow 70% / Steady 85% / Full speed of the lesson's bpm), played on the real highway through the timing check's machinery (`highway.js` `startTraining(spec)`, `lesson()`, `openBare()`, `lessonResult`; `stage.openLesson`). Own backing (sticks, drums, roots) and a guide that bends, slides and wobbles (`lessonAudio`, additive `voice()`); Watch it = guide loud, not scored; Play it = guide at 30%, scored. 80% passes and opens the next level; stars at 80/90/97; best per level in localStorage `stagehand.lessons`. Coach: Technique section (your kinds across songs, last 60 days, `coachSkills` in `services/coach.js`; lesson cards with stars; a lesson sheet with Encore's line, how-to, levels) and a Technique step in Today for the weakest kind. Checked with `SH_AUDIT=test/e2e/coach-audit.js` (full app in Chromium): all pass; fixed an empty-data crash, Watch it was being scored, the hand band, Encore over open windows.

**Checked:** a Chromium picture strip and clip of Encore's entrance and exit (harness with a stand-in player); `node test/coach.test.mjs` (new, in `npm test`), `node test/performance.test.mjs`. No pictures taken.

**Not done / open:** whether the Coach's picks feel right with a real library; no Chromium picture of the page yet.

**Ask the user:** how does Encore feel (speed of the swirl, how often)? More drawings (open mouth, thumbs-up, facepalm, playing) would let him act more. Do bends now read clearly (amount and vibrato)? Do the Coach's picks and fix-its make sense?

### 4.36.0 — Five new pedals, the MX-50 multi-effects unit, calmer HD styles, no lag picking backgrounds (2026-11-29; nothing tried on the user's PC)

**Asked:** a video of lag and flicker when picking items in the highway's side menu. New pedals from the "Seven Pedal Pack" (talk box, slicer, feedback, rotary, parallel mixer) "that actually function the way they're supposed to", plus a new picture for the loop switcher. HD styles "a hair too much": calm them, fewer bubbles in Deep Ocean, Frozen Lake more like ice. "Stagehand CAN hear the microphone": the talk box uses it. Floor textures and five backdrops supplied. Then the "floorboard" became a DigiTech-style multi-effects unit: factory presets in the style of bands and genres, 50 user presets, set up like a real unit, Jam and Tones only, the user's MX-50 picture; Create a tone asks "build your own or use the MX-50", "highest quality".

**Changed:**
- Background switching (`visuals.js` `ready()`, parallel shader compile; `highway.js` `drawBackdrop` keeps the old background until the new one is ready; `fluidbg.js`, `fluid/fluid.html`, `highway3d.js` `img.decode()`; `hwlooks-pane.js` updates in place). The video's freezes were background switches only (Liquid chrome 140 ms; Fluid showed a stand-in photo, a blank, a 330 ms freeze). `BGSWITCH=1` in shoot.js: 6/14 failing → 14/14 passing.
- Pedals (`native/dsp/sh_lab*.h`, rebuilt exe and wasm; `gear2014.json`, `gearspec.js`, `labshow.js`; details in `docs/lab-pedals.md`): **Mouthpiece** talk box (the mic through `mic.start('mouth')`, `talkbox.js`, `worklets/mouth-tap-worklet.js`; follows the voice within ~10 ms), **Chop Shop** slicer (within 0.2 ms of the beat), **Howlback** feedback (blooms on the right overtone, never runs away), **Carousel** rotary (real horn and drum speeds and ramps), **Junction** parallel mixer (real parallel paths; gear gets Path Main/A/B/C like the loop switcher; `junction.js`, `junctionui.js`). Switchback picture for the loop switcher. Four famous tones: Talking guitar, Talk box solo, Spinning speaker, Leslie blues.
- HD styles (`styles/*.js`, `hdstyle.js`, `art/hwtex/*.webp`, `docs/hd-styles.md`): particle caps halved, bursts ~−35%, ambient ~−30%; Ocean bubbles 180 → 80; the user's floor textures and panoramic backdrops (`floor.textures`, `sky.textures`, `hdPano()`); Frozen Lake on real ice.
- MX-50 (`multifx.js`, `css/multifx.css`, `art/multifx.avif`, `services/multifx.js` storing `multifx.json`): 50 factory places (48 filled; the new tones in a last bank "Voices and spin"), 50 user presets, BANK ▲▼, five switches, EDIT/STORE/TAP/MODE, an LCD, eight effect buttons (talk box → WAH, rotary → MOD), five knobs. Jam and Tones only. Create a tone asks Build your own / Use the MX-50 (opens it big on F1). "Save as a tone" puts the sound in Your tones. PageUp/PageDown change bank, Escape closes. A bank can be browsed while the playing preset stays on, like a real unit.
- Fixed on the way: `rig.js` set a read-only `playing`, so every tone build threw a warning.

**Checked:** npm test; BGSWITCH=1; `test/wacky-pedals.cjs` for the new pedals (OWN_ONLY); `test/e2e/multifx-audit.js` (screenshots at 1366 and 1920, a save as a tone). Not run: ui3-chromium (~20 min), FLICKER for Neon/Synthwave/Inferno after the calming, THEMES=1, the full wacky-pedals run.

**Not done / open:** delays don't follow the song tempo (TAP sets them); Chop Shop and Howlback have no Mix knob; the MX-50 has no tuner screen; F49–F50 empty; parallel shader compile is assumed on Windows (falls back to the old way); the talk box not tried with a real mic.

**Ask the user:** does the talk box speak with your mic? Do Chop Shop and Carousel sound right? Is the MX-50 easy to use and are the presets close to the bands? Are the styles calm enough, Deep Ocean's bubbles, Frozen Lake's ice, Inferno (dark, sparse lava)? Any lag left picking backgrounds?

