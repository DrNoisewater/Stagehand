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

### 4.68.0 — Riffs heard and placed right, a new editor, a faster headset (2026-12-27; not tried on Windows or a real headset)

**Asked:** real guitar in the gear page's examples, and more of them; Encore quiet about split songs; Record a riff much closer to what was played, its editor modern, its button easier to find; “I played five sevens down the neck … had me going back towards the twos, ones and zeros”; “Stagehand has already seen so many songs, so it should know how a song is played”. The Quest: no more website, an easy way to change the background, the app's version seen from the PC, drums fast, the PC's lyric look, pinch and hold to face forward, a full pass. The piano's menu in the main quick menu.
**Changed:**
- **Hearing a riff** (`listening.js`, `guitarear.js`, `workers/transcribe-worker.js`): a trained ear for guitar beside the two older listeners, several at once. Notes right, against marked recordings: electric 0.43 → 0.83, acoustic 0.65 → 0.80.
- **Where it goes on the neck**, two new clues weighed over the whole phrase (`tabfit.js`, the weights in `T`): `stiffness.js`, how sharp a note's overtones run says which string it was (it works your strings out from the take, tries three kinds of set, starts from your last take); `ways.js`, how players go on from one note to the next, counted from GuitarSet (`tools/build-ways.js` → `ways-default.js`) and then from the user's own songs (`services/waysbook.js`, `core/ways.js`: a part at a time in the background, never while a song plays). Right string: hard electric clips 0.49 → 0.77; single notes by players it never learned from 0.72 → 0.93. A 5–7 run over all six strings of real notes: 9 of 12 wrong → 0. A new guitar take no longer starts from the last Neck chosen in the editor.
- **Editor, rebuilt** (`charteditor.js`, `editview.js`, `editsound.js`, `editmodel.js`, `editgrid.js`, `css/editor.css`): timeline with the take's own wave, snap, undo, fewer/more notes, how it's played, your take against the chart. The highway in a wide box of its own at the top right, in the style picked, seen from higher up than when playing (the user's idea; `PREVIEW_UP` in `highway.js`), drawn at 860 wide and shrunk so it's sharp; press it (or W) to watch it big.
- **The strings** (`strings3d.js`, `buildNeck` in `highway.js`; the user's pick of five mock-ups): each its own thickness, the low ones wound; asleep until needed, then lit in their colour where the next note lands (`LEAD` 1.5 s); strings and frets fade out about three frets past where you play. Classic's are drawn by their own shader, the other styles keep their material and get the same life from `hdstyle.js` (`uWake`, `uPlay`). Level in the edit screen, the old slight tilt when you play.
- **Gear page** (`gearbench.js`, `realstring.js`): 16 real riffs with a picker beside Hear it. **Quick menu:** a Piano page. **Jam:** Record a riff stands out.
- **Headset** (`src/companion/`, new: `batch`, `glyphs`, `songflow`, `pace`, `facehold`, `touch`, `glow`, `saber`, `wordlook`, `lyricfonts`): a third fewer things to draw and a seventh of the data at the drums, words drawn once a line instead of 40 times a second, 90 pictures a second and an even 72 if it can't; the PC's lyric look, live; pinch and hold, or a thumbstick held in, turns the stage to you; fingertips and a short blade press buttons. Settings › Quest headset shows the app's version; the headset's menu has a Scene page.
**Tried, no use:** TabCNN for the strings (once `stiffness.js` was there it made things worse and cost 2–6 s a take); the pretend stiffness of one “everyday set” for everybody (a wound third string sent runs diagonally down the neck).
**Checked:** `strings` (new), `fretboard` (new), `guitarear`, `editmodel`, `companion-feel` (new) and the other `companion-*`, `lyrics`, `css-names`; the riff screens and the editor in Chromium with real recorded guitar; the headset's code in a pretend Quest 3. Not checked: counting a real library (only a test song here), a real headset, Windows.
**Not done:** the headset draws its own strings, still the old ones (offered). The drums' own chip in the quick menu could go the same way as the piano's (offered). Headset notes are drawn for “now”, 15–30 ms before they're seen: left, the user may have set Note timing around it.
**Ask the user:** the 5–7 run again; do the gear riffs sound right; drums with words on in the headset; does the pinch ever go off by itself; do the strings wake at the right moment, or too early.

### 4.67.1 — Clean-up, a quicker start, small updates (2026-12-27; not tried on Windows)

**Asked:** comb through everything, clear out what isn't used, a smaller download, as fast as possible, nothing broken.
**Changed:**
- **Start** (`serve` in `main.js`): the app's own code and styles are read straight off the disk, not through the file loader: about 250 files, 850 → 560 ms to a ready window (Electron 44 on Linux, middle of 5). An update is always picked up (tested with a changed file of the same length).
- **Setup** (`make-payload.py`): `.gz`, `.npz` and `.bin` files are kept apart like the pictures, fetched once and kept: the packed part goes from 16.2 to about 4 MB. A first install fetches about as much as before.
- **Listening engines** (`ortwasm.js` new): squeezed on disk (33 → 8 MB), opened in the worker (about 0.1 s, once).
- **Gone:** about 40 unused functions and variables, 64 style rules and 12 style values nothing used, `gear-live.json`, 5 old screen checks that waited for a button gone since 4.57.2 (and their pretend splitter).
- `detect`, `chords` and `jam311` tests are now in `npm test` (they use no chance: three runs of `detect` came out letter for letter the same).
- **Old faults found on the way:** pages without a sticker asked for a file called “null” (`morph` in `ui.js`); without 3D, leaving the Ocarina page threw before the microphone was let go.
**Checked:** every page, the 8 Settings pages, Jam, a song on the highway, the flat highway, the gear room and 20 later-loaded parts in Chromium: no errors. The real app started in Electron on Linux, old and new side by side: no new errors. All 8,139 style rules compared before and after: only dead ones went. Both listening engines opened in Electron; `chord-transcribe`, `detect`, `chords`, `jam311`, `companion-frames`, `companion-drums`, `companion-room`, `lyrics`, `tab` and others pass. Not checked: the real Setup on Windows (GitHub does that on the pull request), the singer's engine on a real graphics card.
**Not done:** splitting up `highway.js` and `vr.js` (each mostly one huge function): bit by bit, when next working on them. It makes nothing faster.
**Ask the user:** does Stagehand open quicker; does the update download look small (the first one also fetches the squeezed engines, 8 MB).
