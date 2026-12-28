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

### 4.69.0 — The headset hands over by itself, and gear that behaves like gear (2026-12-28; not tried on Windows, a real headset or a real guitar)

**Asked:** the song went silent: it was playing into a headset that was off (“needs to be an automatic switch”); everything that touches the headset easy and joined up, smart switching of instruments; the strings toned down “just a little bit”; a riff on the highway without sound; Back from a riff to Jam, not Songs; tuning screens clipped, laggy and not alike; a thorough check of the sound engine; does the sound change while you turn a knob (“everything should work like real equipment”); do songs' own tones still sound like the song file.
**Changed:**
- **The music follows you** (`services/companion.js` `_hears`/`_who`/`_watch`, `headsound.js`, `audio-engine.js` `_route`): the song goes to a headset only while it is on a head and answering (a word in the last 3 s); else the PC plays it, within about a second, and it goes back when you do. One card for all of it (`headsetcard.js`, `css/headset.css`): from the Quest chip at the top, the highway's VR button and Settings. Pressing play or a part in the headset gets the PC out of Jam and onto the highway. The link failed on every tick when a song was on and its highway had never been opened: fixed.
- **It follows your hands** (`smartpick.js`): a song stopped on the highway goes to the piano, drums or guitar you start playing; one press undoes it and switches it off (Settings › Instruments).
- **Riffs:** Play has your recording in it (it left you out: over nothing, that was silence); Play along is only the drums. **Back** goes where the song was opened (`leaveSong` in `store.js`), full-screen Jam included, and lights the riff up.
- **Tuners** (`tuner.js` `createMeter`): one tuner everywhere, the tuning check card too; no clipping, 30 looks a second, in tune is 2 cents.
- **Demo riffs are live** (`livedemo.js`, `workers/demo-worker.js`, `worklets/demo-worklet.js`): the riff loops through the gear as it is set right now. It was a finished clip: knobs did nothing until you pressed play again.
- **Strings:** `ST_CALM` in `strings3d.js` (0 = as loud as 4.68.1, now 0.45).
- **Sound engine** (`native/`, exe and wasm rebuilt; measured against 4.58): no general loss of quality, delay unchanged (about 11 ms on Fastest, 35 or more when shared). Fixed: building a tone (20–140 ms) held up the line that feeds the song, so a tone change could leave a hole in it; commands have their own thread now (`job_thread` in `host.c`), and a tone is built once, not twice. MB Comp's highs were 2–7 dB down since 4.59: back. Glitchcraft's Shatter could pop. After a song in the headset, later songs went the slower way round for good (`rig.js`).
- **Knobs turn like real ones** (`sh_engine_turn`, `_turn` in `rig.js`): only what the knob changes is changed in the tone that's playing: echoes and reverb ring on, an amp turned up is louder. Other gear, or a tone picked anew, is built and levelled as before.
- **Recordings sound like you did** (`render.js`): the real cabinet, room, gate, loop side and the Drop are in riffs, takes and the editor.
- “Let them share” (`mixer.js`) says it's slower and offers the way back; songs aren't read in the background while you play (`inUse` in `rigaudio.js`).
**Checked:** 9 preset tones the same to the bit as in 4.58, 231 gear and tone files old against new (only MB Comp differs), 60 tone changes during a song: 11 holes before, none now (Linux build with a pretend sound card). `turn`, `livedemo` and `smartpick` (new), `rig`, `cabinets`, `captures`, `native-monitor`, `companion*`, `css-names`, `sound-route`, `strings`, `tuning`, `drop`, `riffs`, `parts`; in Chromium with a pretend headset (off the head, switched off without a word: the PC took the song both times), the Gear page's knobs, a riff from the full-screen Jam and back.
**Not done / open:** the new `stagehand-audio.exe` has never run on Windows. A real amp with no known gain setting (every one-file pack) ignores the amp's Gain knob: `gainRef` in `captures.js` could fall back to the amp's own default, but tones on it would change (up to about ±6 dB of drive): ask first. Saving a tone louder by its knobs doesn't keep it louder (all tones are levelled when picked). Your own cabinet file isn't in recordings (a stand-in is). Riffs recorded with the Drop on before this stay at the wrong pitch. Offered: brighter reading of cabinet files (up to 2.4 dB above 9 kHz), better 44.1 → 48 kHz (−1.7 dB at 15 kHz). The full graphical upgrade the user wants is its own session.
**Ask the user:** does the song follow the headset; do knobs feel real (Echo time, amp Gain, reverb over a ringing chord); does Settings › Buffer say about 11 ms; are the strings calm enough.

### 4.68.1 — Riffs that keep themselves, held notes in one piece, metal strings (2026-12-28; not tried on Windows)

**Asked:** a riff opened on drums, “it's known that I'm doing guitar”; save riffs by themselves and show where they're kept (“I already lost 2 riff recordings”); the editor never came up, “just the window with the highway in the top right corner”; the Sweet Child solo came out right but every held note as several; the new strings “still just looked thicker and one solid color”.
**Changed:**
- **Riffs save themselves** (`riffs.js`, `services/parts.js`, `riffname.js`): written to disk every 3 s while recording, named (Riff 7), finished at the next start if Stagehand closed first. The card says “Saved as Riff 7 in My riffs”; My riffs is on the Jam page too, with Show the file.
- **Always on your instrument** (`isRiff` in `pick.js`, `highway.js`): a riff never opens on drums or piano; the overall pick isn't touched.
- **The editor over Jam** (`editor.css`): `#app` is hidden while Jam or the highway is up and the editor lives in it, so only its highway box showed. The checks had only opened it from Songs.
- **Held notes** (`sustain.js`, `rang` in `guitarear.js`, `frameAt`/`timeAt` in `basicpitch.js`): times drifted, so about 20 s into a take every length collapsed to 0.05 s; bends and vibrato counted as new notes; tiny silences (the engine writes zeros when the cable runs dry, `drs_pull`) cut notes up. Silences are now taken out before listening, and a note that goes on without a new attack is one note. The takes record `holes` and `joined` in their analysis. `TRANSCRIBE_VERSION` 4: old takes are offered another listen in the editor.
- **Strings** (`STEEL_GLSL` in `strings3d.js`, shared by all styles through `hdSteel`): highlight, dark underside, winding you can see; its turns get coarser in a small or low-quality picture. Before, they faded to one flat colour there.
**Checked:** real electric guitar (Guitar-TECHS, 12 pieces, 1948 marked notes): right 1349 → 1345, extra ones fewer; 14 held notes with bends and vibrato → 14 (was 15–16); with 26 made-up silences 13 → 13 (was 20). `sustain` (new), `guitarear`, `transcribe`, `parts`, `strings`; pictures of the strings in all 7 styles, and at low, medium and high; `riff-audit.js`, now with drums picked first and the editor opened over Jam.
**Not done / open:** whether the user's cable really drops out is a guess (look at `holes` in a take). A crash can lose the last 3 s. A riff finished at the next start uses the tone that's on then for Learn it.
**Ask the user:** did the two lost riffs turn up in My riffs; does the solo hold together after Listen again; do the strings look like metal in their style.
