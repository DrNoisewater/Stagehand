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
- **Stems are kept as FLAC (the user's choice, Settings › Stems › storage format; `settings.stems.format`):** never change that default or convert their stems another way. Anything that reads stems (e.g. `stempart.js`) goes through `loadTrackData`, which decodes FLAC.
- **Add-ons (the user's rule, 2026-12-01):** every optional download is listed in Settings › Storage with Get and Delete, and anything that needs one asks for it (`extras.js`: an entry in `EXTRAS`, `needExtra(id, why)`), never fails silently. The chord transcriber and Rocksmith export tools go there too.
- **Don't tune note detection** (`detect.js`) unless the user asks.
- **Encore shows off every new feature** (the user, 2026-12-01): with each release that adds something, add an entry to `FEATURES` in `encore.js` (what to point at, his line, a move, optional Show me page) and drop entries older than a release or two.

## How to add an entry

Put the new release at the top of "Latest releases": a heading line, then **Asked**, **Changed** (a few bullets, the
files touched), **Checked**, **Not done / open**, **Ask the user**. Aim for 10–15 lines, not a page. Keep only the two
newest releases here: move the older one to the top of `docs/HISTORY.md` (under its header) in the same commit.

## Next session

The chart editor and parts from stems planned here for after 4.37.0 were built in 4.38.0 (below): edits are kept beside the song (your own parts, `Parts/`), the editor is `charteditor.js`, parts from stems `stempart.js`, polyphony by Basic Pitch with Stagehand's detector for timing. Not done from that plan: editing a song's *own* parts (the editor edits your riffs and parts; a fix to an official part would need its overlay on `tab:load`), and snapping to beats while editing.

**Next:** 4.44.0 released (Piano tab, 33 sounds, Move to fret, Enter VR at the top); waiting on the user's tries: piano loudness next to the song, how the new sounds (fart, cat) sound, the Piano tab on screen. Open: a downloaded real-instrument sound set (e.g. FluidR3) as an add-on, an audio-to-piano model (Pop2Piano), a guitar-tab model.

**Agreed plan (2026-12-05), in this order:** (1) **Sounds:** a 128-instrument recorded set (GeneralUser GS, check licence) as an add-on for every voice in the picker, plus better dedicated sets where they exist (Salamander grand for Grand piano (done in 4.58), real Rhodes/Wurlitzer, maybe VSCO 2 CE orchestra, all CC0/CC-BY: verify, credit makers); electric piano/synths stay electric because they're recorded from the real ones; fun sounds are real recordings since 4.58 (the user asked for realistic). Needs a soundfont reader and player in plain JS (no npm). (2) **MIDI import:** drop a MIDI file, name auto-filled and editable, saved in a **My songs** section of the songs list (apart from PSARCs; MIDI has no recording, so it isn't forced into PSARC), played with those sounds; piano tracks as falling notes, guitar/bass on the highway later. (3) **Piano screen complete rework** (the user: "it is trash, not easy to navigate in any way"): preview page first. One screen: find a song, pick part (Stagehand/Mix/Pop2Piano), level, hands, sound, play: everything one click away, no menus. Starting a song from the songs list must stay. Then carry that layout to the rest of the app for cohesion.

**Pop2Piano:** built as a test switch in the work after 4.50 (below). Idea still open: the singer's exact line (`singerLine`) on top of Pop2Piano's accompaniment.

**Planned next (asked 2026-12-03, nothing built yet):** (1) Record/transcribe and the edit screen: make them look professional, modern and clean; show a preview page first (as with the 4.41 backgrounds). (2) Much smarter fret placement for recorded riffs: plan the whole phrase at once (hand stays in a position, shifts only where a player would), tell open from fretted by how the note rings, know common chord shapes; maybe a guitar-tab model on the vendored onnxruntime (e.g. TabCNN; test on the user's recordings first, check licence). (3) Piano: the user wants any song turned into a piano part that's as accurate as possible and fun to play, like a top-difficulty song in PianoVision (falling notes, both hands busy); print-quality notation is NOT the goal. Falling notes, levels (`KEYS_LEVELS`) and the arranger (`piano-arrange.js`, from tabs/lyrics/vocal line) already exist: make the arrangement richer and truer to the recording. Candidates: Tonal (small MIT music-theory library: chord reading, voicings; the user said yes), an audio-to-piano model such as Pop2Piano (PyTorch, already installed for stems; check licence and quality). MMA (backing band from chords, GPL, runs beside the app) explained to the user, no decision. (4) Quest headset piano: the companion has no piano mode yet (`src/companion/app.js` only says "The PC is playing piano"). The user wants a glow-up like PianoVision: easy to pick your piano and start, falling notes onto the keyboard in the headset. (5) Play your piano through Stagehand: the user's piano is a Williams Allegro IV (USB-MIDI). `midi.js` only listens today ("the piano plays its own sound"). Wanted: Stagehand makes the sound, with a sound picker (piano, trumpet and other instruments, fun ones like fart noises). Ideas: a free General MIDI sound set (e.g. FluidR3, MIT) plus CC0 fun samples; play through the low-delay sound path the guitar rig uses; the user turns the piano's own speakers off.

**Clean-up (2026-12-02, not released yet):** removed the Rocksmith-list screens retired in 3.7.0 (Add to Rocksmith menu, Settings › Rocksmith page, the song-list view), Glimpse's sound line (the user no longer needs it), unused background calls (profile edits, setlist reorder, title bar, finder close), ~25 unused functions, unused imports (start-up load order checked identical), 4 broken old e2e scripts, scratch/trial/mockup files, 3.x release notes. README: no Development section, older What's new folded. Old working notes and the deleted GitHub branches' last commits are at the end of `docs/HISTORY.md`. GitHub: cloud sessions can't delete releases or branches or edit the page settings, so `.github/workflows/tidy.yml` (Actions › Tidy GitHub, run by hand after merging) keeps the newest 3 releases and deletes old tags and work branches (not main, open pull requests, or ones touched in the last 3 days). Kept on purpose: the Rocksmith profile writer (Discover › Imports adds new songs to an in-game list with it), the pre-4.5 levels move and old highway style names (they convert old saves).

**Open from 4.37.0 (the user hasn't tried any of it yet):** Encore, the App tour, and the lessons' backing sound.

## Latest releases

### After 4.61.0 (2026-12-22; not released, not tried)

**Asked:** the user's brief “Piano, VR and performance overhaul”: their own Ghost Piano on the wait card, no stutter or repeated work, saved parts, one instrument choice, audio controls while playing, notes locked to the real piano in VR, lyrics on time, a Quest sideload look. Then: watch the ghost's hands play the song.
**Found:** finished parts were never saved; the old card held play up ~1.2 s; left songs went on being read; the singer's reader (~345 MB) was never put away; mouse handlers piled up per song. In VR the hits moved the piano. The words used a second clock (wrong away from 100%).
**Changed:**
- **Saved parts:** `piano-saved.js`, `services/savedparts.js`; Ready / Creating / Needs attention and Regenerate on the song's page. Raise `PART` when an arranger changes.
- **Ghost Piano:** `vendor/ghostpiano/` (the user's; one number changed so octaves get both fingers), fed by `pianoghost.js`. **Watch the ghost play:** `ghostplayer.js`, from the Watch menu and the finished card.
- **One selector:** `pick.js` (the choice), `playmodes.js` (its buttons): Songs, the song's page and the play screen. Vocals separate.
- **Mixer** on the play screen: `mixer.js`, `outputs.js`. The piano has its own speakers and quick path; only when the guitar's sound engine has the speakers to itself does it go through that (late), and the mixer says so and offers sharing.
- **Quest piano:** set up once by its two end keys, then locked; notes no longer move it. Only Move piano, the room anchor or an announced recentre does. Hits have their own shapes. Back/Home/Resume on every page; one Resume card after the headset comes off. Sideload: `docs/quest-sideload.md` (don't, for now).
- **Words:** one clock everywhere, a Words timing slider, rough timing in a file said out loud. Notes and scoring at speeds other than 100% use the same corrected clock.
**Checked:** in Chromium: `ghost-piano`, `ghost-watch`, `mixer`, `piano-cycle`, `companion`, sing and piano audits; every test in `npm test` but `wacky-pedals`. Not heard, no real headset, piano, Bluetooth or Windows speakers.
**Not done / open:** what the scene costs on the user's graphics card; the ghost isn't in the headset.
**Ask the user:** the playtest list in the report: piano, then Quest 3; 75% speed with guitar (the clock change).

### 4.61.0 — Sheet music, a pianist on the beat, hits you can see, new lyrics, all of it in the headset (2026-12-22; not tried)

**Asked:** the piano wait screen as “audio tech magic”; the pianist drifts, piles notes up, follows the singer’s bum-bum-bum; CustomsForge at once in searches; a robust way to get piano arrangements and a new piano home, with a preview (“nobody knows these by name”); more GPU; clearer hits on the highway, a ghost menu for the volumes; quick lows/highs; better lyrics; keep the rock satire; the same in VR; the VR piano’s trail much flatter, like PianoVision.
**Changed:**
- **Sheet music:** 601 free pieces (`src/main/data/pieces/`, built by `tools/build-pieces.js` from PDMX’s licence-clean MuseScore files, jokes in `tools/pieces-known.js`), your own MIDI/MusicXML (`core/piece.js`, `services/pieces.js`, watched in Downloads), played as `piece:<id>` songs (`piano-piece.js`). Home: `pianolibrary.js`; Listen: `piecelisten.js`. How hard: a formula fitted to 75 published grades (0.92).
- **Pianist:** the band’s beat leads, not the singer (`piano-timing.js`, `piano-voice.js`); two notes never fight for a key. The piano sounds with what’s heard, not what’s sent (`goingOut()` in `audio-engine.js`).
- **Highway:** `hitfx.js` (whole ring on time, top half early, bottom half late, grey miss, streak light), shown ~0.1 s after the note instead of 0.3; `ghostmenu.js` at the right edge; `lyricstage.js` for the words, piano too. Dials: `pianotone.js`.
- **Headset:** the same words (`lyricpane.js`), hits, streak light, sheet music list and dials. The piano’s trail is a 20° slope (`LEANS` in `pianovr.js`; it was 58°), with Upright, Steep and Lowest to pick.
- **GPU:** stems in batches sized to the card; the singer reader on the graphics card (onnxruntime’s WebGPU file, 21 MB).
**Checked:** `piano-pianist`, `piano-solo`, `companion-*`, `singer_stems` tests; the piano home, Listen, a piece on the piano highway, hits, lyrics and the headset looked at in Chromium. Not heard, no real guitar or headset, not run on Windows.
**Not done / open:** ghost menu not tried on the piano; words only in 14 pieces; the no-3D highway has the old hits; the Find online links (Mutopia, MuseScore, BitMidi) not opened from here.
**Ask the user:** does the pianist keep time now; are hits clear but not distracting; is the trail’s slope right; how much of the graphics card is used.

### 4.60.0 — The Coach rebuilt, vibrato you can follow, the piano wait card (2026-12-21; not tried)

**Asked:** improve the highway a little (are bends true to the song, hold then wobble, tremolo, rakes; a much better way to show vibrato live); level the Coach up “by an order of magnitude”, more lessons, do the current ones even work? Then: the Pianist’s wait card says the wrong thing, show it working, and a crash (“reading 'k'”).
**Found:** charts hold an exact bend curve and the highway already drew it. Vibrato’s strength (40/80/120) was read and thrown away. Rakes aren’t named in charts. Lessons only checked that a note was picked: Bends passed without bending.
**Changed:**
- **The Coach’s ear** (`technique.js`): `TechniqueEar` measures bends, vibrato (speed, width, evenness), sustain, tremolo, hammer-ons, palm mutes; timing comes from the judge. Never changes a song’s score; it’s half a lesson’s mark (`lessonMark`). Remembered per instrument (`stagehand.ear`).
- **Highway:** vibrato is beads on the ribbon, one per push, true speed and width (`vibPulse`, `vib` 1–3 from `sng.js`/`xmlarr.js`), gold while yours is going; the neck gauge shows vibrato too, your mark is quick and green/white/red. Tremolo corners are pick strokes on the beat. Rakes and sweeps are joined (`markRakes`). One word after a bend or vibrato (`FLASH`). Score card: weakest skill, with a drill.
- **Lessons:** 18 → 55 on a path of 11 units (`lessonbook.js`), a pitch panel and “what it heard” pictures (`lessonscope.js`), two-bar lessons lost their empty bars. `lessonmaker.js`: fresh drills without end (steps 1–8, follow how you do) and licks cut from the user’s own songs.
- **Coach page** (`coach.js`): Today (next thing, big, with why; week; what it heard), Path, Skills (dials), Songs (the old blocks).
- **Piano:** crash fixed (`chordAt` past the last chord, `piano-voice.js`); card reads “Creating your piano part” with a live picture (`pianosketch.js`).
**Checked:** `lessons`, `coach`, `performance`, `piano-pianist` tests. The ear was tried on every technique lesson with the guide as the player: right scores 0.9–1, the same notes without the technique about 0. Nothing seen on screen, no real guitar.
**Not done / open:** the ear’s limits (in `measure`) are set on made-up sound; a real guitar may need them looser. Idea: read the true bend and vibrato off the split guitar stem. `highway-classic.js` and Tab still draw vibrato the old way. `coach-audit.js` is updated for the tabs, not run.
**Ask the user:** do the beads help; is the ear fair on real bends and vibrato; does the Coach page feel clear?
