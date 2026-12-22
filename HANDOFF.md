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

### 4.62.1 — No stutter back at the songs, a ghost that keeps time, a piano you can line up in VR (2026-12-22; not tried)

**Asked:** the song is choppy and the app lags on going back to the song list from the piano; the ghost's hands stand still, then rush (“almost makes me want to scrap it”); a yellow note on the far left key in almost every song. Then: menus in VR should be grabbed, moved and let go. And: VR is hard to use: not lined up with the piano, no quick way to line it up yourself, buttons too far to reach.
**Found (VR):** found by playing, it locked for good after 3–8 notes: right under the hands, up to 4 cm out at the ends (simulated). By hand there were only 2 mm buttons. Cards stood 24 cm behind the keys, the Pause/Menu buttons 0.85 m to the left.
**Found:** leaving mid-write starts the song, and the singer reader went on at full or half pace beside it (told to go easy only if it had already started), then ~0.2 s of writing froze the page. The hands followed the reader, up to 60× speed. The yellow bar was the sustain pedal's lane, drawn over the lowest key.
**Changed:**
- **The list restyled itself for every picture** (the user: it stutters with the part finished too): 73 rules like `body:has(.highway:not([hidden]))` + the bottom bar redrawing its speaker icon each frame = ~98% of the page's time while a song played there (5% now), and with the song in the headset (its sound passes through the page) 40% of the pieces left too late (0 now). `showing.js` marks `<body>` instead (`hw-showing`, `hw-whole`, `jam-showing`); `css-names.test.js` refuses such rules.
- **Songs first:** `pace()` in `keys.js`, `readerPace()` in `singlane.js`, `pace` in `vocal-pitch-worker.js`: away from the piano with a song playing, the part waits (Activity says so); it goes on when the song stops or you come back.
- **Ghost:** `pianoghost.js`: plays a draft written from the chart alone (`draftFor` in `keys.js`, ~0.2 s) at the song's own speed from the first second, during the split too; the singer's notes join it further on than you can see. Same hands as Watch.
- **Pedal lane:** a thin white line named “Pedal”, only once a pedal has been pressed since opening. “Ped.” stays on the sheet.
- **VR, lining up:** `pianoroom.js`: three handles (`handles`, `grab`, `drag`) pinched or taken with the trigger; “Line it up by hand” on the set-up and check cards, before anything is found too. Six notes landing on their keys lock it (`_prove`). Found by playing, it now locks only once the notes pin down both ends (`pinned`), and hangs on its spot in the room from the start. Locked still means nothing you play moves it: it asks, and one press puts it back (`putBack`). Set-up comes up by itself when last time's spot isn't found.
- **VR, reach:** `menu.js` `panelAt`, `REACH` 0.4 m: panels stand over the front of the keys, the keys in sight under them; smaller (50 cm); Pause/Menu float by your left hand's reach.
- **VR, moving the menus:** `lift`, `carrying`, `putDown` in `vr.js`: pinch a panel's bar or edge (or the panel beside its buttons from afar; or a controller's grip button), move, let go. Cards and Pause/Menu too. Kept in `prefs.put` (`place.js`), from the piano or the room; used again only when it's ahead of you; Recenter view clears it.
**Checked:** a pretend Quest with real hand and controller input (`test/e2e/companion-grab.js`: set-up, handles, moving, reach) and the ghost, piano-trip and companion screens in Chromium. `companion-room`, `companion-vr` and `companion-pianofind` tests (simulated hands and room; no real headset). `test/play.test.mjs` (the hands' pace, the singer's notes going in). `piano-cycle-audit.js` now measures the list with the song playing (it used to pause it first, so it missed this).
**Not done / open:** through this computer's own speakers the sound doesn't pass through the page, so a stutter you hear there may have another cause: ask where the song was playing. The piano recordings also stay in memory after the piano (286 MB).
**Ask the user:** in the headset: do the handles grab easily, can every button be reached without stretching, is it still on the keys the next day; is the song smooth back at the list; does the ghost look right now, or scrap it (the plain progress card is still there under it).

### 4.62.0 — Saved piano parts, the Ghost Piano, one instrument button, a mixer, notes locked to the real piano (2026-12-22; not tried)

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
