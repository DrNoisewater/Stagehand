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

### 4.75.0 — in progress (2027-01-01; on the work branch, not released, not tried on Windows)

**Asked:** the song finder is sometimes too fast or skips obvious songs; Getting started and App tour short and current; cleaner credits with hours and lines of code; hear a song on Discover before getting it, and it must be the right song.

**Song finder, changed** (`finder/results.js`, `services/finder.js`, `discover.js`): the cause was spelling. Wanted keeps MusicBrainz's curly apostrophes and special hyphens (“Don’t”, “blink‐182”), which were typed as they are; the one second search was the title with the same marks, so a strict site had nothing and the song went to Not available. Now `tidy()` types plain ones and `searchPlan()` tries up to four searches (whole, only the words everyone spells alike, title, artist), 1.8 s apart. "No matching CDLC" must hold 2.5 s (6 s while the page says it's loading). Names are compared by whole words (Queen isn't Queens of the Stone Age; Part 2 isn't Part 1); new verdict `close` names the nearest and waits. A list that goes on past the page, or names in other letters, is `unsure`, never Not available. The next song waits 5 s after a miss.

**Checked:** `test/finder.test.js` (15 spellings, look-alikes, slow pages). `test/e2e/finder-electron.js` was updated for it and not run.

**Not done / open:** the rest waits on the user's pick from the mockups (canvas "Stagehand tour mockups"). Songs the old finder skipped are still under Not available: Try all again. More searches per missing song than before (4, was 2): see the CustomsForge note in HISTORY 4.47.

**Discover preview, tried out, not built:** Deezer's open search (no key, 30 s clips in `preview`) with `"artist title"`, then: same artist (`looseArtist`), same title, no live/acoustic/remix/cover word that only one side has, same album preferred, length within 6 s (3 s on another album); anything else is "not sure" and doesn't play. 26 of 26 well-known songs right (both Hurts, both Ones, About a Girl from Bleach and Unplugged), 0 wrong plays from 781 look-alikes. Lengths were typed in by hand (MusicBrainz was busy); rare songs and playing the clip itself not tried. Apple's search refuses after a few quick requests: a spare at most.

**Piano difficulty in plain sight (asked 2027-01-01: “not seeing where to adjust piano difficulty … even for watching”):** it was only in the quick menu. Now a button beside Piano in the top bar (`keys.chip`, as the drums have), playing or watching: level, hands, More for the piano. Called **Difficulty** everywhere (drums' menu, quick menu, Go to: “easier”, “level”). Checked once: shown only on piano, Easy while playing, Expert while watching, nothing off the bar at 1366 wide.

**Drums, a fault found on the way:** going from guitar to drums in the Classic style left the guitar's last strings lying across the drum road (`drawDrums` never hid them). Fixed, seen gone in pictures.

**Chord boxes on a streak (asked 2027-01-01: “can’t tell if that’s actually the G string”):** the boxes round chords and the hand warmed to `railHot` (#ff963c), the G string's own orange (#ff9a3c). They now go white-hot, from a new palette colour `box` (Inferno's and Totality's were near a string's colour even cold). Rails, flames and the streak's light still warm up. `test/hwlooks.test.mjs` keeps every look's box away from every string's colour. Not looked at here.

**Level up (asked: the Rock on button is “a little small”):** big and gold now (`.lvup-go`), as is Nice on a trophy; it was the small button, in a colour from an old look. Not looked at here.

**The tour, decided so far (2027-01-01):** the setlist tour (six stops, big pictures, features lighting up) printed as a newspaper page, with a stamp per stop earned only by going there; the last page is a front page with every feature. **The highway is the main feature:** anything musical (capo, loops, parts, riffs) is shown on the highway; Tab and Waveform are basics, off the tour, a small name on the last page. **Each instrument is shown off** on the second stop: guitar, bass, drums, piano, singing. Wind instruments aren't pushed for now (more are planned): a small name on the last page, not in Getting started. **No Ghost Piano** anywhere in the tour: the user may take it out of the app (not decided; don't remove it unasked).

**Ask the user:** run Get songs on ones it used to skip.

### 4.74.0 — Capo songs, Watch you can't miss, lighter splitting, new Tab and Waveform (2027-01-01; not tried on Windows)

**Asked:** say when a song has a capo, and a layout by it that's easy to read (“normal frets” once you move away); songs “pausing at 50% when splitting”; Back landing in the Tab view; clean up Tab and Waveform with “as many features as we can”; Watch “keeps getting toggled on” with nothing scored, and nobody knows about the real guitar behind its arrow.
**Changed:**
- **Capo** (`capo.js` the rules and pictures, `capocard.js`): a card with the neck on it before the song starts; the start waits up to 12 s (“It's on”, Space, “Hold on”); nothing when it's already on from the last song, “Take the capo off” when the next has none. Up to 3 frets above the capo, frets and chords are counted from it in copper with the shape's name and “sounds A” (`anchor.near`); further up, the guitar's own. “Capo 2” in the bar has the choices (near, always, never; chord boxes; the wait). The same in the headset (`vr.js`), the Tab view and the real guitar. `sng.js`: a note written on the capo's own fret is an open string.
- **Watch** (`watchsign.js`): one button with a picture for each way; a lit sign and frame while it's on; 8 picks in 7 s and it asks to count you in. *Why it kept coming on:* opening the real guitar turned it on and closing never turned it off, and it was saved for every song. It's never saved now and ends with the song.
- **Splitting** (`engine/stagehand_stems.py`, `stems.js`, `stemcard.js`, `highway.js` `rest`/`wake`): 8 pieces at once filled an 11 GB card, which then crawls instead of failing, and the count moved only after each group (27, 52, 76%). Now 4 at once, halved again by itself when a group crawls; the count glides between reports; the highway isn't drawn meanwhile (a soft still), the drum reader and waysbook wait.
- **Back** (`store.js`, `stage.js`): leaving the highway no longer leaves the song page in the trail. “Open song” and H open the highway.
- **Quick menu** (`ghostmenu.js`; asked after: it “sometimes gets pinned and stays visible, especially on the look section”, “we should be able to pin it”): the gear and U pinned it every time; its size was only measured as it opened, so a shorter page (or a fold on Look) kept it up with the mouse well below; leaving the window was never noticed. Now only the pin in its corner keeps it (until unpinned, closed or the song left). The gear waits 6 s for you, U stays while you tune and goes when the song starts, a mouse left on it while you play lets it go after 5 s.
- **Tab and Waveform** (`tab.js`, `stage.js`, `songtools.js`, `markers.js`, `tabtext.js`, `css/songviews.css`): one row of tools, drag to loop, markers (K), copy as text, chord boxes, Focus, quick mixes, lane sizes, snap, More room.
**Checked:** `capo`, `tabtext` (new, in `npm test`), `tab`, `stems-queue`, `engine_check`, `companion-vr`, `companion-frames`, the ghost and songviews page checks; the quick menu's comings and goings with a real pointer (15 steps); pictures of the capo highway, card, sign, menu and real guitar.
**Not done / open:** the splitter itself can't run here (no PyTorch, no graphics card): the group size is reasoned, not measured. The flat highway still shows a capo's frets the old way. Skins Tweed and Gig Poster not looked at in the new views.
**Ask the user:** does a split get past half steadily, and how long it takes now; is a capo song readable; is the sign enough.

### 4.73.1 — Fast songs and chord songs stay smooth (2026-12-30; not tried on Windows)

**Asked:** The Trooper was choppy (“At that speed it just wasn't smooth”), then “it's actually laggy, on a lot of songs with a lot of chords”.
**Found:** every label (chord name, fret number, and the streak's number on *every hit*) was drawn and sent to the graphics card the moment it first showed, onto one 1024 sheet. When full it was wiped and all redone mid-song: 7 times in 14 s on a made-up chord song with a streak, 9 pictures in 10 s took 3 to 5 times as long. Also: Auto only acted under about 38 pictures a second and kept its extra sharpness (1.5x) through a choppy song. *Not the cause:* note detection (hearing 1 ms, matching 1.6 ms at worst, chords too), the bend listener (skips chords), the song clock (even to 0.06 ms in Chromium).
**Changed:**
- **Labels** (`highway.js` `warmLabels`, `count`; `highway3d.js` TextLayer): a song's labels are drawn before it starts; the streak is put together from ten digits; the sheet is 2048 and starts empty when a new song needs room. A new label that shows while playing belongs in `warmLabels`.
- **Held chords** (`buildTrail`): a plain ribbon has a third of the points. `mix` makes no text.
- **Auto** (`evenpace.js`, new; `easeOff`): counts late pictures while a song plays (not those the app itself held up) and gives up one thing at a time until it's even: extra sharpness (remembered 30 days), a finer moving background (`visuals.light`), effects, every second beat on a 120 Hz or faster screen, a softer picture last. If nothing helps, all but the extra sharpness comes back. Graphics you picked yourself stay.
- The frame rate counter says how many pictures are late, whether the app was busy, and what was eased.
**Checked:** the same chord song before and after: 9 slow pictures in 10 s → none, 259 labels drawn while playing → 0; the picture looks the same; `evenpace` (new, in `npm test`), `hwlooks`; the Auto code on a pretend screen (32% late → 1%); a moving background before and after easing.
**Not done / open:** no real graphics card here, so how smooth it is on the user's PC isn't measured. The drum road's `SAME ×n` labels still draw as they come.
**Ask the user:** are The Trooper and the chord songs smooth now; if not, what the counter says (Settings › Highway › Show frame rate) and the screen's Hz.
