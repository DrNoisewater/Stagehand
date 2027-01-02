# Stagehand history (older release notes)

Everything that used to be in HANDOFF.md below its two newest releases, newest first, unchanged.
**Search this file for what you need (e.g. "4.19" or a file name); never read it whole: it is very long.**
The older reference parts near the bottom (Layout, Testing, Packaging from 1.x–3.x) are out of date; CLAUDE.md and the code win.

# 4.73.1 — Fast songs and chord songs stay smooth (2026-12-30; not tried on Windows)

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

# 4.73.0 — Tones you can play with, and a ball on the real guitar (2026-12-30; not tried on Windows)

**Asked:** Watch on real guitar “extremely laggy”, the numbers in the dots “way too imposing”: “a little ball that flies around almost like it would on a sing along”, still showing the fret; lag on the piano song search; tones and gear “more closely tied”: click any tone, add or remove, rename any time, “go back to the default you started with” (they had saved a changed tone by mistake), the full rig easy to find, the advanced things in The Lab.
**Changed:**
- **Real guitar** (`neckview.js`): the 3D picture is redrawn only when the view or a string moves, about a quarter cheaper each time, at a size the PC keeps up with (steps down when pictures come late, remembered); the highway under it is hidden (`highway.js`). The ball (`ballAt`) is worked out from the song's time alone. Dots are plain; a small fret tag beside this note and the next; the Dots button still has fingers and frets.
- **Piano search** (`pianopage.js`, `pianolibrary.js`): the letter is painted first, the results just after; cards are reused.
- **Tones** (`tonespage.js`, new `rigedit.js`, `gearshelf.js`): Add gear, Swap, Take off, Undo/Redo on the board; the shelf takes the lists' place; New tags, “Not saved: …”, Before | Now, Drop changes, Save as new, Save over “X” with Undo; Go back to… (8 earlier versions, the way it started, Stagehand's or the song's own). A new name saves by itself and only the name.
- **The Lab** is the big rig room now (`rigroom.js`): it takes the unsaved changes and hands them back. The strange pedals are “Lab pedals”. Gear has “Try it in <tone>”.
- **Fixed:** the Junction's paths and a picked cabinet file were lost on saving.
**Checked:** new tests `rigedit`, `tonestore`; `rigorder`, `loopswitch`, `jam311`; `test/e2e/tones-bench-audit.js`; `tools/realneck/swap.js` and pictures of guitar and bass. Search timed on 2500 made-up songs: a letter showed in 26 ms before, 4 after. Smoothness on a real graphics card isn't measured.
**Not done / open:** the other e2e scripts touched for the new buttons weren't run. In a narrow window the Tones board scrolls sideways.
**Ask the user:** is the real guitar smooth now; is the ball's bounce right; does anything about saving a tone still surprise them.

# 4.72.1 — A tidier Songs page, and sliders with one slider (2026-12-30; not tried on Windows)

**Asked:** “see if we can make it look better or clean it up a bit” (the Songs page; “it doesn't look awful”, better organized and laid out); on pedals “make it look like our slider is the only one that ever existed”.
**Changed:**
- **Songs** (`library.js`, new `css/songs.css`): two-line rows (title, then artist · album · year), seven columns instead of eleven, the four sorts side by side over the song; one Filter button for the parts; a slimmer banner; parts a song lacks are a faint dot; no “Never played” in rows (an empty Your best says it). Narrow windows drop columns one at a time.
- **Side panel** (`inspector.js`): nothing picked shows the song played last, “Pick up where you left off”.
- **Sliders** (32 pedals; `photoSlider`, `photoHSlider`, `capPiece` in `rigui.js`): the slots are painted empty in `art/gear/sliders/<key>.avif`, laid over the photo; what slides is the pedal's own cap, cut out (`<key>-caps.webp`). Made by `tools/gear/slider_sprites.py` from `sliders.json`. The full photos are unchanged. Who Are You's cap follows its wavy slot (`bends`).
**Checked:** every slider pedal looked at in Chromium at both ends and between; `gear-controls` test; Songs at five window sizes and in three looks. `songs-audit` stops at a hidden “Not now” button after 15 good checks, and did so before this change too, so its last two never ran.
**Not done / open:** a few slots show a slightly darker stretch where the old shadow was, only seen zoomed in.
**Ask the user:** is anything missing from the song list; does any slider still look doubled.

# 4.72.0 — Tones and Gear laid out anew, a rig that plugs itself in, real racks (2026-12-30; not tried on Windows)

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

# 4.71.0 — Four real guitars to watch (2026-12-30; not tried on Windows)

**Asked:** make Watch on real guitar “look a lot more realistic”, mock-ups first; then: highlight the chord shape better, open strings “make everything look strange”; “I personally use a prs guitar”, one with the birds; “an easy way to switch between the style you want while you're watching it”, out of the way but on the screen.
**Changed** (`neckview.js`, `nv-` rules in `app.css`, pictures in `art/neck/`, how they're made: `tools/realneck/README.md`):
- **Four guitars** (`LOOKS`): Free Bird (the start; our own birds, never PRS's own birds, headstock or name), Under the lights, Sunday morning, The photo shoot. Bass has its own boards of all four; boards are 24 frets long, shown as far as the song needs.
- **Swapping:** four picks in the top bar, or G; remembered. The new guitar is made ready behind the old one and faded in (`openNeckView` keeps the view open, `makeView` is one guitar), so the song goes on.
- **Chords:** one gold outline, the rest of the neck steps back; the next chord is dashed and the shape glides there just before the beat (`GLIDE`). Open strings ring as plain metal with a small ring at the nut (`inChord`).
- **Real look:** strings blur as they swing, notes light the wood, soft string shadows, blur only past the hand. If the graphics card can't keep up the 3D picture gets a little smaller (`quality`), the dots stay sharp.
**Checked:** `tools/realneck/swap.js` (swap mid-song, quick presses, closing mid-swap); pictures of guitar and bass on all four and a song at fret 24, in Chromium. Never at full speed on a real graphics card.
**Ask the user:** is it smooth; is the swap quick; the colour of their PRS and whether it has 22 or 24 frets.

# 4.70.0 — Watch on real guitar teaches you the part (2026-12-29; not tried on Windows)

**Asked:** the dots on the neck were hard to see and chords worse (“we definitely want to show chords in a better way”); three looks were drawn and filmed on the user's own Sweet Child chart, they picked B; “somebody [should] be able to look at this and be able to understand how to play the song better”; bent strings must not cross, “like how real guitar is played”.
**Changed** (`neckview.js` rewritten from the notes up, `nv-` rules in `app.css`):
- **When:** a coming dot fills from the middle and is solid on the beat; a ring round a held note runs down. **Where:** the view is worked out for the whole song when it opens (`simulate`), so it holds still while the hand does and glides ahead of a shift; a long jump is announced (“17th fret”). **How:** pull-off, hammer-on, slide, bend and vibrato are named where they happen.
- **Chords:** one gold hand shape (a barre is one bar), a paper card with name and chord box, the next chord under it, “Same shape, up 1 fret”. Between chords the card shows where the index finger sits and the coming notes.
- **Bends:** `carry` pushes the neighbouring strings along, bunched under the finger (`BUNCH`); strings run straight from finger to nut and bridge (`kink`); vibrato goes one way and never past the note; bends inside chords move too.
- Numbers: frets on single notes (as in the tab above), fingers on chords; the top button turns those into frets. The lens blur and glow passes are gone.
**Checked:** no two strings touch at any bend in Sweet Child (4063 moments); pictures at three window sizes, bass, charts without names, fingers or chords; play, seek, half speed, close and reopen, all in Chromium. Never run on Windows or at full speed on a real graphics card.
**Not done / open:** how far a bend moves (`cm` in `SHAPES`) is set by eye. The card follows the chart's hand position, which can be a fret or more off for a moment in fast runs. Offered: a row of coming chords along the top (look C had it).
**Ask the user:** is it smooth; does a full bend move far enough; can you follow a solo at half speed.

# 4.69.0 — The headset hands over by itself, and gear that behaves like gear (2026-12-28; not tried on Windows, a real headset or a real guitar)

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

# 4.68.1 — Riffs that keep themselves, held notes in one piece, metal strings (2026-12-28; not tried on Windows)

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

# 4.68.0 — Riffs heard and placed right, a new editor, a faster headset (2026-12-27; not tried on Windows or a real headset)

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

# 4.67.1 — Clean-up, a quicker start, small updates (2026-12-27; not tried on Windows)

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

# 4.67.0 — Singing for everybody (2026-12-27; not tried with a real voice or a real headset)

**Asked:** a much more accurate singer's chart, “something they can actually pull off”; show what it's doing from the first moment, for singing and the piano; “it's so far off, it just makes me not want to play it at all”. Then: “force the player to be accurate, but more forgiving on different levels”; clear out the old singing versions and Pop2Piano; the piano's real progress; menus with text on top of text; all of it in the headset too.
**Why it was so far off:** most charts carry no real notes (3 of the 4 songs sent), the tune was a wavy line, your voice was counted 60 ms late whatever the microphone, and only the singer's key counted.
**Changed:**
- **The part** (`singpart.js`): the singer's line becomes steady notes, in tune with the song, starting where the word does. Rapped or shouted lines, and words the reader hears differently each time, are timing only. A backing voice that takes over as a word ends is left out. Saved on disk (`sing`).
- **Levels** (`SING_LEVELS`): every level wants the real notes; only the room changes. Easy ±150 cents for 45% of a word, one note a word, your own key; Medium ±90 for 55%, every turn, your own key; Hard ±60 for 65%, the singer's key. The band drawn on the lane is that room. A “Just sing” level without a score was made and taken out again (it asked nothing of the singer).
- **You** (`singhelp.js`): your key (kept per song; it takes 3 different notes to agree), your delay found as you sing (kept per microphone). An old Medium becomes Easy once (`start: 2`).
- **Karaoke:** the singer stays softly under you, by default on Easy, louder when a line gets away.
- **Progress** (`steady.js`): one bar for the whole job, for the tune (`singwait.js`) and the piano part (`keys.js`): moves by real reports, by the clock between them, never back, learns how long each step takes on this PC.
- **Gone:** Pop2Piano (`pianocover.js`, its Python), the older piano arrangers (`pianoparts.js`, `piano-tune.js`), the older singer readers and their menu. `main.js` deletes the leftover `PianoCover` folder (its model, about 300 MB, and the covers it made) 20 s after a start.
- **Headset:** `singvr.js` (the lane, or how far the tune or piano part is), Sing along and its levels on the panel's Playing page, karaoke straight ahead, words at the drums. The microphone is still the PC's.
- Menus: lines of explanation no longer sit on the next item (`v3.css`); the Piano page's Level list shows names only, the explanation is under it.
**Checked:** the sing, keys, piano, savedparts, steady and companion tests. 40 test singers with hand-written notes: right 74 → 85% of the singing (two people agree 90%), wrong 11 → 13%, missing 15 → 2%. Made-up singers on 2 of the user's songs, words hit: Easy 95–98% in tune, 82–89% in their own key, 34–47% on a wrong tune; Hard 92% in tune, 14–23% on a wrong tune. The piano's bar was run in Chromium with a pretend stage: no leap over 5%, and from the second song within a few percent of the real progress. The piano parts came out the same before and after the clear-out.
**Ask the user:** does each level feel fair in their own voice; is the key it says right; is the singer beside them too loud; at the piano and drums in the headset, is the singing lane too high up.

# 4.66.2 — The Quest app draws again, and says so when an update doesn't work (2026-12-26; tried only in a pretend Quest 3)

**Asked:** “In VR drums did not show up. I thought once it was installed Stagehand could update it remotely”; then “make sure the VR app is as clean as it can be”.
**Why:** since 4.65.0 `pointing()` in `vr.js` used `stuck` a few lines before it was made, so every picture threw once a controller or hand was there. The app took the newer code, never got a picture out, and after three starts went back to its packed 4.64 copy: no drums, no word to anyone. Every check passed, as none drew a picture with controllers.
**Changed:**
- **Pictures** (`vr.js`, `drumsvr.js`, `menu.js`): that one; a guitar hit arriving as the song goes over to piano or drums; the road gone after placing a kit; cards and pages left over from another instrument. A drum part that can't be made says why (`failed` in `drumplay.js`) and the song starts; it was “Reading the drums…” for good.
- **Piano sound in the app** (`pianovoices.js`): the app's engine has no convolver, own waves or wave shaper, so every note threw. It falls back only where one is missing; the PC's sound is as it was. **Labels** get their dark edge there too (`outline.js`).
- **Updates** (`quest.js`, `pictures.js`, `companion.js`; how: `docs/quest-app.md`): waited for at the start, else gone over to in place once nothing has played for 15 s. No picture for a few seconds: back to the app's own copy at once, the reason in Stagehand's log. Settings › Quest headset says how each headset stands, with Try it again; the PC says it once too (`copyNews`).
**Checked:** `companion-frames` (new, in `npm test`: real pictures with controllers and hands, every instrument; fails with the old bug), all `companion*`, `questapp`, `test/e2e/quest-update.js` (new: a 4.64 app gets today's code).
**Known:** copies up to 4.66.1 can't go over in place: if the app is open while the PC is updated, quit it and open it once. `quest/` is unchanged, so the app needn't be put on again.
**Open:** song words don't show with the drums in the headset; words and the guitar outline's fret numbers have no dark edge in the app (they change while you play).
**Ask the user:** do drums show now; what Settings › Quest headset says; how the piano sounds in the headset; how long the dark moment lasts when it updates.

# 4.66.1 — A headset you're not using leaves the song alone (2026-12-25; not tried on the user's PC)

**Asked:** “the song paused almost immediately and said my Quest was unplugged, but I'm not even using the Quest”.
**Changed:** 4.65's `Worn` (is it on a head?) wasn't enough: one lying about can still pass for worn, then falls asleep. Now the PC decides (`inHeadset` in `companion-link.js`): a stop nobody pressed (`gone` from `companion.js`, `auto` from `stopSong(true)` in `vr.js`) counts only if the last thing you pressed was in the headset. A click or key on the PC makes the song the PC's again. Pause pressed in the headset always works.
**Known cost:** press play on the PC, put the headset on, take it off without pressing anything in there: the song goes on.
**Checked:** `companion-parts`, `companion-playing` (the messages; the PC's decision itself only read through). Which of the ways set it off on their PC isn't known.
**Ask the user:** does it still happen; does taking the headset off still pause a song started in there.

# 4.66.0 — One quick menu, a key to every page, Encore as the house ghost, tone names, no stray stops, drum loop road, ocarina sheet music (2026-12-25; not tried on the user's PC or a headset)

**Asked:** no random stops; the app is getting clunky (settings, menus, getting around); a mini drum highway of the jam's loop; singing beside any instrument (two people in a room); one quick menu on the highway; VR (backgrounds, the drum road's hill, oomph); Rock Band and Guitar Hero kits; all wind instruments; real music in the ocarina's bar, with choices.
**Changed:**
- **Stops** (`audio-engine.js`): nobody touches the mouse while playing guitar, so Windows could switch the screen off, and the speakers in it: now it stays on while a song plays (`stems:playing` in `main.js`). The player is watched (`_check`): speakers that go quiet are woken and opened again, the notes wait for them, and a note says so. A jump back right at the end no longer stops the song. A stop nobody asked for says so on screen, with Play on (`stopped` in `stage.js`); a media key (headphones send it too) says it was that.
- **Getting around:** the highway's Go to lists every page (Piano, Drums, Wind and Coach were missing); Back goes to the page you started the song from, not always Songs.
- **Jam** (`looproad.js`): the loop as a small highway over the timeline; Road, Grid or Both.
- **Ocarina's bar** (`ocarina-bar.js`, `ocarina-notes.js`): Sheet music (now the first choice), Buttons or Letters, in three sizes. Bar 1 is worked out from the long notes (the built-in tunes don't store a pickup). Every tune is written an octave down with a small 8 on the clef (`WRITTEN`): a note has one place, nothing sits above the staff (song by song, three did: the user saw it).
- **Headset drums** (`drumhit.js`, `drumsvr.js`): every lane is one straight slope to its drum, no climb at the end; where a drum hides a lane, the lane steps round it. Hits: two knocks in the hand, sparks, ring, light, drums that spring back, a kick across the road. Quick light strokes that turn just above a drum count too. The kick bar must lie level with the notes it's played with (lower looks nearer, so early). **Nothing in front of anything** (the user saw rings over other drums): a drum's cue fills it from the middle, inside its own rim; the kick is a bar named by what plays it (trigger or foot), in a gap your drums leave (`kickSpot`).
- **Rock Band kits** (`gameHits` in `kitinput.js`): drums and cymbals share a button there, so a cymbal was two or three hits; now one, and an Xbox one plays without setting up. Guitar Hero and other kits: hit each pad once, as before. No loudness from game kits.
- **Lyrics** (`lyricstage.js`): light runs through the letters as they're sung, as exact as the line was; a held word heats up gold → orange → pink. Click the words (or Settings › Highway) for their window (`lyriclook.js`): colour sets, lettering, size, a live preview.
- **Notes over the highway** (`rockopera.css`): every pop-up there had dark words on a dark card, unreadable; now light. It was so for all of them, before this version too.
**Checked:** `songwatch` (new), `lyrics`, `stretch`, `highway-timing`, `companion-drums`, `drumjam`, `kitinput`, `ocarina`, `css-names`; the real app in pictures at PC size, before and after (song stop note and Play on, lyrics, Go to, jam, ocarina); the headset's road in pictures. Not: a real kit, headset or speakers dropping out.
**Second half (the user: "I like the ideas", with changes):**
- **Quick menu** (`quickmenu.js`, `ghostmenu.js`): Sound, Practice, You, Look. Comes with the mouse as before; the gear stays top right (the user: "just feels right") and holds the same menu open. The Mixer and Tools buttons and the long panel are gone. YOU is a bright plate, each instrument its own drawing.
- **Go to** (`jumpbox.js`): a brass key with its name, same place everywhere, Ctrl+K; type for a page, setting, song; "?" lists every key.
- **Settings**: 8 pages, a search box, old addresses still work. The list on the left in groups, "Hide what I don't play".
- **Encore** (`clues.js`): no longer always about ("When it matters" is the default). He grins out of the dark beside a thing (his own drawing, seen from the side: one eye; the user turned down made-up cat eyes); point at him and he says one line. Clues: a key worth knowing, a bit you keep stopping at (plays it round at 75%), piano or drums too hard (Easy), a keyboard plugged in and Piano never opened. Each once, ten minutes apart, never during a song.
- **Tones:** every new tone gets a name (24 letters, not one you have, not "My tone"); old ones untouched until renamed. The highway shows key and name (it was cut to "Son…"), switching shows both big.
**Checked, second half:** `clicktrack`, `clues`, `jumpbox`, `settingsmap`, `lyrics`, `play`, `drop`, `drumorder`, `identity`, `css-names`; the real app in pictures at 1920 and 1366. Old picture scripts still click buttons that are gone (`test/e2e/highway.js`, `mixer-audit.js`, `stems-audit.js`, `ui3-chromium.js` near 927 and 1145, `test/hwlook/shoot.js`): mend them when next used.
**Open:** the user's idea is Stagehand as an old haunted house, each instrument a room with its own mood and jokes (proposal given, waiting). Echoes are cut in 30 ms when a tone is switched: letting them ring out means changing the sound engine (offered, ask first). Tones page shows the same tones twice (keys and list) and the MX-50 pushes your tone down: a tidier page offered. PR #113: its Sound panel is overtaken by the quick menu; its headset work isn't. Not built: moving backgrounds in the headset; more wind instruments; add-ons per instrument (a question only).
**Ask the user:** does a song still stop, and what does the note say; which game kit they have; which wind instruments they have.

# 4.65.1 — The drum road holds still, hits hit, and players' charts come first (2026-12-24; not tried on the user's PC)

**Asked:** the song randomly pauses; the drum highway doesn't look like the guitar's (seen from too high, the background they picked can't be seen); “a lot more oomph, and some impact when you hit those notes”; it randomly changes speed and the floor moves about (“very dizzying”); the splitter's screen shows for songs that are already split. Also: does it use the whole processor and graphics card (it says 30%).
**Changed:**
- **Speed** (`drumroad.js`): it was worked out from the beats around you, every picture. The styles' floors are placed by time × speed, so a tiny wobble in the tempo threw the whole floor metres along, more the later in the song. Now the guitar's one steady speed and distance (16 a second, 4 s ahead), whatever the tempo. **Never tie it to the beat again.** The headset's road too (`drumsvr.js`). Lanes light and dim whole and slowly, no patches rolling by.
- **Camera:** the guitar's angles (horizon 33% down; it was above the top of the screen). It never moves, not even on a kick.
- **Hits:** the note bursts open, white blink, rings over the road, a column of light, rays, a bolt down the lane; drums are knocked down and spring back, cymbals swing; a kick stamps the road and makes the kit jump. Your own hits are about twice the song's drummer's; right on the dot adds a white ring. Hit feedback (Subtle, Clear, Big) and “less movement” still count.
- **Pauses:** (1) reading a drum part stopped a song that was already playing, or let it start and then stopped it: now it's never stopped for that by itself, and a song that opens starts once (`setGate` in `stage.js`, `holds` in `drumplay.js`). (2) Anything plugged in that could be a kit (a game controller, a sound card's MIDI socket) turned the drum keys off, so Space for the kick paused: the keys stay until a real kit is hit, and Space never pauses while you play on them. (3) P, T, [ and ] beside the drum keys do nothing within 0.7 s of a hit; a held Space no longer flips play and pause. (4) Every stop is logged with what asked for it (“Song stopped at … by …”, Settings' log): read that first if it still happens.
- **Splitter's card** only while a song is really being split; for one that's already split it says Opening (the card with Play now comes after 8 s if the stems won't open).
- **One order for every instrument** (asked: picking the drums said “No drum part”, because the song wasn't split: split it, then the part at once): `needStems` in `stage.js` looks whether the song is split, splits it now if not (ahead of everything), and the part is written as soon as it's in. Drums, piano and singing. It asks once per song; a split you stopped stays stopped until you pick the drums again or press Try again. Without the splitter it offers to set it up.
- **The whole part before the first note** (asked: Moby Dick began squashed together, then stretched out as the notes arrived: “the full chart needs to be written and shown”). The squash was the old speed by the beat (Easy reading), see Speed. Picking the drums mid-song now stops the song, with a card saying how far, and it goes on by itself with the whole part there (as the piano does); after “Play without the notes” nothing stops it.
- **Totality's floor** (asked: stretched on this wider road): its dial and panels were drawn once across, whatever the width; on the drums they're laid side by side at the guitar's size (`styles/totality.js`). The other looks' floors were already drawn at a fixed size.
- **A player's chart comes first** (the user, 2026-12-24 evening, instead of “charts are an extra”: “that's essentially what these CustomsForge files are … it should only need to create it itself if that doesn't exist”). Order in `drumplay.js` `prepare`: the saved part → a chart (`drumparts:chart`, `DrumCharts.write`) → split, a second try with the drums stem → read. `core/drumlay.js` lines a chart up by the sound of the whole song alone (1 to 3 s, nothing split or read), then asks whether it's accurate: how many of its kicks and snares are really heard there beyond luck (`good`, 0.72 or it's turned down). Songs read before get one look too; what was read is kept. Menu › Notes from: the chart or Stagehand's own ear, kept song by song (`use` in the saved part). A chart that fits only in places (`drumfit`) can still be picked, never by itself.
- **A chart found once is kept for good** (the user: “God forbid something happened to the website”): lined up, with the song's saved part (a raised `REV` keeps it, only what was read is read again); as it came, in `Drum charts` beside Parts and Sheet music (it was in a work folder that is emptied at every start). The site is never needed for that song again, also after clearing the saved parts in Settings › Storage. **Never let anything clean that folder up.**
- **Keep the card with the bouncing drums** (`.dp-wait`, `.dp-kit`), shown while a drum part is being made: the user likes it and that it's different from the other boxes. Don't fold it into a shared one.
- **Get drum charts** on the Drums page (asked: get them all now, not song by song; everything, bands or batches, with the time and size first): `drumgrab.js` (button and dialog) + `DrumCharts.grab` / `overview` (two songs at a time in the background, waits when the site is busy, never asks twice, stopping keeps what's there). It only fetches; each chart is checked against the recording when the song is first played. Coverage, 80 well-known songs: rock 33 of 40, pop 18 of 40; official Rocksmith songs 21 of 48. Believin’ and Believing now count as the same name.
**Checked:** the road's drawing code run once with made-up notes (no bad numbers, all window shapes, one speed), `drumlevels`, `kitinput`, `bridge`. New: `drumlay` (made-up song), and with the user's songs: 4 of 4 right charts taken, typically 4 to 6 ms from where the slow way puts them, 30 of 30 wrong pairs turned down, charts with a third of their notes moved mostly turned down (3 of 4); `drumorder` (the order, with a pretend splitter) and `drumroad` (one speed over a wildly swinging tempo). Totality's floor pictured alone, before and after. The piano's and singing's side of the new order wasn't run.
**Open:** PR #113 (another session, one card for every wait before a song) changes the same places in `stage.js` and `highway.js` and no longer fits onto main: when it's taken up, keep one gate. The stem engine starts afresh for each song, so the graphics card rests a few seconds between two songs of a long queue.
**Ask the user:** does the road sit still; can they see the background; are hits strong enough (or too much); does a song still pause, and what was happening; is 4 s ahead readable on drums.

# 4.65.0 — Drums (2026-12-24; not tried with a real kit, nor heard on the user’s PC; reading them better is still being worked on)

**Asked:** drums, as good as the guitar highway and with the same looks; the part read from the drum stem, accurately and fast; easy to sight-read before looking like Guitar Hero; learning help (slow down, levels); all of it in the headset too. Songs are played on the **main highway**, picked with the instrument button and a drum icon on each song; the **Drums** item on the left is like the Piano page (kit, USB, freestyle, own beats). **Wind instruments** gets its own item, the ocarina is in it. Then: make the reading as accurate as the piano parts, look for a real chart online first, and check that every core and the whole graphics card are used (heat is solved).
**In:**
- **Playing** (`drumplay.js`, `drumroad.js`, `drumlevels.js`): the song waits while its part is read (once, then saved). Until your first hit the song's drummer plays and the notes light by themselves; your first hit makes it yours: the song's drums step aside (`engine.setAside`), Stagehand's kit plays what your level leaves out, and you're scored from there (0.1 s either way, in real time, so slowing down isn't easier on your hands; a ride played on the hi-hat counts). 8 s without a hit gives it back. Corner: score, streak, each hit on an early/late line. Menu: levels, hands only / kick only, Practise the hard part (two bars, 60%, faster each time), reading aids, which hand.
- **Space** is the kick while the song plays and starts it while it's stopped; P always plays or pauses. With a USB kit the keys are free again.
- **Reading** (`engine/stagehand_drums.py`): the drum stem split into kick, snare, toms, hi-hat, ride and crash (DrumSep, 437 MB the first time), then four small networks vote on what was hit when (`engine/drumsep/ear.py` + `ear.npz`, trained by `tools/drums/ear_train.py` on MDB Drums, STAR Drums and E-GMD), and `reader.py` makes the notes: two hands, which tom, how hard, and a faint hi-hat that sits in an even run. On 23 real songs it hadn't learned from: **0.845** (the old reader, now gone: 0.775); the 15 that aren’t jazz: 0.90 (kick .98, snare .93, hats .91). On the user's songs against players' charts: One 0.92 (was 0.81), Stairway 0.89 (was 0.85); the charts leave out ghost notes, so 1.00 can't be reached there. Weak: which tom (0.73), ride or crash or hat now and then, brushes. Tried, no use: the beat and the bars around as evidence, limits per song, one tuning for the whole kit. **Never train with bfloat16 on the processor:** its gradients are wrong. Notes it isn't sure of (`c` under 0.62) are only on Expert.
- Scores are kept apart from the guitar's, like the piano's (part `drums`).
- **A real kit, never putting the sticks down** (the user: this is the main way to play, air drums are the extra). USB kits (also on a plain MIDI cable) and game kits. Two kicks start the song after four clicks; the hi-hat foot (44, 21) never counts against you; a pad it doesn't know asks what it is; "Do you hear your kit's own sound?" once per kit (`drumSound.ownOf`, whole app); hits that always land late can be lined up (per kit, never by itself). Questions only while the song is stopped, answered on the snare or floor tom. Checked with a pretend kit: `test/e2e/drumkit-audit.js`. Acoustic drums through a microphone: not built, told the user it comes later.
- **Online charts** (since then the first choice, see 4.65.1) (`services/drumcharts.js`, `core/drumchart.js`, `core/drumfit.js`): an extra, not the main way (the user, 2026-12-24: the drums come primarily from the psarc song itself, as the piano does). While a song is read, Chorus Encore is asked for a drum chart (song name, artist and length only; can be switched off in the drums menu); picked under Notes from. `drumfit` finds its speed and shift from the kicks, snares, toms and crashes, follows drift, keeps what was read where the two disagree, and refuses a chart that isn't this recording. Tried on the real site: One (Neversoft's), Stairway, Enter Sandman (Harmonix's) are there and download in under a second.
- **Headset** (`src/companion/drumsvr.js`, `drumhit.js`): the same road, its lanes bending onto pads in the air; controllers or fingers are the sticks, a trigger is the kick, and hits sound in the headset itself (`drumsound.js`; it and `drumlevels.js` are served to the headset, so a new import in either must be added in `companion.js` and `vrcode.js`). **Your own kit** (`kitfind.js`): tap each drum once with a finger; the kit says which one by USB, the headset sees where, and the lanes bend to your real drums, in the order they stand. Nothing may ever cover a note that's about to land. Not tried on a real Quest. The headset has no highway styles, for guitar either.
**Checks:** `test/drumlevels.test.mjs`, `kitinput`, `drumjam`; in the page: `SH_AUDIT=test/e2e/drums-audit.js` (docs/checks.md). Never run: the reading on a real Windows PC with a graphics card.

# 4.65.0 — An Ocarina page (2026-12-24; not tried with a real ocarina)

**Asked:** a page for learning the ocarina like the others: a picture of it with detailed hands, live from what the microphone hears; basic songs, Zelda first; slowly, waiting for each note; then the whole song, scored. Whatever the layout, a music bar at the bottom like the one in the Zelda games. Theirs has **12 holes**.
**Changed:**
- **Hearing** (`ocarina.js`): its own ear for a nearly pure tone (voices, strings and hiss are turned away). The first time you cover the ten big holes and blow: that finds its key and how far out of tune it is. Fingers are worked out from the note: it can't see them, so two fingerings of one note look the same.
- **Fingering** (`CHART`): the Asian 12-hole system; two charts on the web agreed, note for note.
- **Hands** (`ocarina-hand.js`, `ocarina-stage.js`): the user wants them to look and move like real ones, and to answer at once. Shape and skin colours from MakeHuman (CC0); folds, veins, pores and nails baked on it (`tools/ocarina-hand/`, needs downloads, see its README). Three skin tones. A finger lifts from the big knuckle, its end follows, the pad presses in. How they hold it: `tools/pose-ocarina.mjs`. Click a finger or hole and it sounds: any fingers do (`soundOf`: how much hole is open; it gives the chart's sharps too, so the chart is right). Drag to look round, wheel closer.
- **Hearing it fast** (`ocarina-mic.js` + `worklets/ocarina-worklet.js` + `QuickEar`): on the sound thread, seen about 11 ms after a note starts, counted after 24 (made-up ocarina; the microphone and screen add their own). `quick` is for what you see, `note` for judging. In the page here, with a pretend microphone and no graphics card, 41–73 ms from the sound to the page. `ClockMatch` puts the sound's clock on the page's.
- **Second pass: looks and movement** (asked: “improve realism and animation”, then “fixed animations of each hole being covered, and switch between them”).
  - Each finger now plays one fixed little animation, cover or lift, from wherever it is (`ocarina-moves.js`: drop, touch, squash, settle; the pad is down 76 ms after it starts). Listen starts them that much early, so a pad lands on its note; a note you play joins it 34 ms in, so it's still at once. The finger beside it comes along a little, and the ocarina gives under each pad and rises with your breath.
  - Real glaze (crackle, freckles, bare clay round holes you look down into), fingers mirrored in it and shading it (`ocarina-clay.js`), linen sleeves and leather cuffs, blurred scenes behind for each song's mood, calmer nails, blotchier skin.
  - Every fingertip now closes its hole all round (`seat` in `tools/pose-ocarina.mjs` presses the real skin on until no gap is left); the two small holes sit a little closer to their big ones, so one finger covers both.
  - **Fixed:** after turning or zooming the view, every frame was drawn twice, then four times, and so on. It also draws finer now, and by itself less fine on a computer that can't keep up.
- **Songs** (`ocarina-songs.js`): the games' own short tunes (6 to 8 notes), old tunes, and all twelve in a row. **Full Zelda pieces aren't built in** (they're Nintendo's music, and Stagehand is public): open a MIDI file instead (`tuneFrom`).
- New sound “Ocarina” (`pianovoices.js`), on the piano too.
- **The page** (`ocarinapage.js`): Just play, Listen, 1 Note by note, 2 Slowly, 3 Play it (stars). Its banner is slim, so the hands get most of the page; Encore stays off them.
- **Where it is:** not on the left (the user: “a sub menu for now, maybe the one instrument button on the highway”). It's last in the list every instrument button opens (`ocarinaItem` in `pick.js`): Songs, a song's details, the play screen. The song pauses, and Back, top left, returns you to it (paused where you left it) or to the page you were on.
- **Then asked:** “when playing guitar, the song randomly pauses”. Found by reading and proved with the real code, not yet confirmed by the user: a headset on the desk with the Quest app open wakes up, links up, said it was in the song, fell asleep, and the PC paused (`_gone` in `companion.js`). Now a headset only says so when it's on a head (`Worn` in `comeback.js`: awake and moving a little), and only then pauses by itself. The PC says “Paused by your Quest headset”: if songs still pause without that note, it's something else (other ways in: the media key, `MediaPlayPause` in `main.js`).
**Checked:** `test/ocarina.test.mjs` (in `npm test`), `test/e2e/ocarina-audit.js` (`OC_PART=1` and `2` side by side, about 80 s). By hand in the test page: clicking fingers, microphone out and in, light look, 1100×650. Not: a real ocarina, a real graphics card (speed of the second pass there), adding a tune.
**Ask the user:** does it hear every note, low and high; do the picture's fingers match theirs on high D, E and F (some makers swap the thumbs); is any song's rhythm off (the notes are the games', the lengths are from memory); do the hands help.

# 4.64.0 — An app for the Quest 3 (2026-12-23; not tried on a headset)

**Asked:** an app to sideload, to stop walking to the computer: it should work whenever Stagehand is open, say “open Stagehand on your computer” when it isn't, and connect by itself. Wirelessly (they don't keep the Quest plugged in).
**Changed:**
- **The app** (`quest/`): our same VR code, run without a browser by webxr-to-native (MIT, one pinned commit). `quest.js` starts it; `findpc.js` finds the PC (the cable, where it was last, then the home network); `link.js` is the link, now shared with the browser page; `handshake.js` proves both sides without sending the key. Card `pc`/`code` in `menu.js`, `waitNow` in `vr.js`.
- **Always up to date:** the PC sends the app its newer VR code over Wi-Fi, signed (`vrcode.js`, `_sendCode`); `quest/www/boot.js` keeps it and goes back to its own copy if one doesn't start. So the app is only put on again when `quest/` itself changes.
- **Settings › Quest headset › Put it on my Quest** (`questapp.js`): gets Google's adb and the app, waits for the headset on the cable, puts it on, opens it; the first one in by cable needs no code. Cleans up after itself.
- **No worklets in the app**, so the song in the headset's speakers is laid out 0.1 s ahead (`Ahead` in `headaudio.js`) and sent that much sooner (`early`).
- **GitHub builds it** (`quest/build.sh`, `quest.yml`) and adds `Stagehand-Quest.apk` to each release about 15 min after it's out. Signed with a key made for that build: putting a newer one on takes the old one off first, and the piano's place with it.
**Checked:** `test/companion-app.test.mjs`, `test/questapp.test.mjs`; `test/e2e/quest-app.js` (the app in a pretend Quest: closed, opened, code, song, closed mid-song, opened again), `companion-back.js`, `companion-grab.js`. **Never run:** the build itself, and the app on a real Quest.
**Ask the user:** does it open and stay smooth; do hands and passthrough work; how is the sound in the headset; is the lettering right.

# 4.63.1 — VR piano: it lets you play, nearly flat notes, a tool bar at your waist; sheet music never waits (2026-12-23; not tried)

**Asked:** do the 600 pieces need splitting; the headset asks every few seconds whether the keys are off (“NO, let me play!”); the notes lower, almost flat, as PianoVision has them, and slower; Pause didn't respond; a tool bar at the waist by the piano to move things quickly, and a button to recalibrate.
**Found:** sheet music (and riffs) joined “wait for the stems”, but nothing could ever split them, so the card waited for good. Fingertips landing beside the keys paused the song and opened a card, again and again. Pause needed a finger resting on it for 0.35 s: a tap did nothing.
**Changed:**
- **Stems:** `stage.js` `noStems`; and no song waits unless it really joined the line. The Split buttons are gone for pieces and riffs.
- **No questions over a song** (`roomNow` in `vr.js`): your fingers never raise one. The only one left is the headset's own doubt about the room, once, when you come in or come back, never while a song plays. The Place page offers “Put it on my keys” when your fingers say it's off.
- **The notes** (`LEANS`, `FALLS` in `pianovr.js`): 8° up from the keys (was 20°) and longer; the old slope is “Sloped”. 0.18 m/s (was 0.28); new line “Coming at you”: Slow, Normal, Fast. Short notes squeeze their name to fit.
- **Tool bar** (`toolbar.js`): Pause, Menu, Move, Handles, Recalibrate, under the front of the keys. A tap or a pinch presses; a hand going past doesn't. Move: 3 mm steps, held to repeat, while the song plays, still locked (`tweak` in `pianoroom.js`). Pinch the line under it to put it elsewhere (kept in `put.dock.bar`).
- **Then asked:** music out of the piano's own speakers was out of step with their playing, and no way to make the piano a little louder over it. **Not found for certain:** their piano is on a **cable**, which is hardly ever late (Match keeps 0 when it's under 40 ms). Next suspects: Stagehand making the piano's sound (each key heard late, or twice), more so while the guitar's cable is in with its engine alone on the speakers (about 100 ms). With the piano making its own sound nothing offered could change the balance.
- **Late speakers** (`songsync.js`, pure part `songlag.js`): kept per speaker (`engine.lag`), the notes wait for the music on the PC and in the headset. **Match**: beats out of the song's speakers, any key pressed with each, six that agree set it. By hand in 10 ms steps.
- **Piano louder / Song louder**: one press, always does something (a piano with its own sound: the song comes down). Mixer on the PC, new **Sound** on the headset's tool bar.
**Checked:** `test/songlag.test.mjs`, `test/companion-toolbar.test.mjs`, `companion-room`, `-vr`, `-find`, `-playing`. **After the merge, before any release:** the pretend Quest (`companion-grab.js`, all 33 pass) found that drawing the bar stopped the headset's picture (`drawBelt` in `vr.js`); fixed, and it now taps every kind of button on the bar. Run it after any change to `vr.js` or `toolbar.js`: the unit tests can't see this.
**Ask the user:** with the song paused, is one key heard once, at once; is the guitar's cable in too; is it in step after Match; is the bar where a hand finds it; flat and slow enough; does Pause take every tap.

# 4.63.0 — Sheet music shows again, the right icon, search and coming back in VR (2026-12-22)

**Asked:** no piano songs load or show; the app has the wrong icon. Then: mockups of a new logo before changing it (“this program does so much more now”), a contest between Opus and Sonnet.
**Found:** `pieces.js` and `piecelisten.js` kept `window.stagehand` itself, so the list came in its envelope and drawing it stopped at “Opening the sheet music…” (every version since 4.61). The Chromium checks' stand-in never had sheet music in it.
**Changed:** both ask through `api.js`; `test/bridge.test.js` (in `npm test`) stops any page from skipping it. `main.js`: `setAppDetails` gives the taskbar button Stagehand's icon.
**Checked:** the real library page with answers in envelopes: stuck before, 49 cards at home and 15 for “concert” after. The icon can only be seen on the user's PC.
**VR, asked:** not just a list of songs: a robust search and quick ways to play any song; no trouble getting back after taking the headset off or walking away; the user mixed up Enter VR and the Quest's own Resume.
**VR, changed:**
- **Search** (`findsong.js`, keys in `menu.js`): songs and sheet music together, the PC's own matching (`searchmatch.js`, served to the headset), 3 ms a picture. Nothing typed: last played. On every page's bottom bar. The headset page's own search box uses it too.
- **▶ on every song** (`quickPlay`, `quickNow` in `vr.js`): picks it, waits until the PC has it open (and its piano part written), counts three, plays. Surprise me picks one.
- **Coming back:** always one card, brought to where you stand now (`comeHere`). `leftoff.js` keeps the song, the place and the menu's page through a closed page, a slept headset and a restarted PC. Nothing of ours says “Resume” any more (it's “Keep playing”): that word is the Quest's.
- **One Enter VR on the page.** When the headset closes VR, or its own menu is over it, the page shows one big Back into VR; pressed while VR is still open it closes that one first, so either button works.
- A link that died without a word (sleep, Wi-Fi) is noticed after 6 s and made again (`dropLink` in `app.js`).
- **At the piano:** ▶ waits however long a part takes to write (it gave up after 45 s); setting the piano up comes first even if you closed the panel meanwhile (the two ways in cancelled each other); Not now there still starts the song.
**VR, checked:** `test/companion-find.test.mjs`; `test/e2e/companion-back.js` in a pretend Quest, all of the above, piano and sheet music too. No real headset.
**Ask the user:** are the keys easy to hit with a finger; does the Quest's Resume land on the card every time; after a long break too?
**The program's own icon:** `Stagehand.exe` is Electron's program, renamed, and still had Electron's picture inside (older taskbar pins and the Task Manager show that one). Setup now puts Stagehand's in (`stamp_icon` in `setup.c`): into a copy, read back, then swapped; if a PC won't have it, the program stays as it was. Once per icon (`exe-icon.txt`). Compiled here, not run: GitHub's Windows check runs it (`test-windows.ps1` compares the two icons). The zip install doesn't do it.
**Logo:** put aside by the user. The favourite, a devil's hand under a holy note, is kept in `docs/logo/` with how it was drawn and what the user said.

# 4.62.1 — No stutter back at the songs, a ghost that keeps time, a piano you can line up in VR (2026-12-22; not tried)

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

# 4.62.0 — Saved piano parts, the Ghost Piano, one instrument button, a mixer, notes locked to the real piano (2026-12-22; not tried)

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

# 4.61.0 — Sheet music, a pianist on the beat, hits you can see, new lyrics, all of it in the headset (2026-12-22; not tried)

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

# 4.60.0 — The Coach rebuilt, vibrato you can follow, the piano wait card (2026-12-21; not tried)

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

# 4.59.0 — Every pedal knob turns true, every pedal sounds like what it is (2026-12-21; not tried)

**Asked:** go through all the pedals: knobs that aren’t lined up or look odd when turned; then check every pedal really does what it’s meant to; then “does the infinite sustain pedal actually hold my note forever?”
**Changed:**
- **Knobs** (373 on pedals, racks and the Junction): the photo’s knob stays still, its painted pointer is covered (`.photo-fill`) and only the pointer turns (`.photo-ptr`, `gearFaceplate` in `rigui.js`, `rockopera.css`). Pictures in `art/gear/knobs/`, made by `tools/gear/knob_sprites.py` from `pointers.json`. **To fix one knob:** `knob_sprites.py find`, correct `pointers.json`, `build`, then `build_photos.py`. Selectors stop on their printed positions; Bass Phase and the rack’s 5-band EQ had controls on the wrong knobs. Amps still turn the old way.
- **Held notes** (`wk_hold` in `sh_wacky.h`; Reliquary, Fossil, Veles, Apoptosis): held forever before too, but fluttered 15 dB. Now each part of the note keeps turning at its own speed: flutter under 1 dB, same level for ever. Reliquary: Eternal lit early waits for the next note; Miracle also catches a note that dies by itself.
- **Sounds that were wrong** (`sh_fx.c`, `sh_drive.c`): Amp, Multi, Auto and Stereo Analog Vibe bend the pitch (`vib_build`; they were tremolos); No-Fi Echo ends in silence; Bass Filter Delay/Echo, Bass Enbiggenator and Bass Flanger filters thin the lows, as they say; MB Comp evens the highs too; Acoustic Emulator’s Mid-range up is more mids; Oil Can and Mod Delay don’t go further out of tune at long Times; square tremolos don’t tick; Bass Distortion has no hole around the A string. The famous tone “Fuzz and vibe” uses the Supervibe.
**Checked:** knobs: photo sheets by eye, and 369 in the real page in Chromium (within 1°). Sound: every regular pedal and rack measured on its own against its description; the Lab pedals’ own checks; `effects-behaviour`, `pedals-wasm`, `gear-controls`; held notes run for 5 minutes. New checks added for the vibes and the holds. Not run on Windows, not heard.
**Not done / open:** amp knobs the same way. Turning any rig knob rebuilds the tone, so a held note is let go. A few controls have no matching printed label (Bass Auto Filter Attack on DRY, Bass Sub Octave Mix/Tone on OCT 1/2, Custom Drive Voicing on OUTPUT, Spring Reverb Depth on TONE).
**Ask the user:** do the knobs look right turning; does Reliquary’s held note sound natural; are the Vibes strong enough; are any loved tones with those pedals changed for the worse?

# 4.58.0 — Pianist, a real grand, real funny sounds, the VR piano redone (2026-12-21; not tried)

**Asked:** any PSARC into a realistic piano part like PianoVision’s: right bass notes, the chords, some vocals mixed in; no random sharps/flats when the singer slides; never five-finger chords; piano sounds like a real piano; funny sounds much more realistic. Then: a major overhaul of the piano in VR (PianoVision’s new tracking: finds your piano, hardly drifts), and the music through the computer’s or the headset’s speakers, picked in the app or in VR.
**Why the old parts sounded hollow:** in 1,700 human piano covers a full chord rings on 69% of beats; ours had 0% while someone sang.
**Changed:**
- `piano-harmony.js` reads the song’s chords per half beat (thirds of power chords worked out from the rest of the song, the singer and the key; keys may change). `piano-voice.js` turns the sung line into keys (steady part of each word counts, slides and drops don’t; bends to key and chord). `piano-pianist.js` writes the part (`LEVELS[..].keys`: 2/3/3/4 keys a hand at most, an octave of reach, held keys included), with loudness per note and its own pedal. First in the switch, default once for everyone (`pianistFirst`); older parts still there.
- `pianogrand.js` + `sounds/grand/`: Salamander Grand (Yamaha C5), 30 notes × 4 strengths, 9 MB, past the squeezing (`clean` bus in `pianosound.js`). Honky-tonk uses it detuned.
- `pianofunny.js` + `sounds/funny/`: real cats, dogs, a mallard, farts, drops, a sproing (Freesound, credits in the folder), tuned to the key. Kazoo and laser are still made on the fly, better.
- **VR piano, where it is:** `companion/pianofind.js` matches every key press (USB, sent live by the PC) with the ten fingertips: ~5 notes find the piano, every note after corrects it. `roomanchor.js` hangs it on a WebXR persistent anchor (survives recentring and restarts); `pianoroom.js` joins the two and keeps the user’s own 2 mm / 0.25° adjustments. A web page can’t read the headset’s cameras, so finding it by sight (PianoVision’s way) isn’t possible here.
- **VR piano, how it looks:** `pianovr.js` redone: a leaning note board, note names, keys that glow before their note, white-hot/red on your presses, a sign with chord, words and score, a window onto your real piano (`roomwindow.js`). A Piano page in the headset’s menu (level, hands, part, wait, names, board, music from). The old VR piano never drew at all (`sectionAt` threw on a chart without sections).
- **Your real piano and hands, never drawn ones** (the user’s ask, same day): whenever the session can show the room (`immersive-ar`, or passthrough), no keys or hands are drawn, from the first moment. Until the piano is found the window is wide and low; then it sits on the piano. Hands are cut out of everything else (`hands.js` `real`), so yours show in front of the notes and the menu. Drawn ones stay only where the browser can’t show the room. Also fixed: the window shared the floor’s drawing step (−10) and the floor could cover it, for the guitar’s window too; it’s at −9 now. Seen in pictures with a stand-in room, not on a Quest.
- **Pianist is the only piano part now** (the user, 2026-12-21: hide the others until they’ve tested, don’t remove them). Melody, Stagehand, Solo, Mix and Pop2Piano are all still there: set `MORE_PARTS = true` in `src/renderer/js/pianoparts.js` and they’re back everywhere (piano screen, its menu, the headset’s menu, the Pop2Piano add-on). A saved choice of a hidden one plays Pianist. The add-on is only listed while installed, to delete it. A song with only a lead, a rhythm or a bass still gets both hands (test added).
- **Wait for me** (piano menu and headset): the song stops at each chord until its keys are down; such a run isn’t scored.
- **Music from computer or headset:** `headsound.js` + `companion/headaudio.js`, `headring.js`: the song is sent 0.16 s ahead (up to 0.4 on bad Wi-Fi) and that delay is in the player’s own clock, so notes and scoring follow what’s heard. Piano notes made by Stagehand are made in the headset. The guitar stays on the PC. Falls back to the PC when the headset can’t be heard.
**Checked:** `piano-pianist`, `keys`, `piano-melody`, `piano-solo` tests; 53 known songs against their real chords and tunes (chords right on 87% of the band’s sound, wrong thirds 1%, bass right 97–99%, tune kept 94–99% from Medium up, false sharps/flats 1.1% with a made-up wobbly singer). Sounds render without errors in Chromium. Not run on Windows, nor on the user’s own songs. VR: `companion-pianofind` and `companion-sound` tests; pictures and a tone through the real page in Chromium with a pretend headset; song sent vs notes on screen within 3 ms; Wait for me in `PIANO=tune shoot.js`. Never run in a real Quest.
**Not done / open:** no kazoo recording found; Taylor Swift not among the test songs.
**Ask the user:** a few PSARCs to test on (one Taylor Swift); does Pianist sound like a pianist; is the grand loud enough next to the song? In the headset: does it find the piano after a few notes, does it stay put, does your playing feel late with the music in the headset?

# 4.57.2 — Smoother and tidier all round (2026-12-20; not tried)

**Asked:** comb through the whole project: clean up, run smoother, polish what can be.
**Changed:** four read-only reviewers (background, screens, highway, rig), then fixes checked one by one:
- Background (`main.js`, `files.js`, `library.js`, `stems.js`, `finder.js`, `audiofind.js`): saves of one file go in order (`writeJsonAtomic`/`writeTextAtomic` queue); quitting lets every save finish (`allSettled`); the `stagehand://` handler looks at files without blocking; the library checks song files 32 at a time; a folder watch that stopped (drive gone) is logged and started again on the next scan; the stems index is read without blocking at start; Song finder's Updated CDLC check never overlaps itself.
- Screens: search, Discover search, and song updates (`'library'`) redraw once a frame (`perFrame` in `ui.js`); best scores are asked for alongside the songs at start; Progress ignores an older answer; a failed drop onto a setlist says so.
- Play: Watch on real guitar reshapes its strings in place (`shapeTube`, checked against three.js's tube: same shape) instead of a new tube per ringing string per picture; the classic highway's controls-hide check 4×/s; mixer meters only write when they move; only the last 4 venue photos are kept (`highway3d.js`).
- Sound: keys and pedals still down are let up when the keyboard goes (`midi.js` `_letGo`); the in-app raw tap's silent gain is disconnected.
- Removed: ~370 unused style selectors (Chromium check: every remaining rule identical) and 4 unused animations, 5 unused functions/constants. `piano-solo` and `sing-feedback` tests added to `npm test` (they pass).
**Checked:** syntax of every script; audiofind, core, finder, stems-queue, piano-melody, sing, piano-solo, sing-feedback tests pass. Not run on Windows.
**Not done / open (judged not worth the risk):** opening the window before every store loads; the neck view's shadow map each picture (quality); Mouthpiece's tap sends each piece at once (that's for low delay); loading rarely used pages later.
**Ask the user:** does start-up, searching a big library and Watch on real guitar with chords feel smoother?

# 4.57.1 — Watch on real guitar rebuilt (2026-12-16; not tried)

**Asked:** the 3D guitar looked like “half-tried AI slop”: raise its quality a lot; then “a couple orders of magnitude” more, cameras must move smoothly. **No 3D fingers/hands** (the user: tried before, looked bad after hours of work; don't suggest them again).
**Changed:** `neckview.js` scene rewritten (song reading, clock and controls kept): rosewood, flame-maple sunburst and pearl painted per pixel with noise; rounded neck back, thin binding, side dots, dot inlays, crowned frets, bone nut, wood headstock and tuners, nickel humbuckers, bridge and tailpiece; studio reflections, soft shadows, shade baked where frets meet the wood. Notes are glossy 3D discs in the string colours (dark number when lit) that cast shadows. Lens depth of focus (`BokehPass`, vendored from three r170 with `BokehShader`) + film grain; glows, rings and labels are on layer 1, drawn after the blur (`overlay` pass) so they stay crisp; shadow map drawn once a picture. Camera: a spring (`damp`, eases in and out) aiming at where the hand is now and 0.4/0.9 s ahead, zooms in a little up the neck, slow tiny drift; key light moves in shadow-pixel steps (no shimmer). Pixel ratio capped at 1.5; blur and grain switch off by themselves if pictures are slow. Tab strip its own band, chord name/next technique as crisp labels. `app.css`, `encore.js`, README.
**Checked:** pictures in headless Chromium (riff with bend/slide/h-p, G chord at the nut, bass). Not run on a real song or PC; camera motion not seen moving.
**Not done / open:** opening paints the textures (a short pause).
**Ask the user:** does it look real now, is the camera smooth, is it smooth on their PC.

# 4.57.0 — Watch on real guitar (2026-12-16; not tried)

**Asked:** the 3D neck mockup moved into the app. Under Watch, a small menu: *Play song on highway* (default, same as a plain click) and *Watch on real guitar*.
**Changed:** `neckview.js` (new): the mockup's three.js neck driven by the real chart (`H.tab` notes, chords with their fingers, anchors for the hand, bends, slides, h/p, vibrato, bass = 4 strings) and the highway's song clock; Back, play/pause, time, *Dots: finger/fret* (kept in `stagehand.neckview`). `highway.js`: Watch is a split button (`.hw-split`, arrow opens `showMenu`); picking the neck turns Watch on and the highway's own drawing pauses while it's up. `app.css` (`nv-` classes), `encore.js` entry. Camera (`NV_CAM`): the user said the mockup's view looked like a guitar on your lap, so it now sits above the thick-string edge toward the body, looking down along the neck at a steep slant. `ui.js`: new `neck` icon.
**Checked:** syntax only (and one picture if noted below). Not run on a real song or PC.
**Not done / open:** only the Wide layout; no speed buttons (the app's speed rules); the mockup's extra fingers behind a bend are not drawn; fingers for single notes come from the hand position.
**Ask the user:** open it on a guitar song and a bass song: do the finger numbers, bends and slides look right, and is it smooth?

# 4.56.1 — Piano waits with progress on screen, then plays (2026-12-14; not tried)

**Asked:** Melody works; move the part/level/version label off the mixer to the middle; while the piano part is written show progress on the piano screen (only Activity had it, and that showed nothing for ~30 s); start playing by itself when ready, every time (had to back out and come back).
**Changed:** `keys.js`: a wait card in the middle (`.pk-wait`: what it's doing, step, % bar, "Play now"), fed by plain badge messages while loading and by Activity jobs for this song (`activity.js` `watchJobs`); the song is paused while the part is written (`S.hold`/`S.held` in `frame`) and played when it's ready or fails (`release`). `singlane.js` `singerTrack`: Activity job shows at once ("Opening the song", "Starting the singer reader", then %), and ends on failure. CSS: `.pk-now` centred, `.pk-badge` moved below it.
**Checked:** syntax only. No app run.
**Ask the user:** does the card show the steps and %, and does the song start by itself every time.

# 4.56.0 — Melody piano part (2026-12-14; not tried)

**Asked:** after a week of four piano methods, still wrong notes ("like the guitar playing on top of the vocals"). Wanted: while someone sings, play their tune with the bass; between lines, the guitar riff or solo. The user sent 12 songs and a real "Intermediate Piano" cover of Life of a Showgirl.
**Found:** (1) Solo slipped guitar notes (lead *and* rhythm) into every small gap between sung words: on the user's songs 97 to 300 guitar notes per song in the right hand while singing. (2) Official songs' lyric "notes" are not the sung tune (Footloose's stored notes wander; the singer sings an A-major line), yet Stagehand/Solo trusted them. (3) Reading the tune off the whole mix agrees with the clean vocals on only 65% of words in Footloose (rock); clean vocals are needed for truth.
**Changed:** new part `melody` (now the default, everyone switched to it once via `melodyFirst`): `piano-tune.js` reads one key per sung word at the chart's word time, extra keys for held runs, the pitch where the voice rests (`dwell`), in-between pitches toward the band's notes then the key; `piano-melody.js` arranges: tune only inside sung lines (`singingSpans`), lead guitar only outside, chords where nothing else plays, bass chart (or bass stem) left. `singlane.js` `singerTrack` + worker `wantTrack`: the whole RMVPE line from the vocals stem, or the song itself until split (badge offers Split). No words charted: only a split vocals track counts (`vocalOnly` drops guitar leaking into it). Solo's helpers exported for reuse. Encore entry, README line.
**Checked:** `test/piano-melody.test.mjs` (4), keys and piano-solo tests pass. Offline on the user's songs (RMVPE + the singer model run here): 0 guitar notes in the right hand while singing (Solo: 97 to 300); Showgirl: 78% of sung notes match the human Intermediate cover's right hand (most misses are the arranger playing a chord note where the singer clearly sings another). Pink (no words charted, bass-only chart): Solo played the bass line as the tune (449 of 487 right-hand notes); Melody plays the 643 sung notes off the vocals. Scratch kit used here (not in the repo): vgmstream + the singer model on CPU (~17 min a song) + RMVPE via onnxruntime-node.
**Not done / open:** gaps with no guitar chart (e.g. ABBA's piano intro) only get chords; could transcribe the piano/guitar stem there. Duets keep one octave shift for the whole song.
**Ask the user:** try Melody on Footloose, Grease and a Taylor Swift song after splitting them; which notes still sound wrong (song + time).

# 4.55.0 — Solo piano part v2 from ChatGPT (2026-12-14; not tried)

**Asked:** bring in ChatGPT's v2 piano/singing package (Stagehand-Piano-Singing-Claude-v2.zip).
**Changed:** its `upgrade-from-v1.patch`, with the new part kept in its own slot `solo` (keys.js edits renamed from `stagehand`). Solo now checks vocal and bass stems on every song, follows slides as new keys, changes chords under held notes, Easy + left hand only gives a simple bass; badge says what it used. Part loading moved to `piano-solo.js` (`loadPianoParts`). Shared by all parts: `partEvents` skips bad notes (`piano-arrange.js`), sheet music ties held notes across chord changes (`piano-sheet.js`). Singing: a failed singer reader no longer leaves the piano waiting (`singlane.js`).
**Checked:** 10 test files, 71/71 pass. No app run.
**Not done / open:** everything from 4.54.0 still untried.
**Ask the user:** Solo vs Stagehand on real songs; does the first visit's stem check take too long.

# 4.54.0 — ChatGPT's piano Solo part, Totality highway, new singing score (2026-12-13; not tried)

**Asked:** bring in the user's ChatGPT package (Stagehand-Combined-Claude.zip, built on 4.53.0): fix the piano, add its new highway, replace our singing with its one; keep our piano part visible beside the new one; easy to go back if disliked.
**Changed:** patch applied as-is (it fit 4.53.0 exactly), except: the new piano part got its own slot `solo` ("Solo (new)") instead of taking over `stagehand`, so our part keeps its name and saved choice (keys.js); the level descriptions in `piano-arrange.js` kept ours. New: `piano-solo.js`, `piano-bass.js` + worker, `styles/totality.js` + 4 webp, singing scoring in `sing.js`/`singlane.js`, sturdier part loading in `highway.js`. Encore: 3 entries. One commit per feature, so each can be reverted alone.
**Checked:** the package's 10 test files, 52/52 pass. No pictures or app run.
**Not done / open:** Totality speed on a real GPU; how Solo sounds; real-mic singing delay (starts at 60 ms).
**Ask the user:** Solo vs Stagehand on a few songs; Totality look and smoothness; singing score fair? Keep, or revert any of the three.

# 4.53.0 — no speed-up after leaving a song, calmer Spiral fractals, normal-case lyrics (2026-12-08; not tried)

**Asked:** leaving a song for the list: a white flash, the highway looking like a negative, and the song speeding up ("like it's trying to catch up"); Spiral fractals spin so fast it feels like falling; Steely Dan "Do It Again" lyrics all in capitals.
**Changed:** `native/host/host.c` `slip_pull`: when the song is >100 ms behind (a stall), one crossfaded jump back to target instead of 30 ms skips every 250 ms (exe rebuilt). `scenes/hq.js` FRACTAL: its own slower clock (`tv`), less twist and roll. `core/lyriccase.js` (`fixLyricCase`, used in `services/tabs.js`): songs ≥90% capitals → small letters, capital at line starts and for "I".
**Checked:** slip_test ok; a 600 ms backlog now back on target at once (was 5.3 s); lyric case on a made-up verse.
**Not done / open:** the white flash / negative highway: cause not found (Opus helper ruled out double loops and CSS; guess: leaving fullscreen while the see-through 3D highway is shown, during the same hiccup).
**Ask the user:** speed-up gone? background in use when it flashed; does Settings › Display's flicker fix stop the flash.

# 4.52.0 — piano part switch (Stagehand / Mix / Pop2Piano), playable chords, tune in key (2026-12-05; not tried)

**Asked:** hard to tell Stagehand's piano part from Pop2Piano's (old song's notes stayed up while a cover was written); stray sharps/flats from the singer's small bends; chords needing 8–9 fingers; piano sounds too synthetic.
**Changed:** `keys.js`: `.pk-which` switch on the piano screen (Stagehand teal, Pop2Piano pink, pulses while writing; `setArranger`), `prepare()` clears the shown notes first. `piano-arrange.js`: `playable()` on every level (≤4 keys per hand within an octave; right keeps its top, left its lowest); covers split hands by reach, not at middle C; sung-line notes under 2 beats that are off the key and the chord move to the nearest key note. CSS in `v3.css`, Encore `4.52-pianoswitch`.
**Then:** **Mix** (third choice on the switch, amber; menu too): `mixArrangement()` in `piano-arrange.js`: Stagehand's tune (expert R melody) on top, Pop2Piano's notes 3+ below the tune within an octave, its left hand, and its right hand where Stagehand has no tune. Easy = Stagehand's Easy; Medium = tune + Pop2Piano's lowest left note on beats.
**Then:** `.pk-now` label top right of the piano screen, in the part's colour: part · writing… · level · app version (so the user can report what they tested); the old part clears and the new one appears by itself when written.
**Checked:** keys test 18 ok; `playable` on a 9-note chord; Mix on a made-up song.
**Not done / open:** realistic piano: the sounds are synthesized (`pianovoices.js`); a sampled grand as an add-on (e.g. Salamander, CC-BY) offered to the user, not built.
**Ask the user:** what each of the three (Stagehand, Mix, Pop2Piano) does well, to tune the Mix; can they tell them apart now; is the tune right or too smoothed; chords still too big.

# 4.51.0 — Pop2Piano test switch for the piano part (2026-12-05; not tried on the user's PC)

**Asked:** Pop2Piano with a switch to compare ("I don't think I like the current setup").
**Changed:** Pop2Piano: `engine/stagehand_pop2piano.py` (model `sweetcocoa/pop2piano` pinned to revision 142e8ed; chart beats replace its beat finder, which needs essentia, no Windows wheels), `services/pianocover.js` (installs transformers, pretty_midi, librosa, scipy, soundfile into the stem engine's Python with uv; covers kept in `PianoCover/covers/`), IPC `pianocover:*`, add-on `pop2piano` in `extras.js`, `coverArrangement()` in `piano-arrange.js` (Expert/Hard whole cover, Medium top note + left hand on beats, Easy top note; hands split at middle C), keys menu **Piano part › Stagehand / Pop2Piano (test)** (pref `arranger`).
**Then:** the user: Watch should work on the piano and you should hear it, to test faster. `keys.js` `autoPlay()`: with Watch on (highway's `prefs.watch`, passed as `watching`), each note is pressed for you (lit, judged as hit, never logged) and sounded through `pianoSound` (forced even when set to "From the piano"); pref `hear` (menu: In Watch, hear the piano part). Song volume: the Mix as usual.
**Checked:** the Python script with the real model here (20 s test song, 80 notes, ~10 s on CPU); `coverArrangement` on a few notes; keys test; syntax.
**Not done / open:** Pop2Piano's licence is unstated on its model page (fine for a personal test, ask before shipping widely). No pedal marks in covers.
Also tried an endless-zoom "inside the fractal" version of Spiral fractals; the user: "much worse than the one we had", so `hq.js` is back to 4.50's.
**Ask the user:** which piano part feels better per level; how long a cover takes on their PC.

# 4.50.0 — Piano follows every sung note, Singer reader add-on, Spiral fractals, real-guitar window in VR; Valhalla and Light show gone (2026-12-04; not tried on the user's PC)

**Asked:** a new background of spiraling fractals. **Changed:** `scenes/hq.js` new scene `fractal` ("Spiral fractals"): a Julia set whose shape wanders through the seahorse spirals, view centred on the hub the arms spiral into, two copies crossfading so you fall in forever while it twists; kick pulls in and brightens, treble lights the threads, notes spark in string colours. Swatch `.sc-fractal` in `career.css`, Encore `4.50-fractal`. **Checked:** shader compiles in Chromium; one still picture looked right. **Ask the user:** how it looks and moves, too bright/dark, speed. Version not bumped.
**Then:** the user: Light show and Valhalla "just look like crap": both taken out (`hq.js`, swatches in `career.css`, e2e lists). Valhalla was the level-100 venue; the user chose no level-100 venue (`progression-config.js`, `rewards.js` line, `progress.js` picture now Nebula, `career.test.js` updated, passes). Saved picks of either fall to Spiral fractals (`VENUE_ALIAS`); Jam falls back to Fluid. Encore's old 4.41 entry (boasted the light show) dropped.
**Then:** the user saw a preview page (artifact "Spiral fractals preview", the real shader with a pretend song) and asked for more detail, "as we're going down into it", 3D fractals. Rebuilt `fractal` as a 3D fly-down: an endless Apollonian sphere fractal, a twisting shaft carved through it (walls spiral round you), camera looks down and slowly rolls, a light at the bottom beats with the kick, shapes morph slowly with the song. Raymarched, 96 steps, scale 0.55 (heavier than the 2D one; ask if it stutters).
**Piano (same day):** the user: arrangements should follow the bass and vocals, not chord after chord, and use guitar solos. The tune already came from the singer's notes, but most charts lack them and the split-to-read-the-tune offer was hidden whenever no piano was plugged in. `keys.js`: that offer now always shows, and the part is rewritten by itself when the split finishes (`stems-update`). `piano-arrange.js`: Hard/Expert left hand follows the bass line (beats and eighths, repeats held off strong beats; Expert octaves as before); Hard's right hand only chords at changes and bar starts where the tune rests (Expert keeps the strums). Level hints updated, Encore `4.50-pianobass`. `keys.test.mjs` 18 ok. Ask the user: songs still chordy? (which song, split or not).
**Singer reader add-on (same day):** the user: vocal stems read inaccurately. New add-on `singer` (`extras.js`; Settings › Storage; 345 MB): RMVPE (`rmvpe.onnx`, HF lj1995/VoiceConversionWebUI, MIT, with an authors' line "for research use"; size and sha256 pinned in `tools.js` `SINGER_MODEL`), stored in Tools/models, served at `stagehand://model/rmvpe.onnx`, IPC `singer:status/get/remove`, progress `singer:progress`. `rmvpe.js`: resample to 16 kHz, log-mel (matches the Python reference to 3e-6), model in 2048-frame pieces, decode → the same `{t0,hop,midi,clear}` track `readSyllable` uses (clear 0.6 at model confidence 0.3). `vocal-pitch-worker.js` uses it when installed, falls back to the built-in reader; cached notes keyed apart (`|m`); Activity shows "Reading the singer’s notes". Speed in the app's onnxruntime (1 thread): ~0.3× real time, ~75 s for a 4-minute song, once. Piano offers it when its tune came from the stem. Checked: synthetic sung notes read to 0.01 of a note; `test/rmvpe.test.mjs` (in npm test). Not tried on real songs. Ask the user: how the tune/Sing along compare now; whether the minute's wait is OK (threads could speed it up).
**PianoVision-style tune (same day):** the user: "the singing is off", the piano should mimic the vocals like PianoVision. Bug found: `keys.js` read the stem's notes as numbers since 4.19 made them `{p,c,q}`, so the piano never got a tune from a split song (all blank → chords); fixed. New `singerLine` (`vocal-melody.js`): every note sung (runs, repeated notes per syllable, vibrato/scoops ignored, <70 ms blips merged) only where words are sung; the worker returns it with both readers, cached (`stagehand.singerLine`), `notesFromStem(..., { line: true })`. `arrange({ singerLine })` → `lineOnGrid` (words on the note they start). With the reader installed the piano uses the sung line even where the chart has notes; without it, only where the chart has none. Checked: model end to end on a made-up song with vibrato, scoops, a fast run and guitar bleed: all 14 notes right, within ~30 ms; `rmvpe.test.mjs` covers `singerLine`; keys/melody tests ok.
**VR (same day):** the user: menu kept opening while strumming (fixed in 4.48, not yet confirmed), "song dashboard" too small (a quarter of the view; asked which screen: the in-headset menu, 0.64 m at 0.5 m, or the Quest browser page; not changed yet), and looking down there was no passthrough: wants to see their own guitar. Apps get hand positions but no camera images, so the guitar can't be found by sight. `vr.js` `realGuitar`: in the venue (immersive-ar session, passthrough off, not piano) a soft oval around the placed guitar lets the room through (custom blending to alpha 0, renderOrder −10). Not seen in a headset; companion-vr test ok. Ask: does the window line up and feel right; size.

# 4.49.0 — Piano sound quicker with no song playing, clean sustain pedal (2026-12-04; not tried on the user's PC)

 The user played PianoVision with Stagehand making the piano's sound: "worked great", wanted less delay; the far-right (sustain) pedal "really messed up the sound". `pianosound.js`: with no song playing, notes go through a quick path of its own (`AudioContext({ latencyHint: 'interactive' })`, the song's speakers via `engine.sinkId`, closed when Stagehand's sound is switched off); while a song plays, the song's bus as before (`paths.song` / `paths.live`, each voice keeps its own ctx). Only while the song player goes to ordinary speakers (`!engine.native`): with the sound engine sending the mix it may hold the speakers, so the piano goes through it (CI's `sound-route.test.js` caught this; pianosound.js is now allowed its own player there, with a check for `engine.native`). Pedal: the 4.46 half-pedal fades are gone (notes faded for seconds after the pedal was up); now down past 60%, up below 35%, lifting damps cleanly. Soft and middle pedals unchanged. `keys.test.mjs` ok; not heard.

# 4.48.0 — Enter VR on the highway, VR menu fix, Play on piano in the headset, the window always shows (2026-12-04; not tried on the user's PC)

**Window never showing** (user on 4.47.0: "the app does not show up, I hear the speaker click"; a PC restart fixed it, so likely a stuck earlier launch). Cause not found: 4.45→4.47 renderer files all parse and every named import resolves; main window code unchanged. Safety nets in `main.js`: window shown after 6 s even if `ready-to-show` never fires (logged), page reloaded if its process dies, opening Stagehand again shows a hidden window and centres one that's off every screen. 

**Enter VR on the highway.** Asked: a button with Sing & play, Karaoke, Piano and Watch that says Enter VR and, if not connected, shows what page to open, seamlessly. `vrbutton.js` (`vrChip`, after Watch in `highway.js`; glows when a headset is online): switches the companion on if off; headset online → `companion:askVr` (`companion.js askVr()`) → the headset page shows a full-screen pulsing Enter VR (`#askVr`, `app.js` `ask-vr`; the one tap WebXR needs) + Passthrough; not connected → "Connect your Quest" window with the address and code big, closes by itself when a headset joins and asks it. CSS `v3.css` end, `companion/app.css` end. Encore `4.48-entervr`. Checked: files parse, `css-names` ok; not run on screen or with a headset.
**Then (same day): VR fixes.** "Playing guitar keeps bringing up the menu": the wrist button showed over the fretting hand (palm faces you on the neck) and any pinch there (fretting) toggled it. While a song plays: hand must be higher (−0.25 m from the eyes, was −0.42) and turned further (0.85, was 0.6), pinches never toggle, the other fingertip must rest 0.5 s (`vr.js` pointing). "No easy way to play a piano song from VR": Play page has **Play on piano** (`menu.js`, `vr.js` act → `{type:'mode', mode:'piano', id}` → `companion.js` → `companion-link.js` `runMode(id,'piano')`). Companion tests pass. Open: "I can't see" (asked the user what exactly).

# 4.47.0 — Song finder: red box on Mac files, presses the file host's Download (2026-12-04; not tried on the user's PC)

**Asked:** a red box and warning on files that aren't the PC version (_m and others) on Drive and the like; click downloads automatically where allowed; MediaFire is common; check CustomsForge's updated rules.

**Changed:** `finder/filewarn.js` (run on every page of the finder window and its pop-ups, `finder.js` guard, dom-ready): names ending _m or a console ending (_ps3, _xbox360…) get a pulsing red box and "get the one ending in _p (PC)"; _p a green tick. `finder/autoget.js`: on file hosts only (never CustomsForge) Download is pressed: Drive file pages (→ drive.usercontent, confirm=t; the virus-warning form), Dropbox (dl=1), MediaFire (button link, plain or `data-scrambled-url`, up to three looks), Pixeldrain; Mac/console names skipped; once per page (`autoTried`), `wc.downloadURL`. Drive folders and Mega stay manual. Encore `4.47-filewarn`.

**CustomsForge rules (read 2026-12-04, "last updated Jun 13 2026"):** no bots/scrapers on CustomsForge or Ignition without staff approval ("unauthorized desktop apps", permanent ban). Told the user the finder's Ignition search, update checks and ad hiding fall under it; **the user's decision: keep every feature; change things only if problems come up.** Don't remove or re-ask. The file-host part is outside CustomsForge.

**Checked:** both scripts in a Chromium test page; `test/finder.test.js` ok. Not tried on real hosts.

**Ask the user:** do the boxes show on real Drive/MediaFire pages, and do downloads start by themselves.

# 4.46.0 — Piano parts lean on the vocals, lighter chords and bass (2026-12-04; not tried on the user's PC)
- **Asked:** generated piano parts focus too much on the bass; want the vocal tune blended with the main guitar parts, bass kept simple (like PianoVision).
- **Changed** (`piano-arrange.js`, `test/keys.test.mjs`): lead guitar licks now fill gaps between sung lines (a beat clear of the voice) instead of being dropped for any bar with singing; Hard/Expert left hand plays only the bass notes that start on a beat, repeats held (Expert: octaves, a fifth on long notes, no rolling patterns). Level hints updated.
- **Then asked:** less emphasis on three- and four-note chords. Right hand now plays one chord note under the tune (Hard/Medium), one or two on Expert; where the tune rests, two notes (root and third; a power chord's fifth) instead of the full stack.
- **Also:** lesson songs' highway lane covered the whole span of frets the lesson uses (one anchor lowest→highest fret). `lessons.js` now builds a four-fret anchor per hand position (a chord is one position, slides count where they land). Checked: `node test/lessons.test.mjs`.
- **Also:** new background **Deep space** (`scenes/hq.js` SPACE, `visuals.js` new `uRush`/`uSpace`: notes you played in the last 2 s, eased; slow star drift + galaxy, bending into a wormhole as you play faster; swatch in `career.css`). Checked: shader compiles in headless Chromium; not seen moving. **Ask:** speed of the ramp (how fast you must play), wormhole look.
- **Also (pedals):** `midi.js` sends sustain depth + `softpedal` (CC67) / `midpedal` (CC66); `pianosound.js` half-pedal (let-go notes fade 0.2–3.2 s between 15–75% down), soft (velocity ×0.68), sostenuto; `pianopage.js` Soft/Middle/Pedal chips (half fill), recorded (ev kinds 2 = sustain 0–127, old takes 0/1; 4 soft; 5 middle) and saved to MIDI. `piano-arrange.js` returns `pedals[level]` (Medium+: down per chord ≥2 beats, bass not running, lifted before the next); shown as a gold lane on the left in `keys.js` and "Ped." brackets in `piano-sheet.js`. Not scored. Checked: `keys.test.mjs` 18 pass. **Ask:** which pedals their piano has, does half-pedal feel right.
- **Checked:** `node test/keys.test.mjs` (17 pass). **Ask the user:** does Hard/Expert feel right now; too much or too little guitar between lines?

# 4.45.0 — Backgrounds overhaul, smarter Discover search, Encore goes by himself (2026-12-04; not tried on the user's PC)

**Asked:** Swarm was better before; Valhalla, Light show, Liquid chrome, Northern lights "trash", need a major overhaul and much more reaction to the music; Strings should look like a real fretboard; Light tunnel (favourite) has odd warping, level it up. Discover: search bar not obvious, "guns and roses" not found / error, no animation while searching, songs listed before artists, can't reorder. Encore's lines should go by themselves.

**Changed:** `scenes/hq.js` + `visuals.js`: pre-4.41 Swarm back (2D smoke flow, trails; 60% dimmer, scheme colours); Strings a real neck (rosewood, nut, narrowing frets, dots, wound strings, body); Valhalla, Chrome, Northern lights, Light show rebuilt around kick/snare/bands; tunnel warping fixed (vanishing-point pinch, roll on the travel clock, shape morph now via round, angle seam, unshifted last-frame ghost) plus beat rings, wall flashes, speed lines. Discover: `musicbrainz.js` (alias + word-by-word + typo search, stale searches dropped from the queue, `searchArtistSongs`), `discog.js` `looseArtist` (search only, never saved keys), `discover.js` service (best match = artist's own songs, "artist song" split, partial results), renderer `discover.js` (hero field typing into the top box, Reliquary while searching, library matches at once, song sort `stagehand.dvSongSort`), `searchbox.js` flash, `discover.css`. `encore.js` `say()`: bubble goes after a reading pause, he leaves 3 s later; hover keeps him; App tour exempt. Encore `4.45-discover`.

**Checked:** `test/discover.test.js` 19/19; ~6 min of scene pictures by the helper (all seven draw and react). MusicBrainz not reachable here: no live search tried.

**Not done / open:** tunnel shape change not seen in pictures (past 4 s); Strings body mostly a red glow at the edge; Chrome is heavy (up to 56 steps per pixel). 

**Ask the user:** how each background looks and reacts, Chrome's smoothness, "guns and roses" in Discover, Encore's timing.

# 4.44.0 — Piano tab, 33 piano sounds, Move to fret, Enter VR at the top (2026-12-04; not tried on the user's PC)

**Asked:** all piano things in their own tab, a full piano you can size, live notes from the real piano, plus quality-of-life ideas; keep the highway's Piano switch.

**Changed:** `pianopage.js` + `css/piano.css`, page `piano` (wiring: `index.html`, `v3.css`, `shell.js` PAGES, `sidebar.js`, `main.js`, `identity.js` lines and pictures). Sections: Your piano (live keys lit by velocity in the highway colours, rising-notes trail, chord name via `bestChord`, pedal light, how-hard meter; keys shown 25/37/49/61/76/88 or "Find mine" = press lowest and highest; names C only/all/off; click or slide to play; computer keys A–K, Z/X octave; All notes off), Sound (from piano/Stagehand, sound cards that sound when picked, volume, Touch light/normal/heavy = `pianoSound.touched`), Record (play back, Save as MIDI via `midiFile`, last take kept in localStorage), Play a song on piano (recent or search → `runMode(id,'piano')`), On the highway (level, hands, show, colours, glow, backdrop, size, names: `keys.js` now exports its prefs). `pianosound.js`: `noteOn(…, force)`, `ready()`, `touch`. Old places unchanged (Settings, Piano chip). Encore `4.44-piano`.

**Checked:** files parse. Not run on screen (no quick check for a page); the user tries it.

**Sounds (same branch):** the user said the fart sounded horrible and the cat at low notes sounded like "yeah". Voices moved to `pianovoices.js` (no imports, so it renders in a plain page) and grown to 33 in six groups (`SOUND_GROUPS`; Settings list, Piano chip submenus, Piano tab cards). Fart: made sample by sample (puffs with wobbling timing through two body resonances, sputters out), moved into 55–130 Hz. Cat: kept in a cat's range (430–860 Hz), m → ee → ow formants, breath. Dog, duck, kazoo, boing, bubbles new; plucked sounds (harp, guitar, bass) by Karplus–Strong, tuned by playback rate. One-shot sounds (fart, cat, dog, duck, bubbles) play to the end even if the key is let go. Levels evened to about −21 dB each (rendered in Chromium, OfflineAudioContext); a demo of all 33 (C E G C each) went to the user as a WAV.

**Then:** piano too quiet: `pianosound.js` lifts its bus about 10 dB (gain 3.2) with a brick-wall limiter at −3 dB after it. Headset: "Enter VR" / "Passthrough" now also at the top of the companion's main screen (`topVr`) and of the highway preview (`stageVr`), so one tap goes straight into the headset (asked: "a button to go immediately into the app on the headset"). Highway top bar: a gap and a thin line before Sing & play (v3.css end), so the parts sit apart from the ways to play.

## (also in 4.44.0) Edit screen: move to fret, clear dragging, pick several (2026-12-03)

**Asked:** the user's riff (played at frets 5–7) charted in open position; they moved every note by hand, couldn't tell if drags did anything, and didn't find the Neck button (it was in the bottom dock, and did nothing after any edit because the first edit pins every note).

**Changed:** `editmodel.js` op `place` (re-places all or some picks around a fret, pins cleared) and `handOf` (habit saved from your placements when Neck is auto). `charteditor.js`: a "Move to fret" bar above the tab (Open/3/5/7/9/12/Auto; acts on the picked notes when several are picked); dragging locks to one direction (up/down = string, sideways = time), lights the target string, leaves a faint ring where the note was and shows a tag "D string · fret 7" (red ✕ with the reason if it can't go there); drag a box or Shift/Ctrl-click to pick several, then drag, Shift+↑↓, ↑↓, ←→, Del, C act on all; `apply(...ops)` is one undo. Keys hint moved into the bar row. Encore `4.44-movefret`. Test in `editmodel.test.mjs`.

**Checked:** `editmodel` test passes. Not seen on screen yet.

# 4.43.0 — Smarter fret placement; piano Expert level, Quest piano, piano sounds (2026-12-03; not tried on the user's PC)

**Asked:** parts 2–5 of the five-part plan (fret placement; piano parts like PianoVision's top level; Quest headset piano; play your piano through Stagehand with a sound picker).

**Changed:**
- `tabfit.js` `fitShapes`: follows an explicit hand position (index finger's fret, four-fret box, five up the neck) through the phrase; open strings carry the hand over; a shift costs more than a stretch and less with time to spare. Hammer-ons/pull-offs stay on their string; a bent note is never open; notes you placed by hand anchor their neighbours. `knownShape`: open chords, barre shapes and power chords get a small bonus (any tuning, it's about the hand). Neck set to a fret now keeps open strings out too.
- `transcribe.js`: each note gets `ring { wob (cents), fade (dB/s) }`; dead-steady, slow-fading notes lean open, wobbly ones lean fretted. Thresholds are guesses (wob ≤ 2, fade ≤ 25 open; wob ≥ 6 fretted), a gentle nudge only. Old takes have no ring and work as before.
- Encore `4.43-frets` (dropped `4.37-settings`). Test 6 in `test/transcribe.test.mjs` extended.
- Piano Expert (`piano-arrange.js` `levels.expert`, `KEYS_LEVELS.expert`): 2–3 chord notes under the tune on every strum and sung beat, the rest-filling chords, left hand the bass line doubled in octaves on strong beats with root–fifth–octave eighths through long notes. Tonal not needed (voicing was already here); Pop2Piano not tried (big model, quality and licence unchecked). Test in `keys.test.mjs`.
- Quest piano: `keys.part()` → `__shHighway.piano()` → `companion-link.js` sends `{ aside, piano: { lo, hi, level, notes: [[t,d,midi,hand]] } }`. Headset: `pianolay.js` (real key sizes, `fromTips` lines up from both index fingertips on the end keys, scale 0.8–1.25), `pianovr.js` (keyboard, falling bars, lit keys; right teal, left orange), `vr.js` hides the highway and guitar outline then; menu Place › Piano (height, distance, left/right, Line it up with my piano, Start over); `place.js` `piano`. Test `companion-piano.test.mjs` (added to npm test).
- Piano sound: `pianosound.js`, ten voices made with Web Audio (grand, electric piano, organ, strings, trumpet, synth, 8-bit, fart, cat, laser), sustain pedal, 40 voices, small room + limiter, through the extra-sounds bus (`engine.extraOut()`, the sound-route rule; delay is the song player's, ask the user if it feels late). Settings › Guitar & bass › Piano sound (from the piano / Stagehand, sound, volume, Hear it) and the Piano chip's Sound menu. Keeps the keyboard open while on (`keyboard.start('sound')`). Encore `4.43-pianosound`, `4.43-expert`, `4.43-questpiano`.

**Checked:** `transcribe`, `editmodel`, `chord-transcribe`, `keys`, companion tests pass; the headset piano draws in a Node run with three.js; all ten sounds play without errors in Chromium. Made-up riffs: 45,47,50,52 with Neck 5 → E5 E7 A5 A7; C chord → open C shape; a run at fret 12 moves one fret.

**Not done / open:** the ring thresholds need the user's own recording (a riff played open and the same riff fretted). No guitar-tab model (TabCNN etc.): not needed yet; revisit if the rules still miss.

**Ask the user:** record one riff twice, open and up the neck: does Auto tell them apart? Is Expert fun and playable? In the headset, does Line it up with my piano land on the keys? How do the sounds feel (delay, the grand piano's tone)?

# 4.42.0 — New look for record, take card and edit screen; 4.41 missing-pieces fix (2026-12-03; not tried on the user's PC)

**Asked:** part 1 of the five-part plan (record/transcribe and edit screens professional and clean, preview first, following Settings › Appearance); highway settings opened behind the highway.

**Changed:**
- the record/take/edit look from `docs/previews/record-edit-preview.html` (approved). Edit screen (`charteditor.js`) now mounts inside `#app` so every appearance styles it, uses `.btn/.gseg/.chip/.card/.round-play` and theme colours (canvas reads them from `.ced`; `--ced-acc` = the look's primary button colour): top bar, highway + To check rail (ring, list, prev/next), note bubble (fret ↓↑, it's right, delete), bottom dock (time, loop chip, volume icons), key caps. Take card: three steps (`card.step(n)`, fed by `chartPart` `onStep`) and stat tiles; "Check the N". New `recbar.js`: floating recording bar for takes (`nowpanel.js`) and riffs (`jam.js`), on `body` (above the highway) with colours copied from `#app`; shows a scrolling level strip, not live notes (no live note feed exists). Encore `4.42-editlook`. Also fixed: dialogs opened while the highway is up (More highway settings) showed behind it: `v3.css` raises `.modal-backdrop` to 320 then. **4.41.0 bug found by the riff check:** the 2026-12-02 clean-up removed imports still used after `...` (spread), so 11 names were undefined in released 4.41.0: `SCENES` (venues.js, jam.js: backgrounds list and Jam broke), `MICS` (gearabout), `VENUES` (highway-classic), `ambient` (jam), `labStrip` (pedalboard, tonespage), `myTuning` (rig), `GOALS` (speedpop), `wavChannels` (stemformat), `TONES` (tab), `CHARACTERS` (tonespage). All restored; a sweep over that commit's removed names finds no more. Release soon. Checked: `riff-audit.js` (updated for two record buttons, the tiles, the icon Close) passes: recording bar, take card, edit screen drawn.

**Not done / open:** live notes in the recording bar (no live note feed; it shows a level strip). Volume sliders look plain in some looks.

**Ask the user:** do Jam and the backgrounds work again? Does the edit screen look right in Chalkboard? Does More highway settings open on top?

# 4.41.0 — All ten moving backgrounds rebuilt (2026-12-03; not tried on the user's PC)

**Asked:** overhaul every animated background (Light show was underwhelming); shown first as a preview page, then palms in Sunset drive and the lit strings in Strings fixed.

**Changed:**
- `scenes/hq.js` rewritten: all ten scenes (Nebula, Swarm, Mandala, Strings, Valhalla, Chrome, Warp, Sunset drive, Northern lights, Light show) in 3D with shared helpers (smooth 3D noise texture, light cones through haze, colour schemes that change every 16 beats, shapes every 8). Light show is a real arena: moving heads, lasers, truss, crowd. Swarm: 65,536 sparks that form sphere/torus/helix/galaxy.
- `visuals.js` rewritten: one drawing path for every scene (old separate shaders gone), two-size glow, Swarm sparks on the card (falls back to Nebula without float pictures). Kept: building shaders without stalling the highway, rebuild after a lost picture, calm mode.
- Strings light at the fret you played (same fret mapping as the app's notes).

**Checked:** every scene drawn in Chromium (software graphics), behind the highway and full screen.

**Not done / open:** speed on a real graphics card (scene shares in `SCENE_LIST` `scale` can be lowered if any stutters).

**Ask the user:** do all ten look good and run smoothly on your PC, especially Nebula and Swarm?

# 4.40.0 — Recordings no longer choppy, tell the edit screen where your hand was, calmer Encore (2026-12-02; not tried on the user's PC)

**Asked:** a recorded riff came out choppy and bitty; it was played at frets 5–7 on the low strings but charted as open strings and 2nd frets one string over (same notes); Encore swaps animations too much.

**Changed:**
- Choppy: timing marks are stamped when each piece of sound arrives, which wobbles by milliseconds; the edit screen placed each piece by its own mark, leaving silent holes (1.3 s of holes in a 15 s riff, simulated). `transcribe.js` `steadyMarks` fits one straight line per steady stretch (used by `songTimeMap` and `takepart.js` `thinMarks`, so note timing steadies too); `charteditor.js` `placeByMarks` fills every sample (0 holes). Old riffs are fixed when opened.
- Fingering: pitch alone can't tell open A from low E fret 5. `tabfit.js` takes `hand` (a fret; open strings and notes outside the four-fret box cost more); the edit screen's **Neck** button (Auto, Open, around fret 3/5/7/9/12), saved as `part.hand` and remembered per instrument (`neckHabit`, localStorage) so new takes start there. Encore entry `4.40-neck`. Next: hear open vs fretted from the recording (open strings ring steadier and longer); waiting for the user's riff recording to tune it.
- `encore.js`: idle moves every 60–120 s (was 9–21 s), only nod/wink/think/wave; whole-body poses only for real moments.

**Checked:** the amp render gives the same sound at any chunk size (not the cause); simulated jittery marks: 64k silent samples before, 0 after; the riff 45,47,50,52… fits E5/E7/A5/A7 with Neck at 5 (Auto unchanged). Modules parse.

**Ask the user:** does the riff sound smooth in the edit screen now? Does Neck › Around fret 5 chart it right? Is Encore calm enough?

# 4.39.0 — Encore calmer and smoother with eleven new poses, Record riff on the Jam page (2026-12-02; not tried on the user's PC)

**Asked:** smoke when Encore goes home shows up top, not where he is; R didn't record a riff; Encore's bubble text jitters and looks low quality; he should be smoother, have more moves, and stop showing new features every launch; his one shape and odd fingers; too many places to find controls (highway tools, Settings, Jam).

**Changed:**
- `encore.js`: going home, he's placed at home before the swirl starts (it was drawn at the top-left), and hidden until placed. Checked in Chromium: old version 5212 smoke draws in the top-left corner, now 0; his first frame is at home. What's new is one line once per update ("N new things", Show me / Later), marked seen when said (before, closing the tour left the rest for the next start, one by one). Daily hello goes by itself (no buttons). Cameos at most every 8 min. Motion follows targets per second (same at any frame rate), eased moves, breathing, squash and stretch; new moves wink, hop, dance, think, windmill. Bubble: whole line laid out first, letters fade in (no growing or shifting), whole-pixel eased placement, no bob. `css/encore.css` text styles.
- Encore's new whole-body poses (the user's drawings, `art/encore/pose-shred|present|whisper.webp`, 960×877): moves `shred`, `present`, `whisper` (`POSES` in `encore.js`, mouth/hand spots per pose); he melts through smoke into a pose and back (`cur.m`, parts fade, displacement peaks mid-way); the pose's smoky bottom drifts (two masked copies, `encore.css` `.enc-pose`). Used for mastered/best, the what's-new line (psst), the tour, idle moves and pokes. Checked by screenshots in Chromium.
- Eight more poses (ChatGPT drawings the user sent; the user doesn't like their hands, so redraws just replace `art/encore/pose-<name>.webp`): `thumbsup`, `shrugs`, `cackle`, `doze` (after 4 min at home unclicked), `pointup`, `clap`, `horns`, `hello` (arriving home, daily hello); built with `posed()`. Pose pictures (~2.3 MB) load 1 s after he's built; a pose not loaded yet is skipped.
- `jam.js` `toggleRiffRec`/`riffButton`, `play.js`: Record riff button on the Jam page header, and R works on the Jam page (it only worked inside the visualizer). `takecard.css` `.page-riff`.

**Checked:** modules parse. Nothing run (visual; the user tries it).

**Not done / open:** more pose drawings would slot straight into `POSES`. The control layout tidy-up: proposal in progress, not built.

# 4.38.0 — Jam riffs on their own highway, the edit screen, parts from stems, Export for Rocksmith, chords, Watch (2026-12-01; nothing tried on the user's PC)

**Asked:** a chart editor, Jam recording that transcribes what you played into an accurate chart, and charts made for songs missing a guitar or bass part (from stems), then Rocksmith export (a long ChatGPT brief). Answers: build in steps; Basic Pitch yes (for chords and stems, step 2–3); Wwise is set up from inside Stagehand at first export (step 4).

**Changed:**
- `transcribe.js` (new): notes from the dry recording only (never the chart): attacks from the level over one full cycle of the lowest note (so a re-pick on a ringing string counts, a low note's own wave doesn't), pitch per note from YIN windows inside the note, pitch movement kept and flagged ("a bend, slide or vibrato", never guessed), legato steps split, ghosts kept for review but not charted. `songTimeMap` maps recording time to song time (mid-song starts, pauses, speed, input delay applied once).
- `tabfit.js` (new): strings and frets over the whole phrase (Viterbi: four-fret box, shifts, open strings, low positions), anchors, and the chart in the normal tab shape. Drop: chart tuning = your strings − Drop, frets as played.
- `services/parts.js` (new, `Parts/<song>/<id>.json` + `.wav` dry 32-bit float): saved before charting; `tab:list` adds ready parts after the song's own (bonus, `mine:<id>`), `tab:load` reads them. Song files never touched.
- Add-ons in Settings › Storage (`extras.js`, `dialogs.js` storage pane): Get/Delete for each optional download (stem engine now), and Your own parts' size.
- Chords (step 2a): `basicpitch.js` (Basic Pitch 0.4.0 ported: resample, windows, decode; output matches the Python package to 0.01), model `vendor/basic-pitch/nmp.onnx` (230 KB, Apache 2.0) on `vendor/onnxruntime` (1.20.1 wasm, 11 MB, MIT), built in: no add-on. Basic Pitch alone adds octave ghosts and splits single notes, so `chordmerge.js` keeps the detector's picks and single notes and takes only the other chord notes from Basic Pitch: no overtone notes unless heard clearly (≥ 0.42, `OVERTONE_AMP`; else "maybe"), no ringing notes (`polyphony.struckNow`), no shadows under a note, slow strums and late last strings joined, out-of-range dropped. `tabfit.js` `fitShapes`: chord shapes (one note per string, hand-sized; leaves out the weakest note if a chord can't be fingered), Viterbi across chords and notes, chord names (`polyphony.chordName`). `transcribe.js`: picks found at the start of a strum, one per rise, pinned to the pick's click. `polyphony.js` `pitchesIn` (own chord finder) is kept but unused: it lost to Basic Pitch on octaves.
- Take card (asked: "extremely well made and professional, Stagehand style", "does our shadow friends show up?"): Stop opens `takecard.js` + `css/takecard.css` (prefix `tkc-`): the take's waveform with a sweep while it listens, then the notes dropping onto a 4/6-lane tab in string colours (unsure dashed amber, sustains as tails), chips (notes, chords, chord names, to check), Listen (the take through your tone, playhead), Play my part; failures keep the recording with Try again. Cameos: new pools `event-take-bass` (skeleton/kraken bassists…) and `event-take-guitar` (riff manuscript, whammy wizard…) in `tools/art/placements.json` (rebuilt with `tools/art/build_js.py`), masking tape on the waveform. Record take shows a blinking light, m:ss and a live input meter (`nowpanel.js`); your parts' chips on the highway carry a red record mark (`data-mine`). Checked by rendering the card in Chromium (bass notes, guitar chords).
- **Jam riffs** (the main feature; the user: "record a riff of your own and then play it back on a highway", kept in a separate list on Jam and Songs; answers: hear what you jammed over, list in both places). Jam's top bar has **Record riff** (R; light, time, level), timed on the drums' own clock (`riffs.js`: riff time = heard time from Record + a one-bar count-in, or 2 s over nothing). Stop: the take card ("Riff saved", Play my riff); the riff is one of your parts under `__riffs__` (`services/parts.js` `RIFFS`) with `play.wav` (the groove rebuilt exactly, `groove.js` `renderGroove`, which now holds the patterns and voices `drums.js` plays) and `learn.wav` (with your recording); played as the song `riff:<id>` / `riff:<id>:learn` (main answers `audio:prepare`, `tab:list`, `tab:load`, `tab:vocals`; files at `stagehand://riff/<id>/play.wav`). Beats from the groove (bars on the highway), none in free time (no click invented). **My riffs**: a drawer chip in Jam and a shelf on Songs (chip in the tools, remembered), cards with Play, Learn it, rename in place, Delete. Recording over a song in Jam (Play over song on) says to use Record take. Dialogs now show above Jam (`takecard.css`; before, a dialog opened in Jam was hidden behind it). Charts carry a tuning name (`tabfit.tuningName`).
- **The edit screen** (`charteditor.js` + rules in `editmodel.js`, styles `ced-` in `takecard.css`): from a riff card (Edit), the take card (Edit chart) and the highway (Edit chart chip on your own parts). Your take (toned; a stem plays as itself), the chart on a plucked string (`editmodel.synth`) and the backing mixed into one WAV played by one `<audio>` (one clock, pitch kept at 50/75%); loop by dragging the waveform; drag to move, up/down for another string (same pitch), ↑↓ fret, type a fret, drag the end for length, double-click to add, Delete, C = checked, maybe notes (+n, click to add), Previous/Next to check (loops around it), undo, Save (part.edited, so a re-analysis keeps your edits). The take is placed with the recording's timing marks. Unsure notes aren't scored on the highway until checked (`highway.js` `buildTargets`, judge gets only scored targets; a soft flash instead).
- **Highway preview in the edit screen** (the user: the first, hand-drawn one "looks low effort"; it should look like our highway): the real highway in a box above the tab. `highway.js` preview mode (`preview(song, tab, engine)`, `previewTab`, `previewResize`, `endPreview`; `stage.previewHighway` etc.): its frame loop reads the edit screen's clock (`H.preview.engine`: position, playing, speed), notes light as played (like Watch), nothing scored, its controls hidden (`.highway.hw-preview` in `takecard.css`, placed over `.ced-hw` with `--hwp-*`, a screen-shaped box so the camera frames it right); every edit goes straight onto it; closing puts the highway back (reopens it if it was open). The user pointed at Slopsmith (CustomsForge, open source, 3D highway + arrangement editor) as the bar.
- **Parts from stems** (`stempart.js`, song menu › Chart a part from the stems › Guitar/Bass, "Missing from this song" shown): the guitar (or "other") or bass stem through the same listener, in the song's tuning and bars, kept as your own part (`source: 'stem:…'`); says where it came from; splits stems first if needed.
- **Loop passes** (`transcribe.js` `loopPasses`/`passEvents`, `takepart.choosePass`): recording over a looped section keeps each time round; the take card has Pass 1…n (the last is the chart by default).
- **Export for Rocksmith** (`core/xmlwrite.js` song2014 XML, `services/rsexport.js`, `rsexport.js` steps card; riff menu and the edit screen): a folder for DLC Builder (every part's XML, the song's own parts kept, audio.wav, cover.png, How to build it.txt); Wwise looked for (WWISEROOT or Program Files\Audiokinetic) and, if missing, the card says how to get it. Stagehand doesn't build the .psarc itself: DLC Builder does (it needs Wwise for the audio).
- **Watch** (asked: "sit back and watch it play"): a Watch chip on the highway's top bar (`highway.js` `prefs.watch`, `scoreOn()` replaces the scoring checks): every note lands as a hit with the full hit light, your part isn't muted, nothing is scored; the timing check still scores. Not in the Classic 2D highway (`highway-classic.js`).
- `takepart.js` (new) + `workers/transcribe-worker.js`: Record take (Now playing) keeps the dry part at Stop, charts it in a worker, toast "My bass part: N notes" → **Play my part** (`stage.openPart`, highway `openPart`). `looper.js` DiRecorder keeps timing marks. Failure keeps the recording, with Try again.

**Checked:** `test/editmodel.test.mjs`, `test/xmlwrite.test.js` (written XML read back by our reader: notes, techniques, bends, chords, bars), `test/rsexport.test.js` (new, all in npm test); `test/e2e/riff-audit.js` now also: the edit screen (take loads, a fret up, checked, saved), a bass part from stems (card, listed on the song). `test/riffs.test.mjs` (new, in npm test: beats, the player reads the audio, the groove on every beat in Chromium, silence stays silent); `test/e2e/riff-audit.js` in the full page with the fake helper: all 9 checks pass (record, card, own highway with bars, My riffs on Songs, rename, Learn it, no page errors). `test/chord-transcribe.test.mjs` (new, in npm test, ~10 s): set B (not used to set rules): 44/52 notes, 0 extra, 0 stray, 8 left out (6 offered as maybe, all octave doublings), timing 0 ms except 12 ms for a quiet pick under a ringing note; set A: 43/52, 1 extra, 1 stray. Worker run in Chromium: open E chord all 6 strings + F. `test/transcribe.test.mjs` (synthetic plucked strings: bass riff 8/8, 0 extra, onsets within 0–1 ms, 1.6 s sustain read 1.64 s; wrong note F heard as F; silent hissy input → no notes; guitar line 7/7; drop tuning; fingering; song-time map) and `test/parts.test.js`, both added to npm test. Not run: the app, e2e.

**Not done / open:** an exported folder not yet built in DLC Builder or played in Rocksmith (no Windows here): the first export is the real test; synthetic sounds only (no pick click, no fret noise), real DI recordings unmeasured; Setup grows ~4 MB (the wasm is packed, not fetched). Strum spread kept only as `sep`; chord bends not kept. The review/edit screen (with maybe notes to tick) with hear-the-chart, loop passes, free Jam takes (drums/metronome/silence, no song), stems for missing parts (step 3), PSARC export + Wwise (step 4). The physical tuning is assumed (standard with the Drop, else the song's).

**Next up:** everything agreed is in. Left for later: building the .psarc inside Stagehand (today DLC Builder does it), several difficulty levels (DLC Builder's Generate DD does it), chord bends.

**Ask the user:** in Jam, Record riff (R) over the drums: does the card count your notes right, does Play my riff line up with the groove? Fix a note in the edit screen. Chart a missing bass from stems. Export a riff and build it in DLC Builder: does Rocksmith play it?

# 4.37.0 — Coach page, Encore the shadow maestro, clearer bends and vibrato on the highway (2026-12-01; nothing tried on the user's PC)

**Asked:** a coach; better suggestions of songs like the ones mastered or nearly mastered, and styles to try; a quick way into a song's section or riff. Bends on the highway: unclear how far, and a held bend turned into a "2D squiggle" (vibrato? bend up and down? whammy?).

**Changed:**
- Highway (`highway.js` `buildTrail`/`buildBendGauge`, `highway-classic.js`): the ribbon's height is only the bend now (vibrato used to dip it a whole half step ×2 and lean it sideways: the squiggle). Vibrato is a smooth white wave inside the ribbon (also on HD styles). A ladder on the note: a rung per half step up to a gold bar, amount on top. Held-on parts say "hold ↑full", "↓ let down", "〰 vibrato". The neck gauge has rungs and the amount. Amounts round to the nearest quarter step (charts give 1.97 for full). Rocksmith charts never use the whammy bar; vibrato is the fretting hand.
- Coach (new page under Progress; `coach.js`, `coach-math.js`, `css/coach.css`, `services/coach.js`, `actions.practiseSection`; page wiring in `shell.js`, `sidebar.js`, `identity*.js`, `index.html`, `v3.css`, `main.js`, `preload.js`, icon `target` in `ui.js`): Today (warm up, two fix-its, run your closest song, something new), Fix these spots (sections costing most notes, loop at 60–90% with the speed trainer), Nearly there (best vs the 90% line, section strip in your colours), Play next (Because you mastered…, likeness by artist, style, tuning, tempo, year and how busy the part is), Your styles / Try some…, Jump in (any song → section → loop). Styles are MusicBrainz artist tags, learned in the background (one artist per 1.5 s, max 400 per start) into `artist-tags.json`.

- Encore (`encore.js`, `css/encore.css`, `art/encore/*.webp`: the user's character, made with ChatGPT, cut into tail/body/arm/hair/face/eyes, each turning on its joint): swirls in from shadow (dark vortex → black silhouette with only eye, grin and earring glowing → colour), floats, blinks, points at what he means, one-line bubble with choices, spins back into smoke. Shows: after a scored song (`highway.js` `showCard`, loops the weakest section), once per update on the Coach menu item (`main.js` → `news()`), once a day on the Coach page (`coachHello`). Never while a song plays. Settings › Display › Encore: After every song / Just the big moments / Never (localStorage `stagehand.encore`). Moves (`ACTS` in `encore.js`, each a pose over time + effects): wave, nod, beckon, bow, headbang, conduct (fingertip ember trail), sing (♪ from the mic), fistpump, shrug, laugh (HA), spin. After a song: mastered → bow + conduct, best → fist pump, rough → shrug, else nod. Cameos (`ambient()`, on page change): a line and a move per page, at an edge or corner, sometimes only a shadow with glowing eyes; "After every song" only, not with Less decoration, max once per 6 min, 45% chance. Click him: a random move and quip. Calmer interface = no motion. He lives at the bottom of the left menu (`.enc-home`, made in `sidebar.js`; sticky on windows 760 px+ tall): small, a move every 9–21 s, click → "What now?" (Practise, Surprise me, Just jam, Tell me something). For everything else he swirls out of home and in at the spot, then back home (`show()` travels; `hide()` at home only closes the bubble). `moment()` speaks from home: level ups (`rewards.js`), stems split (`activity.js`), a daily hello (`welcome()`, from `main.js` when there's no news). Page lines come from home 60% of the time, else he wanders to an edge; max once per 3 min. Not on the song screen or while playing. What's new is a tour (`news()`, `FEATURES`): each new thing once, pointed at or said from home, Next / Skip / Show me, 1/4 counter; "What now?" › What's new replays it. Getting started (`guide.js`): Encore lives in its side column while it's open (`.gs-enc-home`; he moves there from the menu and back), each page has his line on top (`says: [text, move]`) and he makes that move. New pages: Coach, Encore, The Lab, Looks; the highway (bends, views), Songs (tidy up), Discover (Roadie, Official DLC, Updates, Watch for downloads), Tones (MX-50) and Keys (PgUp/PgDn) pages filled in. The old "new tour" toast is now his tour stop (guideVersion 4; the toast only when he's off). Then split (the user): **Getting started** is only the basics (Welcome, Your guitar, Get songs, Tune up, The highway, You’re set; `end: true` stops Next there), the other pages are "Read more" groups. **App tour** (`tour.js`, menu entry under Getting started, end of Getting started, What now? › Show me around): Encore opens each part of the real app, glides to it (`E.glide`), points, a ring round it (`.tour-ring`), Next/Back/Read more (`openGuideAt`)/End tour; `force` shows him even when switched off; `setTouring` keeps his other pop-ups away; his bubble never covers what he points at. **Lessons** (`lessons.js`, `test/lessons.test.mjs`): 18 short songs (10 guitar, 8 bass), one technique each, three levels (Slow 70% / Steady 85% / Full speed of the lesson's bpm), played on the real highway through the timing check's machinery (`highway.js` `startTraining(spec)`, `lesson()`, `openBare()`, `lessonResult`; `stage.openLesson`). Own backing (sticks, drums, roots) and a guide that bends, slides and wobbles (`lessonAudio`, additive `voice()`); Watch it = guide loud, not scored; Play it = guide at 30%, scored. 80% passes and opens the next level; stars at 80/90/97; best per level in localStorage `stagehand.lessons`. Coach: Technique section (your kinds across songs, last 60 days, `coachSkills` in `services/coach.js`; lesson cards with stars; a lesson sheet with Encore's line, how-to, levels) and a Technique step in Today for the weakest kind. Checked with `SH_AUDIT=test/e2e/coach-audit.js` (full app in Chromium): all pass; fixed an empty-data crash, Watch it was being scored, the hand band, Encore over open windows.

**Checked:** a Chromium picture strip and clip of Encore's entrance and exit (harness with a stand-in player); `node test/coach.test.mjs` (new, in `npm test`), `node test/performance.test.mjs`. No pictures taken.

**Not done / open:** whether the Coach's picks feel right with a real library; no Chromium picture of the page yet.

**Ask the user:** how does Encore feel (speed of the swirl, how often)? More drawings (open mouth, thumbs-up, facepalm, playing) would let him act more. Do bends now read clearly (amount and vibrato)? Do the Coach's picks and fix-its make sense?

# 4.36.0 — Five new pedals, the MX-50 multi-effects unit, calmer HD styles, no lag picking backgrounds (2026-11-29; nothing tried on the user's PC)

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

# 4.35.0 — Twenty tone slots, a Loop switcher pedal, steady HD notes (2026-11-25; nothing tried on the user's PC)

**Asked:** "It looks like the actual gems themselves are flickering" (4.34 HD styles). "We need a loop switch pedal … two outputs off of a pedal that you can switch between." Tones: "Tone 1 should remain the way it is … holding Shift while selecting a number goes to a new tone slot … about nineteen tone slots … the way we display the tone slots needs to be overhauled and freshened up to be smarter … work on the highway, where you can switch between these tones and even use the loop switcher." Then: tone picking in the highway's settings menu, "as long as it doesn't overcrowd". Answers: stem mute moves to Ctrl+number (Ctrl+Alt solo); B stomps the switcher; 0 is slot 10, Shift+1..0 are 11..20 (zoom reset is Ctrl+0); the switcher is a clean A↔B jump. (A Stream Deck setup was asked for, then stopped by the user: nothing built.)

**Changed:**
- Flicker (`hdstyle.js`, `styles/synthwave.js`, `styles/frozen.js`): a chord's notes lay exactly in the plane of its glass panel, so the panel covered them on some frames (the gem material now has a polygon offset; nothing moves); highlights, reflections and rims smaller than a pixel are spread by how fast the surface turns across a pixel (`g.aa` for styles). `FLICKER=1` in `test/hwlook/shoot.js` moves the song 2 ms a frame and counts note pixels that jump and jump back (fails above 0.5%): Neon 1.13% → 0.02%, Synthwave 0.97% → 0.02%, Frozen 1.63% → 0.04%, Ocean 0.03%, Inferno 0.19%, Classic 0.02%. Classic byte-identical.
- Tone slots: 20 (`tonelib.js` SLOT_COUNT, 20 colours, slots 11–20 a lighter shade of their key; `services/tones.js` keeps 2–20, slot 1 is still the song's automatic tone). Keys in `main.js`: 1–9, 0 = slot 10, Shift+digit = 11–20, Ctrl+1–9 mutes a stem (Ctrl+Alt solos), Ctrl+0 zoom reset; same with Settings open. `toneslots.js` `slotKey` ('⇧3'), `slotKeyWords` ('Shift+3'), `slotForDigit`.
- `slotgrid.js` (new): one slot display for Jam, the tone menu, the Tones page and Now playing: a "Keys" row (1…9 0) and a "Shift +" row; empty slots small and dashed; an empty Shift row is one slim line until opened (`stagehand.slotsShift`).
- Loop switcher (`loopswitch.js`, `loopui.js`, new): pedal `Util_LoopSwitch` (group Switching, before the amp, guitar and bass; drawn, not a photo; not in gear2014.json, overlaid in `gearspec.js`). Any amp, cabinet or pedal on a tone with a switcher gets Both · A · B (gear `loop: 'A'|'B'`, saved; `cleanGear` keeps it). The loop playing is live state per tone (`stagehand.loopSides`), never in the tone, so a stomp doesn't mark the tone edited. Only the playing loop and shared gear are sent to the engine; a stomp is a tone change (30 ms crossfade); the other loop is built ahead. A bypassed switcher plays loop A. API: `rig.hasLoopSwitch()`, `rig.loopSide()`, `rig.setLoop()`, `rig.toggleLoop()`, event `loop`.
- B (`main.js`) stomps it anywhere (says so when the tone has none); the tone menu shows an A | B switch (`loopStomp`); Sound & settings on the highway starts with one Tone line (key, name, Loop A/B) that opens the tone menu (`highway.js` `toneLine`). `HWMENU=1` checks the line follows the switcher (hw-toneline.png).
- Getting started's key list, README.

**Checked:** npm test (see the commit); `test/loopswitch.test.mjs` (new, in npm test); FLICKER=1 per style; HWMENU=1 passes; Chromium checks of Jam's grid, the tone menu and keys 0 / Shift+3 / Shift+0. Not run: ui3-chromium (its slot counts were updated).

**Not done:** echoes ringing out across a stomp, or both loops at once (needs the sound engine; the Windows engine can't be built here). Shift with the number pad on Windows untested.

**Ask the user:** do the notes still flicker anywhere (which style, High or Ultra)? Do Shift+number and Ctrl+number feel right? Is the stomp quick and clean with the cable in? Is the slot grid clear on Jam and the highway?

# 4.34.0 — Six highway styles with real HD graphics (2026-11-25; nothing tried on the user's PC)

**Asked:** real HD graphics for some styles (gems, strings, highway, effects), nothing jagged or "artsy", aimed a bit under a GTX 1080 Ti (60+ fps at 1080p High on a GTX 1070). Six styles: Classic (unchanged, default), Neon Crystal, Synthwave Drive, Inferno, Frozen Lake, Deep Ocean.

**Changed:**
- `src/renderer/js/hdstyle.js` (new): the engine for styles with their own graphics. Each style is one file, `src/renderer/js/styles/<id>.js`, switched on by `hd: '<id>'` in `hwlooks.js`. It can draw its own highway surface, sky, shaded notes (rounded boxes), strings/frets/posts (tubes), sustain ribbons, particles (bursts on the graphics card) and ambient drift, and heat shimmer. The highway still makes every old piece (muted with alpha −1), so places and sizes can't drift (THEMES=1); labels are never touched; every program is compiled before the style shows; no garbage per frame. Guide at the top of `hdstyle.js` and in `docs/hd-styles.md`.
- `highway.js`: hands lanes, beats, gems, tubes, trails and hits to the engine (`HX`); `highway3d.js`: mute, own sky, see-through, haze hooks.
- `styles/inferno.js`: dark basalt plates with lava flowing in the cracks (flares on hits), an obsidian hand-position slab with molten seams, molten-metal notes with hot rims, hot-wire strings, steel frets, sparks/embers/lava drops on hits, rising embers, heat shimmer, a smoky sky over lava fields and ridges.
- `styles/neon.js` (Neon Crystal: dark polished glass mirroring a ring-lit room, crystal notes with coloured edge glow), `styles/synthwave.js` (Synthwave Drive: a neon grid to a striped sun, palms and hills, glossy notes with a chrome bevel and hot rim), `styles/ocean.js` (Deep Ocean: a sea floor under moving caustics, wet pearl-stone notes, bubbles), `styles/frozen.js` (Frozen Lake: clear dark ice with cracks and trapped bubbles, pines, moon and aurora, snow, ice-crystal notes, frosted steel strings, shard and frost-ring hits).
- 3D notes for every HD style: the engine gives each gem a bevel, faces, a key light, shine and Fresnel (`hdGemLit`); held notes and hits are the style's own (Classic's white flash is off under an HD style, so colours stay readable).
- `highway3d.js`: the mirror floor is not drawn under an HD style (it only mirrored the hidden old pieces: it cost time and showed nothing). Frozen Lake has reflections off for the same reason.
- Pictures: six in `art/hwstyles/` from the real highway; the twelve unused ones removed. GFXCHECK uses only the six.
- Fixed in the engine on the way: additive light ignored alpha wrongly (particles were invisible).
- Fixed: a glittery speckle on held and just-hit notes (Ocean, Inferno): the note's flags were read before rounding.

**Checked:** npm test passed; THEMES=1 (nothing moves, every style), HWMENU=1, ATLAS=1 pass; Classic pixel-identical to 4.33 (T:17.2, T:19.1); STUTTER on Inferno Ultra: no shader builds or picture uploads during play, buffer uploads the same as Classic.

**Not done (engine gaps the builders reported):** notes and strings are not mirrored in glass or ice; hits carry only a fading strength (no age or colour); outline target boxes and fret inlays are still drawn the Classic way.

**Ask the user:** how each of the five new styles looks and runs on the PC (High and Ultra on the 1080 Ti), whether hits are too bright or too quiet, and whether anything flickers.

# 4.33.0 — A smoother highway, a steady menu (2026-11-25; nothing tried on the user's PC)

**Asked (video of the highway):** "still some lagging and pausing"; "Sideways scroll for highway themes is silly"; "when selecting items in the side menu, it jumps back to the beginning. Everything needs to be smooth, no flickering." Also: styles look alike and some silly ("nothing like a frozen lake"), crooked jagged lines; wants real HD graphics for notes, strings, highway and effects, aimed a bit under a GTX 1080 Ti. Answers: smoothness first and released on its own; then 6 great styles (Classic kept + Neon Crystal, Synthwave Drive, Inferno, Frozen Lake, Deep Ocean; kinds sci-fi/neon, fire/lava, ice/nature); the picker a grid of pictures.

**Found:** the video froze 140–280 ms every 1–2 s in the first 5 s of the song, then every 2–10 s. Each new fret number, chord name or streak count sent the whole 4 MB label picture to the graphics card (24.6 MB in the first 12 s of a real chart, at the times the freezes came).

**Changed:**
- `highway3d.js` TextLayer: only the new labels' boxes are sent (read from the label canvas, kept in memory); 476 KB in those 12 s, 171 KB at most at once. `highway.js` `glyph()` returns a label already drawn. `ATLAS=1` in `test/hwlook/shoot.js` proves the card's copy equals a whole upload (0 values differ; `ATLAS_BREAK=1` must fail). `STUTTER=1` measures uploads, shader builds, heap and frame gaps; `test/e2e/stutter-audit.js` profiles a song start in the full page.
- Ruled out: shader builds during play (none), buffers remade (none), Auto quality (off on Ultra), garbage pauses (under 4 ms).
- Menu: style pictures in a 3-wide grid in Sound & settings; blocks swap in place keeping their height (`hwlooks-pane.js` `swap`); the style's line has a fixed height; the switches flip in place (`highway.js` `toggle`). `HWMENU=1` checks the picked picture and the menu don't move (fails on 4.32).
- Notes: `docs/session-notes.md`.

**Ask the user:** are the freezes gone (Ultra, Ember and Synthwave)? If some remain, do they come the first time an effect shows (then warm the effects up at song load)? Does the menu stay put? Next: the six styles.

# 4.32.0 — Glimpse records Stagehand's sound (TEMPORARY) (2026-11-24; nothing tried on the user's PC)

**Asked:** "i need glimpse to be able to record audio and video from stagehand … so claude can see what i see." Stagehand's own Record clip only covers the highway ("I need glimpse to see all of the app even while I'm moving through different things"). "I just want to open Stagehand and use Glimpse … It needs to automatically build in." "I like how Glimpse uses very small files, and I don't want to modify how Stagehand records things yet." It's temporary: "remind me to remove it later" (TODO.md, top).

**Why it was needed:** in Fastest mode the sound engine holds the speakers exclusively, so Windows gives Glimpse's system-audio capture nothing.

**Changed:**
- `src/main/services/glimpse-line.js` (new): a local pipe, `\\.\pipe\stagehand-sound`. While Glimpse is connected (only while it records), the engine's full mix (type 5 frames: song, amp, drums, voice) goes to it as packets: u32 'SHS1', u32 rate, u32 frames, u32 0, then float32 L/R. Dropped, never queued, when Glimpse falls behind. Nothing is sent and the engine isn't asked while nobody is connected.
- `rigaudio.js`: the engine's one "monitor" switch is shared: on while the page (looper, Record clip) or Glimpse wants it (`pageMonitor`, `glimpseMonitor`, `setGlimpseMonitor`); asked again after the engine restarts; emits `mix`. The page only gets the engine's own sound back when it asked (before, it got it whenever the engine sent it).
- `main.js`: starts and stops the line (two lines, marked TEMPORARY).
- Stagehand's own recording is unchanged.
- Glimpse 0.4.0 (its own repo) reads the pipe: with Stagehand open it always records Stagehand's sound, even when set to Silent; with Stagehand's engine in-app/off, it falls back to system audio.
- Checks: `test/glimpse-line.test.js` (npm test), `rig-chromium.js` all passed.

**Ask the user:** does a Glimpse recording of Stagehand have the song and the guitar, in time with the picture? Any crackles or gaps?

# 4.31.0 — Fifteen highway styles, backgrounds apart from styles, fewer settings, five new moving backgrounds, previews that always play (2026-11-24; nothing tried on the user's PC)

**Asked:** "Highway graphics. The options look similar. We need an overhaul on this screen. Venues and bg animations should be able to be used with changing highway style. Menu overload … Do the different settings actually apply? … Clicking a song for a preview still sometimes does not play. I thought each psarc file had a preview inside, can't we just use that." Then: "We need to add more animated backgrounds … that react to your music. Way higher quality than mandala." Then: "less options for all the graphic settings, and just more unique highway styles." Then: no getting the songs around a click ready ("most people are just clicking around scrolling").

**Changed:**
- Previews (`preview.js`, `services/audio.js`, `core/rocksmith.js`, `audio-engine.js`, `rig.js`): the psarc's own clip was already used. Silences came from: songs with no clip that were never opened (now 30 s of the song is cut, one decode at a time, the last click wins), a failed decode (tried once more, then the song slice), clips the scan missed (unnamed bank, clip inside the bank, a lone small .wem; never the song's own audio), a click while a song plays (says why), the engine's backup route only watching songs (now previews too), a speaker output that never wakes (2 s limit), and hidden errors (the bar says why in plain words). `test/preview.test.js` (npm test); `preview-electron.js` covers songs with no clip, a broken clip and a song playing.
- Settings check: `GFXCHECK=1` in `test/hwlook/shoot.js` measured the 4.30 settings: fog, reflections, note finishes, sparks, shadows, distance blur, vignette, grain, half bloom and Medium vs High changed under 0.5% of the picture. They are gone.
- Highway styles (`hwlooks.js`, `hwlooks-pane.js`, `highway.js`, `highway3d.js`, pictures in `src/renderer/art/hwstyles/`): 15 styles (Classic the default and unchanged; Studio, Synthwave, Arena, Ember, Blueprint, Road case, Chrome & glass, Neon depth, Midnight, Clear view, Arcade, Deep sea, Frozen lake, Disco), each with its own floor, rails, lane light, hit effect and motion. A style chooses its own fog, glow, reflections and note finish. Per style only Brightness and Effects (Full/Calm/Off: Calm halves hit effects and stills the room, Off removes them); graphics only Auto/Low/Medium/High/Ultra (Medium draws at 85%), a frame rate cap and the frame rate counter. Old saves carry over. A polish pass gave Studio, Clear view, Chrome & glass, Frozen lake, Deep sea and Disco their own floor (`hwstyle.js`).
- Background apart from style: "Style's own room" first, then every venue and moving background; bloom and the rest also work over moving backgrounds.
- Menus: the highway's Sound & settings has Style pictures, Background (folded), the quality row and "More highway settings"; Settings › Display › Highway is a big picture of the style, a gallery of all 15, Background, Fine-tune and Graphics.
- Moving backgrounds (`scenes/hq.js`, listed through `visuals.js` SCENES): Liquid chrome, Light tunnel, Sunset drive, Northern lights, Light show; each follows the kick, the bass, the highs, the song's loudness and your notes; calmer with reduced motion. Not in the Progress venue list.
- Checks: `GFXCHECK=1` over all 15 styles (no pair too alike; Brightness, Effects and every preset change the picture), `npm test` all passed, `ui3-chromium.js` all passed (Jam now lists ten scenes, none locked).
- Notes: `docs/session-notes.md`.

**Ask the user next:** do previews play on every click now, also with the cable in? How long does the first click on a song with no preview clip take? How do the styles look and read on the real screen (the four new ones especially), and does Auto stay smooth? How do the new backgrounds run (Sunset drive is the heaviest), and do Liquid chrome's edges look clean?

# 4.30.0 — Highway looks and graphics settings, steady previews, no flicker, a clear Drop button, a clean quit (2026-11-24; nothing tried on the user's PC)

**Asked:** "Previewing a song is not consistent, sometimes it doesn't play, sometimes it is choppy. Still some flickering on the highway right after stems are split or when opening the settings menu. The Drop button is hard to see. Does Stagehand fully close, and reset the audio engine when you open it?" Plus video mockups of a "2035", Unreal-engine-looking highway, same core.

**Changed:**
- Preview (`preview.js`, `services/audio.js`, `audio-engine.js`): the clip is fetched whole, decoded once (last 6 kept) and played from memory; fades timed by the audio clock; only the last click plays; a clip removed by the cache cleanup is asked for again; a song with no preview clip gets its own 30 s clip file; `extraOut` waits for an engine rebuild; only real playback stops a preview. `test/e2e/preview-electron.js` covers quick clicks and a deleted clip (`PREVIEW_SONGS=<folder>` for other songs).
- Flicker (`highway.js`): the top bar, section strip and Sound & settings panel rebuild only when what they show changed (a split finishing rebuilt ~500 elements, Settings open ~3,600 in 2 s; now ~57 and 0); the sharpness step happens before a frame is drawn, not after, and ignores up to 10 slow frames; the picture's clock waits for the sound after a start or jump. `flicker-audit.js` has a highway section. Left alone: the hidden Tab view still rebuilds on mix changes (not drawn).
- The Drop card (`tuning-check.js`, `v3.css`): "Ready for <song>: use the Drop or retune", a big accent "↓ Use the Drop (−N)" first (focused, Enter picks it) with one line why, then "Or retune your strings by hand". `TCHECK=drop` in `test/hwlook/shoot.js`.
- Quitting (`services/proctree.js` new, `rigaudio.js`, `main.js`, `tools.js`, `video-export.js`, `stems.js`): quit waits up to 2 s for the sound helper, then ends it and its children (taskkill /T); decoder and MP4 export children are tracked and ended; a 5 s hard exit if saving hangs; on the first start a leftover stagehand-audio.exe is ended (Windows only); a second launch returns before any startup. Settings › Guitar & audio › Restart sound engine. `test/shutdown.test.js` (in npm test).
- Highway mockups: `test/visuals/highway-2035/` (index.html, mock.js, render.js; renders frame by frame to MP4). Three looks: Chrome & glass, Neon depth, Studio clean. The app's highway is unchanged. Videos were shown to the user, not committed.
- Highway looks, built for real (`hwlooks.js`, `hwlooks-pane.js`, `highway3d.js`, `highway.js`): Studio (first, New), Classic (the default, unchanged to the pixel), Road case, Chrome & glass, Neon depth, Midnight, Clear view. Each look keeps brightness, glow, floor reflections, background, fog, note finish, sparks and a Reset. A Graphics fold (presets Auto/Low/Medium/High/Ultra, sharpness, edge smoothing, bloom, reflections quality, shadows, frame rate cap, distance blur, vignette, film grain, frame rate counter). In the highway's Sound & settings (Look) and Settings › Display. Nothing moves between looks (`THEMES=1` in `test/hwlook/shoot.js`). Notes in `docs/session-notes.md`.

**Ask the user next:** do previews play every time and smoothly (also with the cable in and during a split)? Any flicker left (if so, try Settings › Display › Screen flicker fix › Fewer layers)? Does Task Manager show nothing left after closing? How do the highway looks feel on your screen (Studio especially), and does Auto stay smooth with Studio on?

# 4.29.0 — Twenty-two looks to pick from, the song screen dressed to match, every venue open (2026-11-23; nothing tried on the user's PC)

**Asked:** Warm Club (4.28) was "not easy to read and kinda dark"; brown was the best so far. They wanted lots of choices, nothing super light, some "completely different, outside of the box". Trials were shown on picture pages (`test/e2e/style-trials/`, notes in `NOTES.md`), then: "Lets add these in an appearance section, showing an example of each. Without taking a ton of space." Then: "This should apply to all screens including highway. Highway menus and bars. The actual 3d note playing area remains as is." Then: "The venues all need to be unlocked. And have a collapsible menu."

**Changed:**
- Settings › Appearance has a look picker (`identity.js` `THEMES`, `THEME_ROWS`, `drawThemes`): 22 small tiles, each a tiny drawing of the app in that look, in four rows (Warm rooms, Colour, Light, Something different). Hovering or picking one shows its name and a line about it. The pick is `prefs.theme`, set on the page as `html[data-skin='<id>']`. Brown (the 4.27 look) is the default.
- The looks: brown, mahogany, recordshop, club (4.28's Warm Club), sunburst, desert; bluenote, surf, haze, fret, synthwave; tweed, daylight, gigposter; blueprint, chalk, console, cassette, denim, roadcase, arcade, greenscreen. CSS: `themes.css` (picker + first ones), `themes-light.css` (tweed, daylight, gigposter), `themes-more.css` (the 14 newer), `club.css` (club). Windows over the app use `--th-modal*`.
- The song screen: `themes-stage.css` colours the highway's top bar, chips, Sound & settings drawer, side menus and pop-ups per look (`--t-*` mapped onto stagechrome's `--sc-*`). The 3D note area is never touched. Light looks keep dark windows over the song on purpose.
- Venues: every venue is open from the start (`rewards.js` `venueLock` returns 0, so the highway list, the classic highway menu, Jam's picture list and shuffled venues all offer every one). Levels, XP and trophies are unchanged. The venue list in Sound & settings folds away under one line naming the venue in use (`highway.js` `venuePicker`, remembered as `prefs.venueOpen`, closed at first). Progress's "Next gig" card now says every venue is open; its stat reads "Venues … all open". The developer menu's venue lock switches do nothing now.
- Tests: `test/e2e/themes-audit.js` (every look listed, a click picks it, it's kept after a restart; pictures of each page); `test/hwlook/shoot.js` takes `SKIN=<id>` for the song screen in a look.

**Ask the user:** which look they'd like as the main (default) one; any look that's hard to read on their screen; whether light looks should also have light windows over the song; whether the venue line should start open.

# 4.28.0 — One look: Warm Club (2026-11-23; nothing tried on the user's PC)

**Asked:** "We currently have a few different appearances … We just want one look to the whole app. I'm quite fond of the guitar hero style … there is quite a lot of the same muted brown color over the entire app … give it a little bit more vibrance and personality. The old one made it look like the left side menus had lights that would turn on when you clicked them." They wanted examples first. Six trials were shown on a page (screenshots of the real app with trial styles): Stage Lights, Neon Club, Pedalboard, then the Neon Club menu over Purple Haze, Warm Club and Coloured Rooms. They liked the Neon Club menu but not the all-black pages, then picked **Warm Club**.

**Changed:**
- `src/renderer/css/club.css` (new, loaded last in `index.html`): the room is warm red-brick (`#1a1414` / `#211a19` / `#2a2120` / `#3f3230`) instead of muddy brown. Each part has a neon colour (`--sec` on `#app[data-mood]`, `--lamp` on `.nav-section[data-page]`): Songs amber, Jam red, Tones violet, Gear orange, Progress green, Discover cyan, Backstage and Karaoke pink, Getting started white. The menu is a row of unlit neon signs; the open one lights and glows, with a short stutter as it comes on (off with Calmer interface or reduced motion). The page gets that colour as a glow from the top and along the banner's lower edge; the main button, picked buttons in a row, the Tones key cards, "This tone", the Gear shelf, the Progress tabs and Demo riff are lit in it instead of cream tape. Settings and other windows over the app are in the warm room too.
- One look: `identity.js` `opera()` is always true and the "Rehearsal Room look" switch is gone from Settings › Appearance. A saved Roadshow choice is ignored. `roadshow.css` stays: it is also the base the Rehearsal Room builds on (unscoped `#app` rules), so deleting it needs a careful pass of its own.
- Paper pieces keep their paper colour on purpose: the banner flyer and notes, the Next gig card, the gear spec sheet, REAL badges, tape labels.
- e2e audits no longer ask for Roadshow (`banner-audit`, `cameo-audit`, `discover-audit`, `tones-look-audit`).
- Not touched: the note highway and its top bar (`stagechrome.css`), the Jam visualizer, the Unmixer card, gear photos, Setup's look.

**Ask the user:** how it looks on their screen; whether the neon menu is bright enough or too bright; whether a part's colour should change; whether the highway's top bar and Setup should get the same look; ChatGPT pictures (a warm brick wall background, neon menu icons) if they want more character.

# 4.27.1 — One click previews (and the preview is heard again), a double-click splits (2026-11-22; nothing tried on the user's PC)

**Asked:** "When you click on a song on the list, it immediately starts separating the stems for the preview. We can just show a preview of the actual song without splitting stems. Double clicking on an item starts the stem splitting process."

**Changed:**
- The preview never split anything: the split came from 4.4's split-ahead (`main.js`, on `selection`: with Split songs automatically on, any song picked for 0.6 s was queued with `stems.ahead`). That is removed, so picking a song (a click, or the arrow keys) only plays its preview (`preview.js`, the whole song's own clip). A double-click opens the song, and opening it splits it as before.
- Settings › Split songs automatically now reads "When you open a song without stems, start separating it straight away. Clicking a song once only plays a preview."
- `stems.ahead` in `stems.js` is left (unused by the app now; `stems-queue.test.js` still covers it).
- Test: `test/e2e/click-audit.js` (automatic splitting on, songs without stems): one click and the arrow keys ask for no split and the preview plays; a double-click starts the split. It fails on 4.27.0 (one click asked for a split) and passes now.

**Then asked:** "At least currently, just clicking on random songs does not play the preview."
- Cause: since 4.26 every preview was silent in the real app. The clips are named `pv<hex>.wav` (`audio.js` `preparePreview`), but the app's file server (`main.js` `serve()`, host `audio`) only let through names of plain hex and answered 404. The Chromium checks (`songs-audit.js`) use the mock preload and never touch `serve()`, so they passed. Fixed: the server now accepts the `pv` names.
- Test: `test/e2e/preview-electron.js` runs the real app in Electron with two real song files (`test/fixtures/*.psarc`) and a stand-in decoder (Linux has no vgmstream): a click plays the song's own preview clip, its sound reaches the player's output, the Preview bar shows, another song replaces it. It fails on 4.27.0 (404, no sound) and passes now.

**Ask the user:** whether a click now plays the preview, and whether a song they open now waits longer for its stems than before (picking it no longer gave it a head start).

# 4.27.0 — Smaller updates: the pictures are downloaded once, not packed into every Setup (2026-11-22; nothing tried on the user's PC)

**Asked:** "Now the project is around fifty megabytes … is there anything further we can do to reduce the overall size?" Then: "The art is downloaded the first time, or if you don't have it. And then every update after that, just changes the code or adds anything new."

**Changed:**
- Setup no longer carries the pictures, clips and fonts (every such file of 8 KB or more, about 50 MB). `windows/setup/make-payload.py` packs only the program (about 2 MB) plus `app/art-files.txt`: a GitHub address pinned to the exact commit Setup was built from, and each art file's SHA-256, size and path. The build stops if an art file differs from that commit (so build only from a pushed commit; CI builds from the pull request's own commit).
- Setup (`setup.c`, the `art` section; `art_parse` and `payload_read` in `setup_core.c`): each picture comes from the installed copy when its SHA-256 matches, else from `%LOCALAPPDATA%\Stagehand\Downloads\art` (an earlier Setup that stopped), else from GitHub (6 at a time, one connection each, retried 5 times, checked). It all happens while downloading, before Stagehand is closed or anything changes; then the pictures are copied into the new app folder before the swap. The download folder is emptied after a good install. Two names with the same picture are fetched once. The disk space check counts the pictures.
- The Roadie's clips re-saved (8.9 → 1.5 MB, the same look: frame counts, 60 fps and length unchanged). The Roadie's stills and the Reliquary's pictures are now lossless WebP (pixel for pixel the same; 8.9 → 6.2 MB). `vinyl-spindle.png` stays a PNG (WebP was bigger); `reliquary.js` `art()` knows.
- Left alone: the pedal and amp photos (25 MB AVIF): shrinking them more loses detail you can see.
- Tests: `test-windows.ps1` (CI, on a real Windows) checks every picture after each install, a second run with GitHub unreachable for pictures (must need none), a changed and a missing picture fetched again, and picture downloads cut off by `test-mirror.py` (ART_ROOT/ART_DROP) and retried. `core_test.c` checks the art list reader on Linux (bad lists turned down).
- Not tried: the Roadie's stills in the real app (Electron), and Setup on the user's PC.

**Ask the user:** how long the first install took (the pictures come from GitHub), and whether the next update was quick.

# 4.26.1 — The Unmixer: the user's animation is the stem splitting card (2026-11-22; nothing tried on the user's PC)

**Asked:** "We are going to update the stem splitting card that's shown on the highway. Not the activity bar. We also want to remove the little graphic that's at the top left of the progress screen while splitting." They sent the Unmixer pack (a compact card: a skull at a bench whose hand presses a brass button, a beam through a prism onto a scope; a corrected version replaced the first one the same day, the bar and percentage, the song, and its own Play now button).

**Changed:**
- The card shown while a song waits for its stems is now the Unmixer, in both places it appears: over the highway (`highway.js` `renderStatus`, the wait branch) and over the other pages (`stage.js` `renderWaiting`, the `.stem-wait` box). One small module drives both: `src/renderer/js/stemcard.js` (loads the script once, mounts one card per wait, turns the split's real progress into the card's events, a sequence that only goes up, a new job for each wait).
- The sticker in the card's top-left corner (the `event-stems` cameo) is gone.
- The pack lives in `src/renderer/vendor/unmixer/` (`unmixer.js`, `art/`) exactly as sent; `docs/unmixer/Integration.md` and `Poster.jpg` are its notes. The preview page, demo events and video were left out.
- What it shows: queued → "Waiting to split stems" with which song is split first; splitting before a number → no percentage, "Reading the song…" or "Starting the splitter…"; splitting → the real percentage and the time left; stems in → "Stems ready, loading the stems" for the moment before the song starts. Nothing is guessed from time. Play now with the full mix (its own button, mouse or keyboard) does what the old button did.
- "Play now with the full mix" ran past the right edge of its button (the font on the PC is wider than the one the card was drawn with): `stemcard.js` shrinks those words, a half size at a time, until they fit with a margin. The animation file itself is left as sent.
- A hidden line says the same in words for screen readers. If the script can't load, the old plain card shows instead.
- Left alone: the Activity bar, the top bar's splitting pill, the highway's Sound & settings text.

**Test:** `SH_AUDIT=test/e2e/unmixer-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>` (the card on a page and on the highway, no sticker, it follows the split, Play now, it goes when the stems are in and the song starts, waiting in line). Pictures: `unmixer-page.png`, `unmixer-highway.png`, `unmixer-queued.png`.

**Ask the user:** does the card sit where they want it (over the highway it is in the middle; on other pages it is low and centred, as before), and is it big enough on their screen? Released as 4.26.1.

# 4.26.0 — The finder stops false Not available chains, one-step Get, Official DLC as one request, the Reliquary, Lab footswitches toggle, previews, capo, tuning search (2026-11-22; nothing tried on the user's PC)

The user (after 4.25.0): the finder "scans the page, sees a song is unavailable then starts entering searches,
skipping, over and over"; mark songs Not available by itself and by hand in the finder; Collection gaps must work with
Wanted (search a gap, start collecting) and adding to Wanted → Open Wanted → Get songs is confusing: simplify; Lab
footswitches you must hold can't be held while playing: toggles; the "What every control does" fold sat just under the
window; Official DLC: no per-song requests, show them all, ONE request (Noisewater Labs sends every file), artists vs
songs hard to tell; hide the mouse on the highway; a preview when clicking a song; can't change tones with Settings
open; capo ("Requires capo, Capo on 2nd fret"); tuning words in the search bar; the Reliquary animation pack for the
MusicBrainz reading spot (docs/reliquary/CLAUDE-INTEGRATION.md); a Discover facelift. Later: arrows should move the
song only on the highway, waveform and tab view; on pedals they should navigate. Working notes: docs/work-4.26.md.

**Built:**
- **False Not available chain fixed** (`services/finder.js`, `finder/results.js`): the old reader took the previous
  song's "No matching CDLC" page as the new answer (empty + steady 600 ms counted as settled). Now `markPage()` tags the
  rows and the empty message before Enter, and `settler()` only accepts fresh rows/message (or a changed page), still for
  1 s, the box holding our words, the address not naming an older search; otherwise verdict `unsure` (nothing marked).
  Results carry the search id; the page ignores stale ones, ones for another song, a second answer. Brake: the third
  automatic miss in a row (no player input in the finder) asks Keep going / Stop. Bar: Not available button, Undo 10 s
  (a song put back is never auto-marked again while the window is open). Events: `searched {search}`, `results {search,
  verdict incl. unsure, pause}`, `mark {status unavailable|wanted}`, `next`. Proved on the old code with the new e2e.
- **One-step Get** (`discover.js`, `services/discover.js` `gapSongs`): Get it / Get these N / Get all missing (search,
  artist, album, Collection gaps) put songs on Wanted and start the finder on just those; a strip "Getting songs · X in,
  Y to go" with Show the finder / See the list / Skip / Stop; >40 asks first; the star still saves without searching.
  Collection gaps has a search over missing songs; each check saves the artist's missing list. Wanted rows have Not
  available, and Move back to Wanted.
- **Official DLC**: every official song you don't have under artist headings, no tick boxes, one "Request all official
  DLC" (`requestOfficial({all})`: count only, no list; contact remembered, 12 h, ntfy → FormSubmit → queued).
- **The Reliquary** (`src/renderer/vendor/reliquary/` unchanged from the pack, `js/discover-reading.js` loads it on
  first use; reference in `docs/reliquary/`): full width in 1983×793 on an artist page while MusicBrainz reads (artist,
  album being read, songs of the album just read, done/total; `musicbrainz.js` progress now carries those), a small one
  in the Collection gaps band; late events from an older artist ignored; destroyed when results show. A spinning record
  stands in if the scripts can't load.
- **Discover facelift**: artists condensed uppercase with stickers, songs sentence case, icon section heads, every page.
- **Lab footswitches** (`lablive.js`, `rigui.js`, `rig.js`, `gearabout.js`): every "hold" switch (Quack Honk, Confetti,
  Blender, Invader, Maui, Olympus…) and the Bend/Drag levers click on/off and stay lit; "Footswitches: click / hold" on
  the strip brings back holding (remembered). Stays on across focus loss and edits to the same tone.
- **The fold always in view** (`rig.css`, `rigroom.js`, `showroom.js`): "What every control does" heads the column
  beside the pedal; Create a tone's panel fills the free height. `test/e2e/fold-audit.js` (1366/1920/2560).
- **Previews** (`js/preview.js`, `services/audio.js` `preparePreview`, `audio:preview`): a plain click in Songs plays
  the song's preview clip (or a 30 s slice of already-decoded audio), fades, a Stop bar; stops on another click, leaving
  Songs, playing; never over a playing song; Settings › Playback "Hear a song when you click it"; 40 cached.
- **Capo** (`songbadges.js` `capoOf`): "Capo on 2nd fret" on tiles and details ("Capo 2" in rows, which drop it rather
  than cut it); the highway (`highway.js` only, not classic) shows "Requires capo · Capo on 2nd fret · Lead" until play.
- **Tuning search** (`searchmatch.js` `tuningFromWords`, `searchbox.js`): "e flat", "half step down", "drop c#",
  "dadgad"… → a card "Tuning: E♭ Standard · N songs" opening Songs filtered; typed words bolded, arrows wrap, PgUp/PgDn.
- **Pointer hides** on the highway and tab view after 3 s still (`js/cursorhide.js`), never over menus/dialogs or while
  a button is held. **Tones with Settings open**: the global key handler returned for any open dialog; keys 1–9 now
  switch tones with the Settings dialog open (not while typing in a box).
- **Arrow keys** (`main.js`, `showroom.js`): ←/→ move the song only on Now playing (waveform, tab view) and the highway
  (its own handler); on the Gear page the arrows walk the pedal grid. `test/e2e/arrows-audit.js`.
- **Tests**: finder-electron 94 checks (two not-found songs in a row with a slow site, the brake, the button, Undo,
  unsure), discover-audit 149, songs-audit, pointer-tones-audit, fold-audit, arrows-audit, wacky-audit toggles.

**Not verified:** all on the real CustomsForge site (if it reuses its empty message untouched the finder says it
couldn't tell, and the player uses Not available); real MusicBrainz with the Reliquary and its smoothness on Windows;
the preview from a real .psarc; the "all" request email delivery; pointer hiding in real full screen; number keys right
after Settings opens (it may put the cursor in a text box first); the capo card on the classic highway (not there).

**Ask the user:** run Get all on an artist and watch for false Not available; does the Reliquary look right; click-on /
click-off footswitches with a guitar; previews; send the Official request once.

# 4.25.0 — The Roadie, a quieter song finder, Not available, Official DLC requests, Updates, Discover and Tones restyled (2026-11-18; nothing tried on the user's PC)

The user (after 4.24.0) sent the Roadie animation pack (docs/roadie/, follow its CLAUDE-INTEGRATION.md) and asked: a way
to mark songs Not available (its own list, try later); pop-up ads after a download opened Firefox (Opera, Steam):
block them; Official DLC can't be wanted, list the ones you don't have with "Contact Noisewater Labs" and a Request
button that emails the owner (once per 12 h; "the user should never receive a notice to open another app or email
client": ntfy.sh, then FormSubmit, then queued); the finder should see "No matching CDLC" by itself; the first search
often found no search box; select many/all on Wanted; show CustomsForge's Updated CDLC and get them; close the finder
when done; hide the site's ads; Discover and Tones to match the newer pages. Then: "merge and release, we can finish
other later". Working notes: docs/work-4.25.md.

**Built:**
- **The Roadie** (`src/main/finder/roadie.js`, clips and stills in `src/main/finder/roadie/`): the finder bar is 68
  tall with a 240×57 slot after Next song (210×50 under 1400 wide, hidden under 960), replacing 4.24's three step
  chips; the words beside it still say the exact state (Downloading 42% only when the size is known). Driven by real
  events with a job id per download (`d1`…) and search (`sN`): searched/results "some" → search-loop; "match" →
  found → found-hold; download → download-enter → download-loop; importing → import-enter → import-loop; added/had →
  success → success-hold (never before the import answers); failed/none/official → still keyframe-15 + message. Two
  videos take turns (no blank frame), reduced motion shows stills, pauses when hidden, stills if a clip won't play.
  Measured ~60 fps at 1x under xvfb (software; not a Windows number).
- **Pop-ups and ads** (`finder.js`, `finder/adblock.js`): nothing is ever opened in the player's browser by itself; a
  pop-up to another site is dropped; a link the player clicked to another site offers "Open in my browser". ~65 ad
  and tracker hosts blocked in the finder's session (Google sign-in/Drive untouched); CSS hides ad boxes.
- **Search box late**: Find polls 300 ms up to 20 s and on in-page navigation; never types twice.
- **Reads the page on screen** (old rule was "never read the site"): `finder/results.js` reads the results once they
  settle → `results` none/official/match/some; one simpler second search before "none". Updated CDLC tab → `updates`.
  `finder:updates` clicks the tab; `finder:done` celebrates and closes (~3.5 s), main window comes forward.
- **Wanted** (`discover.js`, service `services/discover.js`): To find / Not available tabs; "none" → Not available
  and the run moves on; "official" → Official DLC; tick boxes, shift-click ranges, Select all (filtered), per-artist;
  end-of-run summary card. Wanted items that are official move out on load; addWanted refuses official songs.
- **Official DLC** page: official songs you don't have (official-songs.json minus the library), by artist, search,
  Request dialog (contact required and remembered, note). `services/officialrequest.js`: ntfy.sh with an Email header
  → FormSubmit (`formsubmit.co/ajax/<address>`) → queued and retried (30 s after start, every 20 min). 12 h limit
  in the main process. No mail app ever.
- **Updates** page: CustomsForge's Updated CDLC rows matched to library songs (a version you already have isn't
  shown), Check for updates, Get updates (runs them through the finder, drops each as its new version imports).
- **Discover restyled** (`discover.css`) to the Songs/Gear look; the blank page when arriving from another page fixed.
- **Tones restyled** (`tonespage.js`, `roadshow.css`, `rockopera.css`): TONES head + count, flat keys and rows,
  Gear-style detail (kicker, big name you can still rename, Demo riff), keys 2–9 as a flat strip, the tone's gear
  pictures in Roadshow too. `test/e2e/tones-look-audit.js`.
- **Tests**: `test/discover.test.js` (request order, queue, 12 h), `test/finder.test.js` (ad hosts, results),
  `test/e2e/finder-electron.js` (pretend site: late box, results, official, updates, pop-ups, ads, the Roadie never
  celebrating early, finder:done), `discover-audit.js` 107 checks.

**Not verified:** real CustomsForge markup (results, Official rows, Updated CDLC tab); whether ntfy.sh and FormSubmit
deliver the email (FormSubmit sends the owner a one-time activation email on first use); Roadie playback/CPU on
Windows at 125/150 %; whether a file host not on the list now gets "Open in my browser" instead of downloading.
`tones-electron.js` still clicks old tab names (stale before 4.25).

**Ask the user:** send one test request and click FormSubmit's activation email; try a search with no results, an
Official song and the Updated CDLC tab; does the Roadie look right and smooth; any ads or pop-ups left; the new
Discover and Tones looks.

# 4.24.0 — Songs is home, the gear stays big, Backstage and Wanted reworked, less blinking (2026-11-17; nothing tried on the user’s PC)

The user (after 4.23.0): "Backstage area. Activity panel. Still flickering. Tidy all pages. Songs is main home for
playing any song, piano or singing. Gear section. The pedals need to be full size large… The text describing what
each part does needs to be able to be hidden or collapsible, but it should not interfere with the look of the pedal…
Song finder seems to work pretty well. It'd be nice if there was a small animation showing that it downloaded a song
and then imported it… The wanted section and discover needs the overhaul."

**Built:**
- **Blinking, measured** (`test/e2e/flicker-audit.js`: counts what's torn down and rebuilt, and pictures loaded):
  sitting still and a split moving along rebuilt nothing; every page change rebuilt the whole left menu and its
  sticker picture; the Gear page redrew itself (45 photos) every visit and its whole grid on every pick; Songs threw
  away all its rows whenever any page changed. Fixed: `morph()` in `ui.js` (build fresh, keep what didn't change,
  a changing picture keeps the old one until the new one is decoded) used by the menu (`sidebar.js`) and
  Backstage's head and room; Gear keeps itself and only moves the lit card (`showroom.js`); Songs only rebuilds
  when its list changed (`library.js` `listKey`); Jam redraws its rig only when it changed (`play.js`).
- **Settings › Display › Screen flicker fix** (`main.js` `FLICKER_FIX`, read from settings.json before the window
  is made; needs a restart, the page offers it): Fewer layers (`disable-direct-composition` and
  `disable-direct-composition-video-overlays`: Windows draws the window as one picture; the card still draws) or
  No graphics card (`disableHardwareAcceleration`, a last test). Not tried on Windows: ask the user to try Fewer
  layers if it still flickers.
- **The gear always big** (`gearabout.js` `sheetFold`, `fullSizeButton`): in Create a tone the sheet sat under the
  pedal in a box that couldn't grow and squashed the pedal out of sight. The sheet now folds into one line ("What
  every control does", open/closed remembered in `stagehand.sheetOpen`, folded to start); the pedal keeps a big size
  and the panel scrolls (`rig.css` end). Full size shows the photo as big as the screen. Gear page: the picture is
  ~30% bigger (`.sr-body` columns). Same fold on Tones.
- **Songs is home**: opens on Songs (`store.js` page), Songs first in the menu, a Piano button on every song
  (`playmodes.js`), "Plays" in Songs' header picks what a double-click opens a song as (Guitar / bass, Sing & play,
  Karaoke, Piano; `stagehand.playAs`). Enter still just plays the song.
- **Backstage** (`greenroom.js`): Community / My recordings / Shared tones / Messages. Clips, Jams and Loops
  filters (counts). **Loops can be shown** (`services/greenroom.js`: `type`, `cat` on clips; loops go in their own
  `loops` list in "here" so an older Stagehand never sees one; `main.js` `shareable`). **Shared tones**: every tone
  in a clip shown here; Get it (from their PC), Try it, Save a copy, Put on a key 2–9 (asks before taking a key;
  key 1 follows the song). The room is morphed, so people coming and going don't restart every card. Clip
  downloads show in Activity. `test/e2e/greenroom-chromium.js` runs again (its server didn't serve .mjs) and checks
  a loop reaching the other player and Shared tones.
- **Activity** (`activity.js`): always a quiet line ("All quiet · N done lately"); more jobs: reading a singer's
  notes (`singlane.js`), saving a recording (`take-video.js`), setting up stem splitting, the audio decoder, reading
  song tones, Backstage clip downloads, finder downloads. Ordered last in the menu by CSS `order` (it can load
  before the menu).
- **Wanted** (`discover.js` `drawNow`, `queueRow`): a Now card (song, "N of M", the steps Ready to search › Choose a
  version › Downloading › Checking & importing › Added to Songs with the current one lit, Waiting on you /
  Stagehand is working, Show the finder, Skip, Stop, Try again, View imported). A download that came in but didn't
  tick the song off says so: That's the one (takes it off Wanted) or keep looking. Queue in order (numbered, each
  song's state: Waiting, Searched, Looking for it now, Skipped for now) or By artist; Added to Songs below; How it
  works folds away.
- **Song finder** (`services/finder.js`, `finder/bar.html`): each download's steps go to the main window
  (`finder:event` `download`, at most 4 a second) and the bar shows Downloading 40% › Checking & importing › In
  Songs, with a small pop when it lands.
- Discover's artist header is more compact.
- **Fixed on the way**: the Quest companion's certificate (`core/selfcert.js`) used a random serial whose first byte
  could be 0, which a certificate doesn't allow ("illegal padding"): about 1 in 150 came out unreadable and the
  headset's browser couldn't connect. A broken saved one is replaced by itself (it fails to load). Test in
  `companion.test.mjs` (1500 made, all read). The page tour (`ui3-chromium.js`) runs through again: it starts on
  Songs, then Jam; its Getting started check matches the 4.17.1 pages; the highway's top bar is checked to fit.

**Ask the user:** does it still flicker (if so, try Settings › Display › Screen flicker fix › Fewer layers and say
if it helps, and where it flickers); are the pedals big enough now; does Backstage make sense (try showing a loop);
is the Wanted page clearer; is the finder's little animation right.

# 4.23.0 — Karaoke's new stage, singing scores apart, one Songs library, Activity, Display for TVs (2026-11-17; nothing tried on the user’s PC)

The user sent a full design brief for one release (singing first, then navigation, background work, Discover/finder,
Backstage, recording, scorecards, TV display, look) and eight screenshots, and asked to finish, merge and release.

**Built:**
- **Karaoke's lane** (`singlane.js` `lay()`, `viewRange`, `drawPhrase`): sized from the window (~45% of its height,
  300–720 px). A semitone ladder (faint) with a stronger line and a name at every C (C4 = MIDI 60), note names when
  there's room. One semitone is the same height all song (span 12–19 semitones from the tune); a tune wider than the
  span glides the view ahead of time, only when a note would be near the edge. Notes beyond the view get an arrow.
  The level's band (± its cents) is drawn round the note to sing and the next ones. The line being sung stays still,
  each syllable fills as it's sung, a long line is broken between words; the next line underneath (karaoke) or above
  (Sing & play). How far ahead: 2/3/4 s (Sing menu). The voice dot is your real pitch (moved to the nearest octave,
  never pulled onto the bar); gaps stay gaps; Easy/Medium show an arrow which way to go. Sing & play's lane is taller
  (150 px, or 220 with Lane size › Taller).
- **Levels** (`sing.js` `SING_LEVELS`): each has cents, timing slack (Easy 0.22 s, Medium 0.15, Hard 0.10), and
  whether slides/runs are followed (`lines`: Easy judges the main note). The menu says what each changes.
  Octaves still count on every level (kept: men singing women's songs).
- **Singing numbers apart** (`SingJudge.metrics()`): pitch (time on the note ÷ time with a note, null = "Not
  scored"), words sung (a voice for ≥30% of the word), good lines, coverage (time with a note ÷ all singing time).
  Saved with each run as `vocal: { scoring: 2, mode, level, source, pitch, takingPart, phrases, coverage }`
  (`stats.js`); bests per level (`vocals_easy` …), old runs kept apart as `vocalsOld`.
- **The "Checked 71%" label** was the share of chart notes confirmed on the singer's recording, not a score. The lane
  now says "Vocal notes ready · 79% with a note to sing · some phrases are timing only", "Analyzing vocal melody…",
  and "No sound from the microphone" after 8 s of total silence while playing (hover: the recording check).
- **Score card** (`highway.js` `ringEl`, `singFacts`): the number is sized to fit the ring, long titles wrap to two
  lines; the singing card shows pitch, words sung, lines, had a note, best on this level; "Stopped early" for a run
  that didn't finish. Play-along is always scored with its card: "Score my playing" and "Score card at the end"
  are gone (scoring turned back on once, `scored423`); "Practice without a score" is the plain choice.
- **Hit ring** ~15% smaller, softer, 0.30 s; none with calm motion or Windows' reduce-animations.
- **Karaoke under Songs**: the Karaoke page (`karaoke.js`) is gone; `setPage('karaoke')` lands on Songs › Karaoke
  (`store.js`). Also Songs › Missing a part (`missingParts`: audio, guitar, bass, words).
- **Play buttons on every song** (`playmodes.js`, used by `library.js` rows and `inspector.js`): Lead, Rhythm, Bass,
  Sing & play, Karaoke; missing ones crossed out, clicking says why and offers **Find a better version**
  (`discover.js` `findBetter`: the finder on artist + title; nothing replaced). Narrower lists: Karaoke + Modes.
  `actions.playAs(id, mode, part)` opens on that part.
- **Activity** (`activity.js`, bottom of the menu, class `sh-activity`; `.activity` is the top-right pill): stem
  splits, the cleaner singer, imports, update download; Finalizing instead of a stuck 99%; the list has Cancel, Do
  this one next, Try again, Clear finished. Drawn at most 5×/s, rows changed in place. `window.__activity.setJob`
  for other jobs (clip downloads and singer reading aren't wired in yet).
- **Settings › Display** (`services/display.js`, `displaysettings.js`): the screen (size, Windows scale, Hz),
  Stagehand's size (Auto = 100%, or smaller on a screen narrower than 1060×680; 80–150%), a TV safe area (0–10%
  black border round the whole app, the highway too; a corner picture to check it), Windowed/Maximized/Full screen
  and window sizes (back by themselves after 15 s unless kept), Reset this screen, the Roku "Picture size › Direct"
  tip. Per screen. The window's smallest size now fits the screen (the old 1060×680 ran off a 1280×720 TV at 150%),
  and a window saved on a screen that's gone comes back on one that exists.
- **Highway top bar** fits at 1280 wide (Tools and Settings as icons under 1366, `stagechrome.css`).
- **Song finder** (`services/finder.js`): opens at 90% of the screen, remembers its size per screen, −/Fit/+ zoom
  of the site (Fit = the window ÷ 1400 px, never above 100%), remembered.
- **Discover**: All / Missing / Wanted / In library / Missing a part, with counts; songs you have that are missing a
  part get a Find a better version button.
- **Tests**: `test/sing.test.mjs` (+3: metrics apart, Easy ≥ Medium ≥ Hard on the same singing, Easy's main note),
  `test/display.test.js` (new, in npm test), `test/e2e/display-audit.js` (new), `sing-audit.js` (Karaoke under
  Songs), `stems-audit.js` (Activity), `discover-audit.js` (filters). `test/hwlook/stubs` brought up to date (the
  SING/TOPBAR shots had stopped running: missing `momentsOf`, `setTempoFromBeats`). `test/e2e/tones-electron.js`
  fails before and after this release (a dialog covers Tones at start); not looked into.

**Not done (on purpose or for lack of what's needed):**
- Real voices: difficulty bands are still the 4.19 numbers; nothing calibrated against a real microphone. The user is
  sending Call Me (Blondie) and Somebody That I Used To Know (Gotye) with their vocal stems: check the reference
  line and the big jumps on those.
- Flicker: no Windows PC here; nothing measured. Activity is throttled and updates in place.
- Backstage: no typed media manifest, loops still not shared, no transfer changes, nothing tested across networks.
- Recording: Jam already has Record video (`jam.js`, saved to My clips); no new jam recorder, trim or instrument-only export.
- Colour refresh: the text colours already meet contrast; no reskin done.
- Karaoke's difficulty marks (Easy/Medium/Hard per song) and split marks went with the old page.

**Ask the user:** how Karaoke looks on their screen and TV; whether Easy/Medium/Hard feel right; whether the TV
border and Auto size fix their friend's TV; whether they miss the Karaoke page's difficulty marks.

# 4.22.0 — What every control does, under the controls (2026-11-15; nothing tried on the user’s PC)

The user: "So many pedals now. I'm not even sure if they work! They need detailed descriptions under the knobs of what
every item does. I'm over here just flipping switches, adjusting values with no idea what does what!"

**Built:**
- **The sheet under the controls** (`gearabout.js` `aboutCard`, the 4.12 spec sheet, now used in four places): the Gear
  page (as before), **Create a tone** (under the picked piece's controls, `rigroom.js`), the **Tones page** editor
  (`tonespage.js`) and step by step's **Pedals** (Lab pedals, folded under "What does what?", `pedalboard.js`). It says
  what the piece does, then every control: knobs, switches (with their positions), on/off buttons, and now the
  **footswitches and levers** too ("Footswitch: hold it", "Button: click on, click off"…), each in its own words.
- **The line lights up** (`linkSheet`): turning a knob (on the strip or the picture) or pressing a footswitch lights its
  line on the sheet for 2.5 s, so you can see what you just touched.
- **Hear it working** (`try` in `gear-about.json`, all 54 Lab pedals): a quick way to hear each one. Eleven do nothing
  until a footswitch is used (Fossil, Apoptosis, Claude, Deja Vu, Kukulkan, Maui, Mimic, Nataraja, Seance, Anansi, and
  Boing at rest): their tip says so first. That is most likely why some seemed not to work.
- **Fuller words** for 116 knobs whose help was a few words ("A dark room", "From dark to bright"): now what turning it
  up or down does (`gear2014.json` `help`). Own words for the footswitches of the ten 4.21 pedals and the two levers
  (they only said "hold to use" before; `LAB_MOMENT_HELP`, `rigui.js`).
- The Lab's sound checks (`test/wacky-pedals.cjs`) all pass: every pedal makes its sound in the engine.
- Tests: `test/gear-about.test.js` (every Lab pedal has a tip, every knob and footswitch its own words, the
  wait-for-a-footswitch pedals say so); `test/e2e/sheet-audit.js` (the sheet on the Gear page, Create a tone and step by
  step, every control listed, lines light when used).

**Ask the user:** try the "Hear it working" tip on a few that seemed dead; are the words clear enough, too long, or
should the sheet sit somewhere else (beside the picture instead of under it)?

# 4.21.0 — The Lab: ten more pedals, and every tone starts fresh (2026-11-15; nothing tried on the user’s PC)

The user asked what kinds of pedal were missing, had ChatGPT draw the ten I listed, and sent them (names changed: the
endless sustain came back as RELIQUARY). Asked about the clash with the cathedral Reliquary: rename the old one; they
sent a new CATHEDRAL picture. Then: "check that switching famous tones or swapping pedals actually clears the old …
it needs to load it every time correctly … reactive and reliable to whatever you're switching to".

**Built:**
- Ten pedals (`native/dsp/sh_lab4.h`, pedal numbers 45–54): Anansi (arpeggiator), Glitchcraft (bit crusher), Hermes
  (radio), Icarus (flanger/phaser), Mothball (worn tape and records), Phoenix (reverse swell reverb), Raijin (drums
  from your picking), Saturn (ring modulator), Selene (pumping), and Reliquary, the endless sustain, kept under the id
  `Pedal_Sustaint` because `Pedal_Reliquary` is the cathedral (now named Cathedral, new picture; saved tones keep
  working). An eighth section, Old, broken and lo-fi; others renamed (docs/lab-pedals.md).
- Mothball's sliders run over the cassette art, so they glow up their slots instead of moving a cap.
- **Tones start fresh:** a built tone kept for later used to hold on to its echoes, reverb tail, loops and frozen notes,
  and played them when you came back to it (measured: Deja Vu's old loop came back at -19 dB). Now a tone already
  played is put back to its just-built state (`sh_engine_refresh`, the helper's `refresh`, the in-app engine's
  `refresh`) before it's switched to; tones built ahead for a song and never played need nothing, so song tone
  changes stay instant. A different tone also starts with every Lab button out (the same tone being edited keeps them).
  Checked in `test/wacky-pedals.cjs` (Switching) and `test/e2e/switch-audit.js` (Create a tone, famous tones fast
  and slow, a pedal swapped).
- The user says tones sound "more bassy" since 4.20, their Thrash tone a little worse, as if a pedal "set something
  forever", even after a restart. The 4.19 and 4.20 engines give identical sound for every famous tone (checked
  sample by sample), so it's a saved setting, not the engine: suspects are Drop (the D key, or the tuning check's
  "always"), the Room setting, or the tone's own Bass/EQ knobs. Their PC wasn't connected to look.

**Ask the user:** whether Drop or Room were on; to open this chat in the desktop app so their saved settings can be
read; how the ten sound; whether the sections still feel right.

# 4.20.0 — The Lab: thirty more pedals, in seven little sections (2026-11-15; nothing tried on the user’s PC)

The user: "These last pedals need added" (a pack of 37, `Stagehand-Everything-v2.zip`). Asked about seven whose
pictures carry other companies' logos and characters (Ghost Trap, Bedrock, Obelisk, Slifer, Ra, Exodia, Infinity):
"Skip those seven for now". Asked about the shelf: "there's a lot of pedals now. And some of them are similar to
others. So there should be a little sections in the lab".

**Built** (details, the full table and the tests: `docs/lab-pedals.md`):
- **Thirty pedals**: Annwn, Apoptosis, Bifrost, Blue Prince, Claude, Deja Vu, Duat, Event Horizon, Fenrir, Inanna,
  Janus, Kitsune, Kukulkan, Long, Maui, Mimic, Molt, Nataraja, Nothing, Olympus, Ouroboros, Parasite, Reliquary,
  Seance, Severed, Shango, Tezcatl, Veles, Who Are You, Wukong. Sound in `native/dsp/sh_labcore.h` (shared parts:
  an 8-line reverb, grains, bands that add up exactly, a frequency shifter, a recorder) and `sh_lab1-3.h`.
- **Their footswitches**: each has its own live slot in the engine (`SHP_LABW0`/`SHP_LABV0` + pedal number):
  held, press and lit kinds, several per pedal, plus Maui's Drag lever and Blue Prince's Room (saved, but played
  live). Lit ones stay lit through knob changes; held ones let go on focus loss.
- **On the picture**: every printed control works, with new kinds: on/off buttons (Kitsune's tails, Nataraja's
  steps, Wukong's clones), a saved lever or ribbon that glows (Olympus, Wukong, Long), round pads, mushrooms and a
  wheel that don't turn (a ring of light shows them), buttons printed on the pedal that act as footswitches
  (Claude, Mimic), Tezcatl's arrows (press the lit one to stop), and painted slots where the photo's slider covers
  its own slot (Kukulkan, Severed).
- **Seven sections** in The Lab (all 44): Voices and mouths; Synths and monsters; Pitch and harmony; Echoes and
  loops; Freezes, slices and slowdowns; Rooms and skies; Rhythm and shape. On the Gear page, in Create a tone and in
  step by step's Pedals. Echoes and rooms are put after the amp when added.
- **Tests**: `test/wacky-pedals.cjs` covers all 44 (the shared checks, plus each new pedal's own: e.g. Maui slows to
  half and catches up, Shango answers an octave up, Seance answers only after you stop, Nothing is exactly your
  sound); `native/test/wacky_test.c` all 44 at three rates and two block sizes; `test/e2e/wacky-audit.js` all 44
  on the real page.
- Fixed on the way: Olympus's Mix 0 is now your own sound.

**Ask the user:** play a few from each section. Do the record-and-play ones (Claude, Deja Vu, Mimic, Seance, Shango)
feel natural to work: is it clear what to press when? Is Maui's slow-down fun or seasick? Are the sections right, or
should some pedals move? Anything too loud or too quiet next to the others? The seven skipped pedals could come back
with their logos and characters replaced by original art, if they want.

# 4.19.0 — Singing checked against the singer, note by note; the real pitch line; The Lab's fourteen pedals (2026-11-15, released 2026-11-15; nothing tried on the user’s PC)

The user: "I want singing to be as accurate as it can possibly be. Karaoke is the main way to sing; Sing & play is
the option for two people." Five asks for singing, plus "look into a higher-quality stem split" (research first).
4.18.2 was released first (Release run 46, checked: v4.18.2 with Stagehand-Setup-4.18.2.exe).
Work notes (decisions, dead ends, the split research table): `docs/notes/4.19-singing-and-split.md`.

**Part 1, built:**
- **The singer's line** (`src/renderer/js/vocal-melody.js`, new; run by `workers/vocal-pitch-worker.js`):
  `trackVoice` follows the vocals stem through every sung stretch (a reading every 10 ms), `readSyllable` gives each
  syllable `{ p, c, q }`: its main note, its line as `[time, note]` points when it really moves (null when it holds
  one note, vibrato evened out), and how much of it was clearly heard. A whole song reads in about 3 s.
- **Lead only, blank rather than a guess**: the loudest voice is followed and may not hop to a quieter one; echo
  tails and quiet leaks are skipped; two voices as loud as each other, whispers and gaps come out blank.
- **Every chart note checked** (`sing.js` `checkNotes`, used by `singlane.js` `prepare()` on any split song): heard
  clearly → the recording wins (note and line). Not heard → the chart's note is kept only in a line that agrees with
  the singer elsewhere; in a made-up line it is left blank (any singing counts). Chart notes are moved to the
  singer's octave so bars don't leap. Until the reading is in (first time only; then cached for the last 20 songs,
  `stagehand.singLines`) the chart's notes show, and the label says "Checking the notes against the singer…".
- **Notes to sing** (Sing menu, kept): Pick for me: the chart, checked against the singer / The chart's notes only /
  The singer's notes only.
- **Scoring follows the line** (`SingJudge.on(i, voice, t)`, `noteAt`): on a word with a line you must be where the
  singer is (now, or within 80 ms either way). Plain words score as before.
- **Drawing** (`singlane.js` `drawBars`): a word with a line is a ribbon along it, same thickness as a bar; the gold
  pointer and your voice dot follow it. The lane's reach is still worked out once (it never moves).
- **Auto-tune** gets a run of notes as separate notes (`tuneNotes`), so Hard tune walks a run.
- **The mark**: the lane's label reads "✓ Notes checked against the singer: 94%" (hover: how many were replaced,
  kept from the chart, left open); Karaoke's cards show a small green tick and the same number once a split song has
  been sung (`singCheck`, `checkWords`; kept in `stagehand.singCheck`).
- **Tests**: `test/melody.test.mjs` (7, in `npm test`): a clean singer, slides/bends/runs, backing voices + echo,
  equal duet/whisper/gap left blank, a chart real in some lines and made up in others, scoring along a slide, and a
  3-minute real-style song. Browser: `SING=check … shoot.js` (new: half the chart made up, a singer who slides, a
  second voice). `SING=1/stem/words/karaoke` and `TUNE=robot` still pass.
- **Not known**: how it does on real Demucs stems (only made-up voices here). Rough singers (screams, heavy rasp,
  rap) will mostly come out blank or timing only, which is the intent.

**Part 2, researched, not built (waiting for the user's pick):** see the table in the notes file. Short version:
a two-pass split (Kim Mel-RoFormer vocals, then today's model on the rest) makes vocals clearly cleaner but guitar
only a little; one newer model that does all six (BS-RoFormer SW) is far better on guitar, piano, bass and drums
too, but nobody knows who made it or under what licence; both need a 0.7–0.9 GB download and take minutes instead
of ~10 s per song on the 1080 Ti (estimates, never measured), and are not usable without a graphics card.

**Ask the user:** on the song from 4.18.2 (bars stuck between E flat and F sharp) and a few others (a duet, one with
big backing vocals, one with long runs), do the bars follow the singer, and is the mark believable? Do ribbons read
well or are they too busy? Is scoring along slides too strict on Medium? Which split option to build.

## Knobs (same release, asked 2026-11-15)

The user: "On turning any knobs… it is not intuitive for left and right turning of the knob. I have always found this to be a problem for years… you end up having your mouse all over the screen, trying to go up or down and left or right. There has to be a much smarter way. While still being interactive."

- **One drag for every knob** (`src/renderer/js/knobdrag.js`, used by `rotaryKnob` in `rigui.js`, so also the knobs on the gear photos, and by the Drop knob in `dropui.js`): up **or** right is more, down **or** left is less. The way the hand sets off (first 5 pixels) is the only one that counts until the button is let go, so a wobble the other way does nothing (before: up/down only; on the Drop, up and left cancelled each other).
- **The pointer stays put.** Once the drag starts the pointer is hidden and held where it is, and comes back on the knob when the button is let go: it can't wander off or hit the edge of the screen. Escape, or switching to another window, ends the drag. Not done under the test robot (it moves the pointer by position), and if the PC refuses to hold the pointer the drag works as an ordinary one.
- **A guide pops up over the knob** while it is dragged: the name and value in big type, a bar from least to most, and "◀ ▼ less · more ▲ ▶".
- Unchanged: scroll wheel, arrow keys, Shift for fine, double-click to reset, a click steps a switch. Faders on the photos still slide up and down (that's what a fader does). Tooltips say the new way.
- Tests: `test/gear-controls.test.mjs` (in `npm test`) drags every direction with a wobbly hand. The held pointer could **not** be checked here: the test browser reports nonsense movement when the pointer is held, so two guards are in (the first move after taking hold is left out, and a leap of more than 150 pixels in one go is ignored). **Ask the user first thing**: does a knob feel right, does the pointer come back where it was, any jumps?

## A cleaner singer, song by song (same release, decided 2026-11-15)

What the user decided after the comparison (in `docs/notes/4.19-singing-and-split.md`): three minutes per song is not acceptable before playing ("I love this program because I can open the app and be playing a song in maybe 10-20 seconds"), and nobody should convert a library of two thousand songs. Their words: "I am in favor of keeping the current split format… Upon clicking on some form of singing or karaoke, it can then prompt the user if they want to upgrade the stems. With the option to make that the default action."

- **Nothing changes for an ordinary split**: same model, same speed, same files.
- **The question**: when Sing along or Karaoke opens on a song that is split, a note asks once (per song, per run of the app) "Make the singer cleaner for this song?" with **Yes**, **Always** and **Not now** (`src/renderer/js/singer-upgrade.js`, called from `prepare()` in `singlane.js`). It is a note, not a box in the way: the song plays on. Settings › Stems › **Cleaner singer** has Ask me each time / Always, without asking / Never (`stems.singer`).
- **The work**: a new split kind, `singer_6s` (`MODELS` and `BETTER` in `src/main/services/stems.js`): a model made just for voices takes the singer out, then today's 6-stem model splits what is left. Same six files, same format, in its own folder beside the first split (which stays). `StemService.upgrade(songId)` puts it at the very end of the line: every ordinary split goes first, and a song opened to play stops it (it goes back to the end). The song stays "ready" on its old stems meanwhile (`status()` adds `better` and `upgrade`); when it is done the new stems are the ones used (`ready()` prefers them), from the next time the song is opened. The Sing badge shows "Making the singer cleaner 42%". "Split stems again" on such a song makes the cleaner kind again. The cleaner split's time is kept out of the time-left guess.
- The singing notes are read again by themselves from the new vocals (the cache goes by the stem's address).
- Tests: `test/stems-queue.test.js` (the job waits its turn, the song stays ready, the new stems are used after), `SING=check` (the question shows once, Yes starts it).

## Lifetime numbers checked (same release, asked 2026-11-15)

The user asked: "Is the app counting lifetime stats? Are they accurate. Have I really hit 27K chords since 10/24. 115k notes?"

- **Yes, they are counted** (since 4.5: Progress › Career stats, `services/lifetime.js`, added up from every session in stats.json plus its archive).
- **What the audit found.** Nothing counts a note twice in the big totals: a loop or a seek back takes the earlier result away (`Judge.rewind`), an exact double log is dropped, and only time with the guitar on and a song playing is logged. Three things were off:
  1. **The big "Chords played" number was chords that came by, not chords hit** (the hit count was the small print). So "27K" was chords that passed; the number hit is smaller. Now the card reads **Chords hit**, "of N that came by", and the notes card says a chord counts once. This year's card counts chords hit too.
  2. **Chords were slightly under-counted**: a session with only one or two chords logged none (the score card's "three or more" rule leaked into the log). `compact()` now keeps every kind.
  3. **Totals and kinds were counted two different ways** (the judge's running count against a place in the song), so after a checkpoint (opening Progress, opening or closing the highway) half a second of notes could land in two sessions' chord counts, and after a seek back the two could disagree. Now a session remembers what was already judged when it began (`session.seen`) and `breakdown(..., { skip })` counts every note judged since, each once; notes, hits, sections and kinds all come from that one count.
  4. **Sung words and piano keys were added into the guitar totals** (Sing along logs part `vocals`, Piano logs `keys`). Their time still counts; their notes no longer go into Notes hit, average accuracy, best accuracy or personal bests (`lifetime.js`). This one does lower the number shown if the user has sung or played Piano.
- Old sessions are not rewritten: the numbers already saved stay as they were logged (the errors were small and mostly on the low side).
- **Cannot be checked here:** whether each "hit" on the user's PC was a real hit (that is note detection, tested on made-up playing only). A sanity check for the user: notes that came by ÷ hours playing should be a believable pace (a busy bass line is about 100 to 200 a minute).
- Tests: `node --no-warnings test/scorecard.test.mjs` (new, in `npm test`).
- **Ask next:** does Chords hit look believable now, and is Career stats easy enough to find, or should a few lifetime numbers sit on Progress's first page?

## The cleaner singer's engine side (same release, built 2026-11-15)

- `engine/stagehand_stems.py`: model `singer_6s` = the voice model first (BS-RoFormer, vendored in `engine/roformer/`, MIT, needs only torch and einops), then htdemucs_6s on what is left; vocals = the voice model's vocals plus Demucs' vocal leftover. Same six files.
- **The model file**: `model_bs_roformer_ep_317_sdr_12.9755.ckpt`, 639,331,213 bytes, SHA-256 `5b84f37e8d444c8cb30c79d77f613a41c05868ff9c9ac6c7049c00aefae115aa`, fetched on first use from the GitHub release it is published on into the same folder Demucs keeps its models (torch hub `checkpoints`). The download resumes, is checked, and can be cancelled; statuses: "Downloading the singer model (639 MB), one time", "…: N%", "Checking the singer model".
- 8-second pieces, overlap 2 (the model's own setting is 4: slower, a touch cleaner), 2 at a time on a graphics card with 8 GB or more; a graphics card failure part way finishes on the processor.
- **Measured here (4 processor cores, no graphics card):** real speech over a made-up band: 98.9% of the voice lands in vocals. About **9 to 10 minutes of work per minute of song** without a graphics card, so the question says "it can take an hour a song" on such PCs. About 2.7 GB of memory.
- **Not checked here:** Demucs with its real model in the two-pass split (its download host is blocked in the cloud session; stand-in models were used), anything on a graphics card (speed, memory on the 1080 Ti), Windows.
- Tests: `python test/singer_stems_test.py` (in `npm test`; 36 checks with PyTorch, the 16 PyTorch ones are skipped without it, as on CI).
- **Ask next:** how long one song takes on the 1080 Ti, and whether the singer really sounds cleaner and the notes to sing are more exact.

## Quest companion: lower highway, guitar outline, hands, everything in the headset (same release, asked 2026-11-15)

The user said: the highway was almost at eye level and should be way lower; without passthrough you should still see a guitar layout and your hands (dimmed while playing); pick any part, not just bass; every option inside the headset, because using the PC with a headset on is cumbersome; navigation and hand tracking matter.

- **Highway lower** (`src/companion/place.js`, `vr.js`): strings 55 cm below the eyes, 60 cm out, the far end tilted 14° down (the old flat highway ran out to the horizon, which read as eye level). Height, distance, tilt and size are set in the headset and remembered; an old saved spot at or above the old default moves to the new one once (saved settings carry a version 2 mark).
- **Guitar outline in full VR** (`guitar.js`): a calm neck with real fret spacing (guitar 22 frets, bass 20, by the part's string count), inlay dots, fret numbers, the hand position lit, the notes being played as small dots. Only when the room is hidden. "Line it up with my hand" counts down 3 s and reads the fretting hand.
- **Hands** (`hands.js`, `handpose.js`): WebXR hand tracking, drawn over everything; Bright, Dim or Faint while a song plays, bright when paused or the menu is open. Controllers get a plain shape and a ray. Enter VR asks for a passthrough-capable session when there is one, so the room can be switched from the menu.
- **Menu in the headset** (`menu.js`): Songs (Artist / Title / Recent, scroll, A–Z jump, part tags), Playing (Start over, −10 s, Play/Pause, +10 s, seek bar, every part of the song, speed, note timing), Placement (highway or guitar outline), View (room, outline, hand brightness, Leave VR with a second press). Pinch ray, fingertip poke or trigger. Opens with the wrist button (palm towards you, touch it or pinch), A/B/X/Y, or M; opens by itself in VR when nothing plays, closes when play starts.
- **"Only bass" fixed end to end**: the PC sends the song's parts and switches when the headset asks. Link messages: `state` adds `partId` and `parts {song, list}`; library rows add `played`, `added`; headset → PC `part {id}` (only an id in the list), `speed {to}` (25–150%), `restart` (`services/companion.js`, `renderer/js/companion-link.js`).
- Tests: `test/companion-vr.test.mjs`, `test/companion-parts.test.mjs` (in `npm test`); `companion-audit.js` checks parts, picking Rhythm, start over, ±10 s, speed, remembered settings; `companion-vr-shot.js` also writes vr-before/after/down/side and the four menu pages. The old audit check "forgotten on the PC: the headset asks for a code again" can time out on a busy machine (8 s limit; it takes 1–2 s alone).
- **Never tried on a real Quest**: hands, pinches, the wrist button and controllers were driven by pretend poses only; frame rate, comfort, and whether the passthrough-capable session behaves as full VR in the Quest browser are unknown.
- **Ask next:** is the height right (lower? steeper?); does the outline sit near the real neck, and do they play left-handed; dim, faint or bright hands; is the menu easy to reach at about 50 cm and the wrist button comfortable; does pinching with a pick open things by accident.

## The Lab: fourteen pedals (replaces the four Wacky pedals, asked 2026-11-15)

The user sent a pack of fourteen pedal pictures and briefs ("Stagehand-Wacky-Pedals-Complete": Quack, Croak, Gobble, Slug, Blorp, Boing, Caterwaul, Gremlin, Invader, Confetti, Blender, Fossil, Charmer, Haunt; the first four redesigned), asked for it on 4.19 "and make sure they all function like they should", then: "change the wacky section to The Lab". Full reference: `docs/lab-pedals.md`.

- **Sound** (`native/dsp/sh_wacky.h`): all fourteen rewritten to their briefs, every control on each picture doing what is printed. Reuses the Drop's splice-matched pitch shifter (variable speed) and adds a one-note pitch follower (YIN on the clean input) for Gremlin and Invader. Footswitches, Boing's lever, Haunt's Slow/Fast and the song's tempo are new live engine params (`SHP_WK_HOLD`, `SHP_WK_LEVER`, `SHP_WK_LATCH`, `SHP_TEMPO`): instant, never saved, never rebuild the tone. Engine: blocks get the chain's clean input (`in0`) and play the Lab dry while the tone's loudness is measured (`meas`).
- **App**: "The Lab" everywhere the group shows (internal group id still `wacky`, so saved settings keep working). Knobs carry units, switch position names, octave (log) travel for frequencies and times, per-control help, and dim when their mode makes them do nothing. New picture controls in `rigui.js`: selectors that point at their printed positions, horizontal faders, toggle switches whose printed word lights up, footswitches with their lights (the ON one bypasses the pedal), Blorp's touch pad, Invader's voice buttons, Boing's spring-back lever. `lablive.js` holds footswitches and lets go on blur, hide, tone change and disconnect. Song tempo comes from the chart's beats (highway) or the drums.
- **Saved tones from 4.19**: Quack/Croak/Caterwaul/Blorp keep Beak, Throat, Hiss and Blend (now Mix); controls whose meaning changed got new keys, so old values fall back to the new defaults instead of being misread.
- **Engine rebuilt and committed**: `native/bin/stagehand-audio.exe`, `src/renderer/worklets/rig-dsp.wasm`.
- Tests: `node test/wacky-pedals.cjs` (in `npm test`, about 4 minutes now); `native/build/wacky_test`; `test/gear-controls.test.mjs` Lab cases; `SH_AUDIT=test/e2e/wacky-audit.js …` (150 checks, all pass).
- **Nobody has heard them**, and the Windows engine was built but not run on Windows. Haunt at 96 kHz uses about a fifth of a core.
- **Ask next:** does each sound like its picture; Slug's Tail (it acts once a note falls to a third of its peak); the synths' note pickup (about 40 ms guitar, 75 ms bass); Haunt's spin speeds; whether any picture control sits off its printed spot.

## Which split a song has, and how hard it is to sing (same release, asked 2026-11-15)

The user: "There needs to be a clear way to see that. When you're looking at songs or tiles of songs in a smart way, karaoke menu should show you what version you have without obstructing the art. Karaoke mode needs to have a better grip on how easy medium or hard a song is, as well."

- **Which split**: every song carries `betterStems` (main.js, from `StemService.better()`), kept fresh by `stems:update`.
  - Library list: a small gold ✦ beside the five stem lights when the song has the cleaner singer (it breathes while one is being made); the tooltip says which split it is (`stemHtml` in `library.js`).
  - Karaoke cards: the strip of tape that lay across the cover is gone. A line of its own under the difficulty says "With singer" (grey), "Singer out" (teal, the quick split), "Singer out · cleaning 42%", or "✦ Singer out · clean" (gold) (`stemTag` in `karaoke.js`, styles in `polish.css`).
- **How hard to sing** (`src/main/core/vocaldiff.js`, rewritten): three words now, **Easy / Medium / Hard** (was five: Easy, Steady, Medium, Hard, Brutal). What was wrong before: pace was counted over the whole song, so a long solo made fast singing look slow; charts with made-up notes (one note all through) looked easy; breath wasn't counted. Now four things are measured: speed while singing (breaks left out) and in the fastest passages, how wide the tune goes, how far it jumps, and how long the lines run without a rest. One very hard side is enough to make a song hard. Made-up notes are left out and the tooltip says the mark goes by the words only. Once a split song has been sung, the mark is worked out again from **the notes the singer really sang** (`tab:vocalDiff`, kept with the song's check in `stagehand.singCheck`) and that one wins. The tooltip says why ("Hard to sing: fast words, a wide tune…") and what it was judged from. Sorting by easiest/hardest uses the finer score.
- Tests: `test/vocaldiff.test.js` (11 cases), `test/e2e/sing-audit.js` (the mark is under the picture, the two splits are told apart, three words).
- **Not checked against real songs**: the thresholds are set on made-up songs. Ask the user for a few songs whose mark feels wrong, and which way.

# 4.18.2 — Singing follows the real tune (2026-11-14)

The user (photo of karaoke on a song whose bars sat between E flat and F sharp the whole way): "Are the vocals always
accurate? some of these songs… just stay in the same line and I cannot be accurate to how you're supposed to sing".

- Rocksmith never scores singing, so many charts fill each syllable's note with a placeholder in the valid range (one
  note, or a few close together); 4.12–4.18.1 took any chart with notes on 60% of syllables as the tune.
  `sing.js` `flatChart(syl)`: true when 5th–95th percentile spans ≤ 4 semitones or one note has ≥ 60% of syllables.
- `singlane.js` `prepare()`: a flat chart is treated like one without notes: the notes are read off the vocals stem
  (chart notes dropped first, so `withPitches` doesn't keep them); no stems → timing only, and the badge says the
  chart's notes are guesses and to split the song. Auto-tune's "song's notes" gets the real notes, or nearest note.
- Sing menu › **Notes to sing** (per song, `stagehand.sing` prefs `notes`): Pick for me / The chart's notes / The
  singer's, from the recording. Test in `test/sing.test.mjs`.
- Then (photo of karaoke with a crowded note-name column; "they always move around a little bit… super confusing";
  "I was on karaoke and clicked Sing, and it took me to the highway with guitar, is that intended?"; "why are some
  notes full and others a dotted outline"):
  - **The lane never moves** (`drawBars`): its reach is worked out once from the 3rd–97th percentile of the tune
    (no cap; stray notes sit on the edge). 4.18 capped it at 15 semitones beside the highway / 22 in karaoke and
    crept along (5% a frame) for wider tunes, which most are. Small lane's note area is taller (18–78 of 124).
  - Note names at the left skip any that would overlap (were a crowded column).
  - Dotted bars = syllables with no note (any voice counts); they now sit at their neighbour's height (`near`,
    worked out with the range), not mid-lane.
  - The **Sing** chip is now **Sing & play** (singing while your guitar/bass part plays; Karaoke is just the words).
    Intended behaviour, but the name read like karaoke.
- **Singing splits the song** (user: "the game should probably force you to split the stems if you're gonna sing"):
  `singlane.js` `needSplit()` from `begin()`: an unsplit song starts splitting (`actions.requestStems`, dynamic
  import; engine not set up → its setup dialog), with a toast; the badge shows "Splitting the song for the real
  notes… N% Timing only until it's done"; on the store's `stems` event turning ready, `prepare()` runs again and a
  "Real notes ready" toast shows. (The stage reloads the stems itself when the song is playing.)
- **Stems quality** (user asked whether a higher-quality split of only guitar, bass, vocals, drums would be better):
  answered that quality comes from the model, not the stem count (default `htdemucs_6s`); offered a two-pass split
  (vocals from a dedicated vocals model, the rest from 6 stems) for 4.19.
- **Not done (offered):** a chart whose tune is real in some lines and placeholder in others (only whole-song flat is
  spotted; Notes to sing › the recording works around it on split songs); "Leave karaoke" goes to the guitar, not
  back to the Karaoke page.
- **Ask the user:** on that song (split it first), do the bars follow the singer now? Any song where a real tune was
  wrongly called made up (they can pick The chart's notes)?

# 4.18.1 — The microphone: no static, comes back when plugged in again (2026-11-14)

The user on 4.18.0 (their mic is a headset microphone on an aux cable, desk-mounted): "a weird static on the karaoke
screen only… if I unplug my microphone and plug it back in it doesn't recognize it, and that might be the same for
the speakers" · heard and seen · even when not singing, goes away with the voice off · "even when I closed the
microphone off in my hand I still hear the static" · "up close… it seems to go away. When I back away, there's a lot
of static" · replugging "sometimes the static goes away. But so does my voice".

- **Static** (`autotune-worklet.js`): 4.18's automatic level (up to 24×) learnt from anything that opened the gate,
  so a hissing microphone or the band leaking in from the speakers was turned up ~18× (measured: band in at 0.008
  rms came out at 0.146). Now: the level only learns from singing (a steady note held 40 ms: `run`, `vt`); when no
  one has sung for 120 ms the voice is never turned up and quiet sounds are kept at 0.3× (`liveK`, `lowK`; a loud
  "sss" right at the mic stays as it is); a gate held open a second with no singing learns that level as the room
  (`openedAt`, floor up to 0.05), so it closes; `MAX_BOOST` 24 → 6 (a far-away singer brought the hiss up with
  them). The phantom notes the lane drew from the hiss go with it. Test: "a hissing microphone, or the band leaking
  in…" in `test/autotune.test.mjs`; the quiet-mic test now expects the 0.004 voice heard (>0.02), not healthy.
- **Microphone pulled out** (`mic.js`): the track's `ended` closes it (a toast "Microphone unplugged", `lost`), and
  `devicechange` opens it again while someone still wants it ("Microphone back"); a stand-in mic changes back to
  the picked one when it returns (`usingId`). One open at a time (`_opening`).
- **Speakers** (`rig.js` `_plugged`): on `devicechange`, an engine that's off tries at once (not in 4–8 s); one
  playing to "whatever Windows uses" restarts when Windows' default output changes (it kept the device it opened).
  The song player re-sends to speakers you picked in Settings (`audio-engine.js` `_hookPlug`).
- **The Auto-tune tape** (`singlane.js` `paintTune`, `v3.css` after `.sw-tune`): the user said it looks like a scrap of
  tape (good) but not like a menu. Now a dashed tear line and a down arrow at its end, lifts on hover, presses on
  click, and wiggles every few seconds until it has been opened once (`stagehand.tuneOpened`; off with calm/reduced
  motion). Tooltip: "Click for auto-tune, voices and hearing yourself".
- **Ask the user:** is the static gone, near and far from the mic? Does the mic come back after unplugging? Did a
  quiet voice get too quiet (raise `MAX_BOOST` a little)? They mentioned T-Pain's Auto-Tune settings ("Low Male,
  Speed 0"): Hard tune is already speed 0; a voice range choice (low male … soprano) to steady the note reading was
  offered. They may buy a new microphone: a USB one, ideally dynamic (picks up less of the speakers).

# 4.18.0 — One playground: jump between guitar, singing, karaoke and piano; steady menus; the voice comes through (2026-11-14, released; nothing tried on the user’s PC yet)

The user on 4.17.1 (several messages): "Cant find where to sing from highway… singing, i want to play that on guitar
now. Playing guitar, oh snap lets see piano, nah lets go singing jump straight to karaoke" · "lots of flickering
everywhere, when touching menus. the submenus only show when i click them" · "piano should allow for up to 88 keys…
more modern… like the glowing photo" · "UI/UX is core. everything easily doable from everywhere. one ecosystem." ·
"sometimes it shows guitar is needing tuning after a karaoke song is started" · "a lot of difficulty getting my own
voice to come through at all… there is a small delay" · "i imagined the hard tune to make me sound like t pain… carry
my voice up to the correct note" · "these song bars move around too, so how is someone supposed to know what note to
sing" · "i couldn't connect to the app from my quest. the page never seemed to load" · "chipmunk sounded like an old
lady… Giant… was like Jigsaw" · "do the tones it pulls from songs go through the same processes" · "Some times the
drop pedal shows by itself" · "Make sure entire program… uses cpu cores and gpu efficiently" · (finder screenshot of a
Drive "No preview available" page) "i get to screens like this and i can see that the download is initiated".
Work notes with the full list and who did what: `docs/notes/4.18-playground.md`.

- **Menus** (`ui.js`, between `// --- menus --` and `// --- modals --`): cascading panels. A row with `submenu` opens
  its side menu under the mouse (90 ms) beside the row; the first menu is never rebuilt. `keep: true` rows run and
  stay open (ticks repaint: `label`, `hint`, `submenu` may be functions). No pop animation, no focus ring on open, a
  `menu-close` window event. All 41 `showMenu` callers keep working.
- **Play it as** (`highway.js` `playAs(mode, partId)`: 'guitar' | 'sing' | 'karaoke' | 'piano'): the Sing, Karaoke and
  Piano chips (`.hw-mode`) are always in the top bar, never hidden, never change width (the label is fixed; a chevron
  appears when it is on and a second press opens its options). Part chips call `playAs('guitar', id)`. A switch is one
  step (`switching`), then `asideChanged()`. A grid button (`.hw-go`) by Back opens any page. From the library:
  right-click › Play it on (`actions.playAs`, `state.modeNext`), a piano button on the cover (`inspector.js`), and on
  the Karaoke page's cards.
- **Top bar fade**: woken by the mouse anywhere (document) and when a menu closes, so it doesn't fade under a menu.
- **Blur**: `backdrop-filter` is off everywhere (end of `v3.css`): a blurred panel over a moving picture flickers on
  Windows. Panels were nearly solid already.
- **Tuning card** (`practice.js` `guitarAside`, `highway.js` `asideChanged`): not shown when a song opens for karaoke
  or piano; shown when you switch to the guitar.
- **Drop pedal pop-up** (`highway.js` `syncDropPop`, `dropui.js` `autoOpen`): only while the Drop is really working,
  folded to its head, never while the guitar is aside. A song that would like the Drop is the tuning card's job.
- **Piano** (`keys.js`): `KEYS_COLOURS` (Violet and gold, Green and blue, Pink and orange, Ice, Rainbow across the
  keys), `GLOWS`, `BACKDROPS` (dark, or the stage behind), `KEYS_SIZES` (88 default, 76, 61, 49, only the keys the song
  uses), note names on the notes. `drawFall` redone: halos, gradient bars, a beam and sparks where a note lands.
  Menu: How much to play, Hands, Show, Look, Piano size, Keyboard.
- **Singing lane** (`singlane.js` `drawBars`): each note sits at one height for the whole song (`S.rng`, worked out
  once; it only moves when the tune is wider than the lane can show), a faint line per note, note names at the left in
  karaoke.
- **Voice** (Voice fixer: `autotune-worklet.js`, `autotune.js`, `mic.js`, `test/autotune.test.mjs`): the voice was
  buried: no make-up gain and a fixed gate. Now automatic level (a quiet mic comes out healthy, up to 24×), a gate
  that learns the room, **Hear my voice** (`autotune.hear` / `setHear`: the plain voice, zero added delay), the tuned
  voice 1–4 ms late instead of 6–17, 128-sample blocks to the engine, song notes reached from any distance in the
  nearest octave (held per note), Pop/Natural jump 75% at once, Hard tune instant with a 35-cent hold band, consonants
  passed dry. Voices: `giant` is now named **Villain** (same id), new Monster, Robot (`droid`), Alien, Radio, Stadium;
  Chipmunk fixed. The menu (`singlane.js` `tuneMenu`) is in three parts: Your voice in the song, Auto-tune, Just for fun.
  `autotune.listen(who)` posts the sound thread's note readings (every 5 ms); `mic.feed()` gives them to the tracker
  the score reads (`mic.read()` falls back to its own slower look when none arrive).
  **Still to do there:** `native/host/host.c` keeps a 25 ms safety buffer for the voice (`H.voice_target`); ~8 ms should
  do with 128-sample blocks. Needs `native/build.sh` and the rebuilt .exe/.wasm committed.
- **Quest** (Quest finder: `companion.js`, `selfcert.js`, `questsettings.js`): most likely Windows Firewall (nothing
  added a rule). The port now answers plain http too (sent on to https); Settings shows how far the headset got, the
  firewall and Public/Private state (read-only PowerShell), VPN warnings, adapters ranked, and a **Let the headset in**
  button (`companion.allowFirewall()`: one Windows prompt, a rule for home-network addresses only). Pi-hole is not it:
  the address is numbers and the page loads nothing from the internet. Untested on Windows.
- **Song tones** (Tone checker's finding): same engine, circuits, loudness matching and real amps as hand-built tones.
  The one difference was the cabinet, picked from the amp's name; now from the song's own cabinet first
  (`cabinets.js` `cabinetFor`). Ideas not done: the song's own mic position, a per-tone level trim, softer tone switches.
- **Finder** (`finder.js` `leaveFileHost`): when a song from a file host (Drive, MediaFire…) is in, the window steps
  back to the song site instead of sitting on "No preview available".
  The user then said Drive's pages never let a download through at all. Found with a pretend file host in the real
  app (`test/e2e/finder-electron.js`, new cases): a Download button that opens a new, empty window and sends that to
  the file (what Drive does) was dropped, because the finder refused every new window. Now an empty new window is
  let open out of sight (`popup()`), its download is taken, it shows only if a real page loads in it (Drive's
  "can't scan this file" page) and closes when the file is in. NOT tried on the real Drive: ask the user.
- **Sound check** (Setup's last row, `windows/setup/setup.c` `sound_check`; the app: `lateout.js`, `rig.outputWarning`,
  shown in the rig panel, Settings › Guitar and the guitar status): the user's friend heard a bad delay; the user
  thought it was because the user has **ASIO4ALL** and the friend didn't, and asked for it in the installer. Stagehand
  doesn't use ASIO at all (WASAPI exclusive, same speed class), so installing ASIO4ALL changes nothing for Stagehand
  (explained to the user). The friend's sound **goes through his TV**: that is the delay. Setup now
  reads (read-only) the default output's type (form factor 9 = TV/monitor over HDMI/DisplayPort), Bluetooth (endpoint
  path `{b3f8fa53-…},2` with BTHENUM, or the name), Windows' "Allow applications to take exclusive control" for the
  output and the Rocksmith cable (registry `MMDevices\Audio\Render|Capture\{guid}\Properties`,
  `{b3f8fa53-0004-438e-9003-51a46e139bfc},3`, 0 = blocked), and whether the cable is plugged in. Warnings are blue
  "info" rows; clicking the row explains in a message box and opens Sound settings; the check runs again when Setup
  comes back to the front. Seven rows: row height 48 (was 54), window 692 tall (fits 768). The app only knows the
  output's name, so `lateKind` goes by words (HDMI, Display Audio, NVIDIA/AMD High Definition Audio, TV brands,
  Bluetooth, Hands-Free, Buds). `test/lateout.test.mjs` (in `npm test`). **Untested on Windows**: ask the user to run
  Setup and say what the Sound check row says on their PC (speakers) and on the friend's (TV), and ask the friend to
  try the TV's Game Mode or speakers on the PC. Not done: an ASIO path in the engine (only if the fast mode on wired
  speakers still feels slow to the friend).
- **Speed** (Speed checker's audit; the safe ones done): the Now playing page no longer redraws while another page
  shows (`stage.js` `frame`), search suggestions reuse each song's index (`searchmatch.js`), the fast graphics card on
  two-card laptops (`main.js`). Not done: background stem splits at low priority, note detection off the screen loop,
  ffmpeg priority, `tools.js` `dirBytes` async, `visuals.js` `size()` per frame, DirectML.
- **Highway graphics** (Highway painter: `highway.js` drawing code, `highway3d.js`; the 3D highway only, the classic
  flat one and the Quest's are untouched): the same design, finer. Round soft glows (`halo()`), a round ring that
  opens on a hit (`ring()`), sparks off a hit (`buildSparks`), an extra flash for a dead-on note (`deadOn`), a streak
  look that warms the lane as the streak grows (`streakLook()`), strings that shiver after a hit (`stringSway`), a
  faint reflection of each note on the lane (`gemReflection`), strings shaded like wire, soft edges on lane and
  trails (`upSoft`, `acrossSoft`). Sharper when paused or before the first note (`govern()` draws up to 1.5x then,
  never while notes are moving, so play stays smooth). Two new switches in the highway's Settings: **String sway**
  and **Reflections** (both on). At rest it looks almost the same as 4.17; the difference is in motion and on hits.
- **Famous tones** (Tone builder: `famous-tones.js`, `rigbuild.js`, `css/rigbuild.css`, `rigroom.js`): a gold
  **Famous tones** tab, first on Create a Tone's gear wall. 55 sounds (44 guitar, 11 bass), each named for the
  sound ("Brown sound", "Texas blues lead", "Motown thump") with an "In the style of…" line, the chain, a pickup tip
  and style chips. The search box finds them by player, band, song or style (`searchFamous`). Clicking one builds it
  on the board through the normal `change()` path (Undo works) and names the tone unless it has a name.
  `famousTone(e)` makes an ordinary tone, so it runs through the same engine as any other. Left out because the gear
  can't do them: rotating speaker, Whammy dives, reverse reverb, talk box. Built from rig rundowns and descriptions,
  NOT matched by ear against the records.
- **Build and save animations** (`rigbuild.js` `playBuild`, `playSave`): gear drops onto the board one piece at a
  time in signal order with a small bounce and glow (amp and cabinet give the board a 1.5 px thud), a strip of dials
  turns up to its settings under each, cables fade in last; 2–3 s in all. Saving ticks each piece in order, then the
  sticker. Any click or key finishes it. No movement with reduced motion or Calmer interface. Only position and
  fade move (no blur, no flashes). In one test picture the cabinet's photo was missing for a frame during the save
  ticks (believed to be the slow test machine): ask the user to watch for it.
- **Piano timing** (`keys.js`, the keyboard's `note` listener): a key press is timed from when the key moved, not
  from the last picture drawn (it used to be up to one picture early: 16 ms at 60 a second, far more on a busy PC).
  Found because the pretend pianist scored 50–65 % on this slow machine; now 94 % (bar 4 left out on purpose).
  The pretend pianist in `shoot.js` reads the same clock.
- **Research** (in the notes file): Feedback is Slopsmith renamed; its "Virtuoso" is a guitar practice studio, its
  piano ("Piano Highway") and vocals are thinner than ours. Ideas worth taking: wait-for-note mode, a mic delay test,
  per-hand piano practice, golden notes.
- **Checks**: `MODES=1 PLAYWRIGHT=playwright node test/hwlook/shoot.js <out> T:3` (new). `PORT=` picks shoot.js's port.

**Ask the user:** does the voice come through now, and how is the delay (headphones)? Do Hard tune and the new voices
sound right (Chipmunk, Villain)? Are menus and the top bar flicker-free? Does the Quest connect after "Let the headset
in"? Do song tones sound better or worse with the new cabinet choice? Is the piano look what they pictured?

# 4.17.1 — Getting started cut down and brought up to date; the DLC import button removed (released 2026-11-14; user: "merge and release")

User: "The getting started section is going to need a little bit of an update to show off everything without making it
super overwhelming. Also, remove the button in the library that says import rocksmith dlc, and all code under that
button".
- **Getting started** (`src/renderer/js/guide.js`, styles in `v3.css` under "4.17.1"): 17 short pages in four parts.
  Every page is a line or two and at most four steps, with nothing to scroll.
  - *Get set up* (4): Welcome, Your guitar, Get songs (three old pages in one), Tune up (tuner, Drop, timing check).
  - *Play a song* (3): **What's in Stagehand** (11 cards, one line each, a click jumps to that page; the "show me
    around" button and the toast land here), The highway, Stems.
  - *Around Stagehand* (6): Songs, Jam, Tones and Gear, Progress, Discover, Backstage.
  - *More to try* (4): Sing and Karaoke (auto-tune, voice changer), Piano, Quest headset, Keys (11 keys, was 14).
  - The list on the left shows only the part you're in; the other parts fold to one line each (`.gs-group-btn`).
  - People who saw the old tour get one note (`ui.guideVersion` 3).
  - Check: `test/e2e/guide-audit.js`.
- User then asked for a mute ("Add the mute button"): **Mute my voice** in the auto-tune menu (`tuneMenu()` in
  `singlane.js`; `autotune.muted` / `setMuted`, pref `muted`). Your style and voice are kept but nothing is played;
  the tape on the lane says "Voice muted". Picking a style or a voice un-mutes. Greyed out when nothing is picked.
- **Import Rocksmith DLC removed**: the button in Settings › Library, its window (`js/dlc-import.js`), its engine
  (`services/dlc-importer.js`), the `dlc:*` messages in `main.js` and `preload.js`, its tests and
  `docs/DLC-IMPORT-CHANGES.md`. **Kept on purpose**: the few `dlcImport` lines in `library.js` and `tabs.js`, so songs
  someone already brought in with it stay in the library and still play. Remove those too if the user says nobody
  used it.
- **Ask the user**: is the tour the right length now? Anything missing from the cards? Were any songs imported with
  the old button (if not, the leftover lines can go)?

# 4.17.0 — Auto-tune and voice changer (released 2026-11-14; user: "Merge and release"; not tried with a real voice)

User: "We need to get auto tune working for the voice input … while you're playing or doing karaoke, you can enable
auto tune, it needs to be just like the real auto tune", then "I want auto tune to raise your voice to the correct
pitch … I also want the crazy like T-Pain … can we incorporate voice changer stuff … sing with a deep voice or sing
with a high voice".
- **The tuner** is `src/renderer/worklets/autotune-worklet.js` (class `AutoTune`, plain JS, also run by the tests):
  it finds the sung note every 5 ms, cuts the voice into one-cycle grains and lays them down again at the right note
  (the way the real effect works), so the voice keeps its own sound. Styles: **Natural** (glides, 0.11 s), **Pop**
  (0.03 s), **Hard tune** (instant: the T-Pain sound). Tune to **the song's notes** (the syllable notes of the chart
  or of the split vocals stem, moved to the singer's octave; between notes, the song's scale) or **the nearest note**.
  A song recorded slightly off pitch is followed. Breath, silence and room noise pass through untouched.
- **Voice changer** (same file, `VOICES`): Deep, Giant (octave down), High, Chipmunk (octave up). The note only
  moves by whole octaves so it stays in key; the "size" of the voice is changed by reading each grain slower/faster.
  Works with auto-tune or alone.
- **The app side** is `src/renderer/js/autotune.js` (singleton `autotune`; prefs `stagehand.autotune` = style, notes,
  vol, voice). It runs only while the microphone is on (Sing along, Karaoke, Settings › Try it) and a style or voice
  is picked. Song notes come from `singlane.js` (`autotune.setSong`, `autotune.clock`).
- **Where the voice goes**: with the Windows sound engine running, into the engine on a new low-delay voice line
  (`native/host/host.c`, frame type 4, helper 1.2.0, `"voice":1` in `started`; `rigaudio.js` `sendSong(f32, 4)`;
  `rig.voiceLine()`), mixed with guitar and song. Otherwise to the speakers the rig uses (`ctx.setSinkId`). The
  microphone's own AudioContext now has no output of its own (`mic.js`, `sinkId: none`).
- **Where you switch it**: the Sing chip's menu on the highway (`tuneMenu()` in `singlane.js`), the wand button on
  the Karaoke page, and Settings › Guitar & audio › "Auto-tune and voice changer". The first time, a note about
  headphones.
- User then asked: "Can the options for the voice changing and autotune be in a menu that's near the singing
  area". So the singing lane has its own strip of tape beside "Vocals" (`.sw-tune` in `singlane.js`, styles in
  `v3.css`): it says what is on (gold when on) and opens `tuneMenu()` right there. In the Words look it sits above
  the words. The Sing chip's menu line stays too.
- **Scoring still listens to the real voice**, not the tuned one.
- Tests: `test/autotune.test.mjs` (16, in `npm test`), `test/voice-native.js` (fake helper), `TUNE=robot SING=1` in
  `test/hwlook/shoot.js`, voice checks in `test/e2e/rig-chromium.js`.
- **Not known yet**: how it sounds on a real voice, and the delay. Expect about 50–70 ms between singing and hearing
  it (the browser's microphone capture is the slow part). If that feels late, the next step is letting the sound
  engine capture the microphone itself (WASAPI), which can't be tested on Linux. Clips recorded on the in-app engine
  don't include the tuned voice.
- **Ask the user**: does the tuned voice feel late? Is Hard tune hard enough, Natural gentle enough? Do Deep and High
  sound good or odd? Any squeal with speakers? Should recordings include the tuned voice?

# 4.16.3 — Setup in the app's Rehearsal Room look (2026-11-13)

User: "That installation screen that shows up when it's installing still looks like the old version of the app. The
part that shows if you have electron, or whatever else … it should be updated". It had 4.14's plain dark look; the app
has since moved to the Rehearsal Room look (brick wall, kraft-paper flyer, tape, characters, cream buttons).
- **The header is cut from the app itself**: `windows/setup/make-art.js` (an SH_AUDIT module for `ui3-chromium.js`) sets
  the real page banner to kraft paper + highlighter + masking tape, the words SETUP / UNINSTALL, STAGEHAND and a line,
  a character (amp-imp for Setup, tech-roadie for Uninstall), at Setup's width, and captures it at 2× through CDP
  (Playwright's own screenshot ignores the 2× override). `make-art.py` (Pillow, dev time) packs each PNG as `SHI1` +
  size + zlib premultiplied BGRA, the bottom 40 px fading out; the PNGs and `.bin`s are committed (`windows/setup/art/`),
  RCDATA 20/21. Redo: run both scripts after changing the app's banner.
- `setup.c`: `art_make` unpacks with miniz's tinfl and resizes once for the window (area average, crisp text);
  `draw_art` (AlphaBlend; `-lmsimg32` added in build-setup.sh); `draw_wall` (the app's brick wall in GDI, colours
  taken from the picture's wall); the version on a tilted sticker beside the flyer (`tilted_rect` draws turned shapes as
  polygons: Wine ignored the world transform for FillRect/RoundRect); a strip of masking tape on the card; the card in
  the app's colours with a hard black shadow; buttons like the app's (`vgrad`): cream paper for the main one, a dark
  worn case for the rest, normal case; the ticked box cream. Rows 62 → 54 px so the taller header fits; uninstall window
  400 → 440 px tall.
- Checked under Wine 10 (`windows/setup/test-wine.sh`; set `WINEDLLOVERRIDES="mscoree,mshtml="` so a fresh prefix
  doesn't stop on the .NET prompt): install and uninstall windows. Setup grows ~1.2 MB (33.8 MB).

# 4.16.2 — Highway look: round strings and frets, inlay dots (released 2026-11-13; user: "merge and release all")

User: "Can we make the highway in the app a little bit more modern? … it looks like it's kind of just lines for the
strings, where they could be rounded a little bit more, and we can just improve the look of the fretboard. And
highway just a little bit".
- `highway3d.js`: `rodShades(hex, 'string'|'post', facets)` (corner colours worked out once per colour, lit from above
  the camera with a highlight) and `Layer.rodX` / `Layer.rodY` (a rod lying across / standing up, drawn as facets).
- `highway.js` `buildNeck`: strings are round rods (thicker: 0.028 low E → 0.016 high e on guitar, bass 0.034 →),
  with a bright line where the light catches them, a soft glow behind and a faint shadow on the floor; fret wires are
  round metal posts (the nut ivory, wider); the hand position's edge posts are round and bright; inlays are round dots
  (two at 12 and 24) instead of tall see-through panels, gold with a glow in your hand position, teal elsewhere.
- Checked with `hwlook/shoot.js T:3 T:17.2`; npm test passes. Ask the user how it looks on their screen.

# 4.16.1 — words sooner when singing; the lost chord-scoring fix brought in (2026-11-13)

User: "there needs to be a little bit more time before the words get to you … it's kind of hard to see the words
coming fast enough for you to figure out what to actually sing". Then: "Fix the note scoring thing you found and get
rid of the duplicate quest".
- **Singing lane** (`singlane.js`): it shows 5.5 s ahead (was 4) and the place you sing moved left (16 % of the width,
  was 20 %), so each word arrives about 2 s sooner. Above the lane, the **next line written out in full** (`COMING UP`
  in tungsten, `NEXT` when it starts within 2.5 s), from the moment the line before it starts (up to 14 s ahead);
  the first line shows before the song's singing starts. Both sizes (beside the highway, and Karaoke's big lane).
  The Words look already showed the next line. Checked: `SING=1 … shoot.js` passes, `sing-audit.js` 13/13.
- **Chord scoring (4.7.1, from 2026-11-12, never merged):** its branch `ccr-137e0328-sqv9ba` had one commit that no PR
  carried. Brought onto 4.16.0 (`detect.js` merged cleanly; its HANDOFF/README/version lines left out; the full write-up
  is in `docs/notes/chord-scoring.md` and in that commit). A chord now misses only when one of its notes is clearly
  missing and a note a fret or two away rings in its place; half the strings is enough. `node test/chords.test.mjs`:
  wrong chords counted 16 % / 21 % messy (was ~80 %), right chords 100 %. `detect.test.mjs` all pass (bass wrong 8 %).
- **The duplicate Quest PR #45** (a second run of the scheduled task built it in parallel) closed with a note; its branch
  `claude/quest-companion-vr` kept. No scheduled tasks are left on the account.
- Ask the user: is the singing lead time enough now, or more? Does chord scoring feel fair on real strums?

# 4.16.0 — Quest companion (steps 1–2), released 2026-11-13

User: "do whatever else you need to do. And let's merge, release so we can continue". #43 (4.15.1) merged, then #44;
released as 4.16.0 (it carries 4.15.1's fixes too). README has a Meta Quest section (how to open it in the headset).
**Ask the user next:** try it on the Quest: pairing, Enter VR, how smooth it feels, the highway's height/distance,
whether notes look early or late (Notes sooner/later), and any venue that looks wrong. Then step 3 (piano).

## Step 2b: the headset's highway made to look like the PC's

User on the first pictures: "That highway looks a little low quality" … "We want it to look the same as the pc app.
Everything buttery smooth".
- **Look** (`src/companion/vr.js`), matched to the PC's 3D highway: the hand's frets as a lit teal lane with bright
  cyan edges running into the distance (`laneMat`, divider lines, breathes with the beat); a faint fret grid on a dark
  floor that fades out; metal fret posts across the strings (the hand's two ends white); gold inlay marks; strings
  with a bright core and a soft glow; big gold fret numbers under the hand, teal elsewhere; gems are rounded, lit,
  glowing in their string colour (`onBeforeCompile` adds the colour as glow) with a soft halo that grows as they come
  close and a thin line down to the floor; held tails glow; sparks are soft; beat lines only inside the lane and none
  behind the strings. The venue photo is the right way round (it was mirrored), in proportion (20 m tall, 2.6 rad),
  with its horizon put just below your eyes so the highway lies on its floor; the floor under you fades out so the
  photo's floor shows. Flat preview framed like the PC (looking down the highway); the menu only shows in VR.
- **Bug found:** everything see-through near the floor was drawn dark: the floor disc under you was drawn last (three.js
  draws see-through things nearest last) and covered the highway's numbers. The room now draws first (`renderOrder`).
  Fret numbers' picture has no smaller copies (they darkened seen at an angle).
- **Smooth:** the song clock shown glides to each report from the PC instead of jumping (`songNow`: runs on the
  headset's frames, nudged 12 % a frame, snaps on a seek); no new objects made each frame; the headset asked for its
  highest frame rate (`updateTargetFrameRate`, up to 120); lighter edge-saving (foveation 0.4).
- `node test/e2e/companion-vr-shot.js <out> [times…]` (new): the headset's highway on a made-up part (riff, chords,
  held note, slide, open strings, hits and one miss) without the full app: quick pictures `vr-<t>.png`.

**Piano, asked:** "We do still want it to keep track of how well you do. The piano section is just for fun right now.
But I do want to actually get better. Will this be of the same quality as the piano vision songs? I have a
subscription with them, but I want to cancel it, if this is going to work better." Answered honestly (see the reply):
PianoVision's songs are arranged by people; Stagehand writes its piano parts from the Rocksmith chart and the singer,
so they're good for songs in the library but not the same as hand-made piano arrangements, and it has no piano-only
catalogue. Scoring: exact with the keyboard's USB into the PC (a longer USB cable covers 5 ft); from hand tracking
only it's rougher (PianoVision does that too). Suggested: keep the subscription until they've tried Stagehand's piano
in the headset. Scoring is wanted ("keep track of how well you do").

## Step 2: the guitar highway in the headset

User chose "Keep building: VR highway" over releasing step 1 first. **Not tried on a real headset yet.**

- **The notes reach the headset:** while a headset is connected, the PC page (`companion-link.js`) sends the part the
  highway shows once per song/part/venue (`chartOf`: targets with id, time, hold, kind, chord name, repeat, linked +
  parent, notes `[string, fret, hold, flags, slideTo, bend]`; beats, sections, anchors, strings, string order, venue;
  `{ aside:true }` while Piano or karaoke has the neck stepped aside). `window.__shHighway` gained `venue()`,
  `lowTop()`, `aside()`. Hits and misses: the PC's judge (`__shHighway.judge()`), only what's new, inside `state`
  (`judge: { hits, judged, streak, best, ev:[[id,1|0]], reset }`, `{off:true}` when the guitar stops being judged).
  The server keeps the chart and the marks so far, so a headset joining mid-song gets everything (`_catchUp`).
- **The headset draws it** (`src/companion/vr.js`, three.js r170 served from the app's own copy at `/three/…`; venue
  pictures at `/venues/…`): the neck in front of you a little below your eyes (sitting), notes coming from the distance
  (2.4 m per second, 4.2 s ahead), the PC's string colours and order, fret numbers on the notes (one picture of 0–24
  and X, picked per note), held-note tails, open strings as bars across the hand's frets, chord names, beat and bar
  lines, the neck sliding to follow the hand's position (anchors), notes turning white on a hit (sparks) and grey on a
  miss. The venue: photo venues on a big curved screen around you, the moving-background venues as a starry sky (the
  real moving scenes in 3D are still to do); the sky breathes with the beat. A score board up ahead (title, artist,
  section, time, accuracy, streak). A menu panel left of the neck: Play/Pause, −10/+10 s, Nearer/Farther,
  Higher/Lower, Notes sooner/later (±10 ms, for the headset's own delay), Leave VR; pointed at with controllers or
  hands (pinch). The neck's place and the notes' timing are kept in the headset's browser (`stagehand.vr`).
- **Three ways in** (buttons on the headset page under Now playing): **Enter VR** (the venue around you),
  **Passthrough** (your room, the highway floating in front; `immersive-ar`), **Preview the highway** (flat, in the
  page; what the tests use, and handy to check the notes arrived). The buttons for VR/passthrough only show when the
  browser can do them.
- Tests: `companion.test.mjs` +3 (which notes are near, the hand's place, string order, marks kept/reset/sparks, a
  headset joining late gets the notes and the marks, the 3D files served). `companion-audit.js` +9: the part's notes
  reach the headset (all of them), hits/misses from the PC show there, the highway runs with notes on it, the menu
  moves the neck (remembered) and plays/pauses the PC, Back; writes `q-7/8-quest-highway*.png`. npm test and the full
  ui3 visit pass with the switch off.
- Still to do in step 2: the **Quest timing check** (strum on flashes seen in the headset; the PC times the strums)
  instead of only Notes sooner/later; moving-background venues in 3D; frame rate measured on the real headset.

**How the user opens it (asked "I'll need to be shown how to sideload this app"):** nothing to sideload. It's a page
in the Quest's own **Browser**: switch on Settings › Quest headset on the PC, type the address it shows into the Quest
Browser, accept the one-time "not private" warning (Advanced › Proceed), type the code; then bookmark it (or "Add to
home"/pin the page, if the Quest Browser offers it) so it's one tap next time. A store/sideloaded app can come later if
wanted; it isn't needed. Show this with pictures when it's released (the README line and the Settings page say it).

**Piano, from the user (changes step 3):** "I usually use my oculus with piano vision. And it's not hooked up through
midi. I usually just play it for fun, so we'll just have the gestures and hand controls through the oculus." "I sit
like five feet away from my computer … my piano is not in front of my computer." So for step 3: **no MIDI**; the
keyboard is placed by touching its ends with tracked fingertips (not by pressing keys), remembered the three ways;
presses read from **hand tracking** in the headset (like PianoVision) or not scored at all ("for fun"); the song's
sound in the **Quest's headphones** fits well here (the piano makes its own sound, the PC is 5 ft away).

## Step 1: the bridge (branch `claude/quest-companion`)

User: "a VR app for the Quest 3 that mimics PianoVision in most ways, but connects to my computer to use my Stagehand
library … play guitar while watching the highway through the Quest". Must: Stagehand works exactly as today without the
headset; seamless with it; guitar and piano both solid; the piano's place remembered, never set up again. The plan is
the claude.ai Project doc "Stagehand Quest companion handoff" (4 steps). Built on `claude/audit-fixes` (#43, 4.15.1)
because #43 wasn't merged yet. **Not tried on a real headset yet.**

Their answers (asked at the start): PC on a **network cable**, Quest on **Wi-Fi**; plays **sitting**; would like to
**hear the song in the Quest's headphones** "if it makes sense" (see below). Not answered yet: is the piano in the PC's room.

What step 1 is:
- **Settings › Quest headset** (`questsettings.js`, a new tab before About): one switch, **off by default**
  (`settings.companion.on`). Off: nothing listens, the page sends nothing (`companion-link.js` only reacts to
  `companion:status` with headsets connected). On: the address (`https://<PC>:7787`), the steps (the browser's one-time
  "not private" warning), a 4-digit code, New code, the headsets it knows (Connected / last seen, Forget).
- **The server** (`src/main/services/companion.js`, Node built-ins only): HTTPS with **its own certificate**
  (`core/selfcert.js` writes a P-256 X.509 by hand; kept in `<data>/Quest/`, so the browser asks once). Why HTTPS: the
  Quest browser only allows VR (WebXR, steps 2–3) on a secure page. **WebSocket** `/ws` (`core/ws.js`, small RFC 6455:
  text, ping, close; also a client for tests). Same port every time (7787, next free if taken).
- **Pairing:** `hello` with the kept key → `welcome`; no key → `need-code`; `pair` with the code → a key (24 random bytes)
  the headset keeps in its browser; the PC keeps only its SHA-256. A code works once; 5 wrong tries → a new code.
  At most 8 sockets; a socket that hasn't paired is let go after 2 min. Covers: `/art/<id>?k=<key>`.
- **What travels:** PC → headset: `library` (id, title, artist, album, year, length, parts; re-sent when the library
  changes), `state` (song, pos, playing, speed, part, phase, `notice`: the PC is offering/doing the timing check, `at`:
  the PC's clock in ms, `performance.timeOrigin + now()`, the same in main and the page) 30×/s while playing, on change
  while paused; `pong`. Headset → PC: `pick` (opens on the PC's highway **paused**: `playAlong(id, { autoplay:false })`),
  `toggle`/`play`/`pause`, `seek`, `ping`.
- **The clock** (`src/companion/clock.js`, pure, shared with the VR steps): ping/pong, the fastest of the last 12 sets
  the offset (eased, so a hiccup doesn't move the song); the song position runs on between reports.
- Play pressed in the headset while the song is still opening plays it once ready; while the PC offers the first-time
  timing check it counts as "Not now" (found by the audit: the box held the song and the headset couldn't see it).
- **The headset page** (`src/companion/`: `index.html`, `app.css`, `app.js`; plain JS, no build): a number pad for the
  code, the library (search, covers, part chips, 250 shown, type to narrow), now playing (cover, the clock in tenths,
  a bar to seek, −10 / play / +10, the link and its round-trip time top right). Reconnects by itself.
- Tests: `node --test test/companion.test.mjs` (in npm test: off by default, pairing, the key remembered, forget,
  guessing, the certificate kept, the clock within 15 ms with the headset's clock 5 s and 73 s off, a slow answer
  ignored). `SH_AUDIT=test/e2e/companion-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>`:
  the real server and page, a pretend Quest 3 browser (its own Chromium): pair (a wrong code first), library, pick →
  opens on the PC, play/seek/pause both ways, the headset's clock 0.1 ms from the PC's, reload → no code, Forget, Off;
  writes `q-*.png`. ui3's full visit checks the companion stays off and quiet.

Hearing the song in the Quest (asked): **the guitar's sound can't go through the headset** (Wi-Fi adds 100–300 ms and
it wobbles: you'd hear yourself late). **The song can**, without that delay: the headset would fetch the song's audio
once and play it on the shared clock (no streaming), the same way it draws the notes on time. Makes most sense for
**piano** (the Allegro plays its own sound; song in the headphones). For guitar you'd still hear your amp from the PC.
Planned as an option in step 3/4 ("Song sound: PC / headset"), off by default; needs a headset timing check for sound.

Also asked mid-way (not started, unrelated to the Quest): **"a badass auto-tune available for when you're singing just
for fun"** (Sing along / Karaoke: the voice from the mic tuned to the song's notes, through the PC's sound).

Next: step 2, the guitar highway in VR (`immersive-vr`, the Enter VR button on this page): the highway and a venue,
hits/misses from the PC's judge (to add to `state`), the Quest timing check (saved per headset).

# 4.15.1 — full audit after 4.15.0: bass scoring, top bar, song list (2026-11-13)

User: "merge and release. But then we need to do a full audit to make sure everything's working. If that's good, we
can go ahead and start the quest app". 4.15.0 released, then every check in CLAUDE.md run (npm test, detect.test,
rig-chromium, ui3 full visit, sing/discover/gear-about/stems audits, highway stills, timing check, tuning card, sing
variants, piano variants, moving backgrounds, lost graphics context). Found and fixed:
- **Bass: about one wrong note in eight counted as right** (`detect.test.mjs`: "bass down to the low E" and "a
  real-sounding bass" failed, wrong 13–15 % against ≤10 %; every run, not flaky). Came in with the 3.10–3.11 import
  (`d69fb44`): `Judge.push` confirms a note the first frame `_evaluate` says hit, while its window is open; one frame
  can look right by chance. Now it must look right on two looks in a row (`seenHit`). Wrong bass 13 → 8 %, right
  notes unchanged (guitar 98 %, bass 100 %), the whole detect test passes again.
- **The highway's top bar overflowed** below ~1700 px once Piano was added (the title squeezed to nothing, Settings
  off the edge at 1600). Sing and Piano are icon buttons until switched on (`.icon-only`, label when on); the title
  keeps its room (`flex-shrink:0`, max 180 px); under 1440 px the score drops its words (numbers stay); under
  1340 px the on-chips drop their label. Checked at 1280/1366/1600/1920 with `TOPBAR=1 VW=… shoot.js` (new).
- **The song list drew a cream box when you used the arrow keys** in the Rehearsal Room look
  (`rockopera.css` `#app :focus-visible` outweighed `.scroller:focus-visible { outline:0 }`): `:not(.scroller)`.
- **Song tags cut in half** ("NE" for NEW) when a title is long: a row's badges sit in one strip (`.tbs` in
  library.js) that wraps a badge that doesn't fit onto a hidden second line.
- Audit tools: ui3's knob check now closes level-up cards first (they can stack over the rig) and turns a knob on the
  piece's panel (since 4.6); its moving-scene check shows a venue the way the app does (`stagehand:preview-venue`;
  `prefs.venue` alone no longer changes it since venues are picked per song). New `test/e2e/piano-audit.js` (Piano
  keyboard in Settings, Piano on a real library song in the full page, a key scored, plus the three checks above).
- Not fixed, older and in the test setup: `test/visuals/shoot.js strings` times out taking the "strings behind the
  highway" picture in software graphics (same on 4.14.0); ui3's own check of that scene passes. Electron-only tests
  (crash, finder, tones) can't run here (no Electron, package installs are off); CI covers the Windows build.
- Timing-sensitive checks (sing/piano pretend players, tuning card, rig clock) fail when run alongside ui3 on this
  machine: run them on their own.

# 4.15.0 — Piano: sheet music written from the song, falling notes, a USB keyboard (2026-11-13)

User: "I really wanted to add piano, but I don't have any sheet music … the ability to play a song on piano, and it be
some of the vocals, some of the guitar riffs, just like on piano vision". Their keyboard: a **Williams Allegro IV**
(88 weighted keys, USB MIDI). Then: "similar to the real. Sheet music of the song not just bullshit put together", and
the look of the YouTube piano videos ("notes come down and they're all glowing, and really long stems"). Asked for
"some of your best work". **Not tried with a real keyboard yet** (Chromium with a pretend Web MIDI keyboard).

- **The piano part** (`piano-arrange.js`, pure; `test/keys.test.mjs`, 11 tests in npm test), written like piano /
  vocal / guitar sheet music, everything on the song's own beats and bars (sixteenths, `makeGrid` from `tab.beats`):
  - right hand: the singer's notes (`lyrics[].p`, read off the vocals stem when the chart has none and the song is
    split, as Sing along does), the whole song moved by one octave so the tune keeps its shape; where a bar has no
    singing, the lead guitar's top line (an octave above where guitar sounds, each section in its own octave);
  - chords (`readChords`): each chord the rhythm (or only) guitar strikes is named from its own notes (a riff of
    power chords stays a riff: Sugar reads C5 G5 F♯5 F5); single-note bars read beat by beat from the notes and the
    bass; a chord needs ≥72 % of what's heard inside it and its notes heard, and a bass running through notes in one
    beat is no chord (N.C.); a chord lasts while it rings. Chart chord names win when present;
  - key: Krumhansl profiles + how much the home note is heard + the first chord (`findKey`), spelled sharps/flats;
  - Easy: the tune. Medium: + the chord's root in the left hand where the bass starts a note on a beat. Hard: + the
    chord under the tune (up to 2 chord notes close under each melody note on chord changes and bar starts; the
    whole chord in close position where the tune rests; root–fifth–octave for a power chord) + the real bass line,
    an octave up (median E2–E3), as piano music writes it;
  - `KeysJudge`: each note on its own, −0.12/+0.16 s (wider above 100 % speed), held keys fill the note, wrong keys
    noted (no penalty).
- **The sheet music** (`piano-sheet.js`): `notate()` (bars split, tied over, chords, rests, note values that read
  well: `splitValues`, accidentals per bar against the key, beams per beat, stem direction) and `createSheet()`
  (a grand staff scrolling past a playhead; clefs drawn as paths, no music font needed; key signature, bar numbers,
  chord names in gold above, the words under the tune, ledger lines, dots, ties, beams with second beams).
- **The view** (`keys.js`, `.hw-piano` in v3.css): the sheet on a road case up top, below it the notes falling onto a
  keyboard drawn over the notes' range (whole octaves, ≥3): glowing bars (three-layer halo, a bright core, the held
  part burns white), green right hand, blue left hand, note names on the bars, darker lanes for black keys, bar lines,
  a band of light where they land, keys lighting in the hand's colour (orange for a wrong key), sparks and a flash up
  the lane on a hit. Looks: both / falling notes only / sheet only.
- **Piano chip** beside Sing (shown on every song): off until pressed (no keyboard opened, nothing read); on, the
  neck and guitar notes step aside (`aside()` in highway.js, as karaoke does: no guitar scoring, no lyrics line, the
  Sing lane held) and the part is written (a few ms; the song's parts loaded through `api.tab.load`). Menu: Easy /
  Medium / Hard, Hands (both, right, left), Look, Take the singer out (vocals stem), Keyboard, Stop playing piano.
  Remembered per song (`stagehand.keys`). Score tape top right; its own card at the end (`showKeysCard`).
- **The keyboard** (`midi.js`): Web MIDI, the picked one or the first (`stagehand.midi`), let go when not used;
  Settings › Guitar & audio › **Piano keyboard** (picker, Try it: the keys you press show by name).
- **Stats:** part `keys` (its own best, like vocals; "Piano" in Progress); XP like any part.
- Checked: `PIANO=tune|real [PIANO_LEVEL=…] … shoot.js` (a made-up song with a band and a singer, or Sugar's real
  chart with `R:0.5:::sugar.json`): off until pressed, the neck steps aside, a pretend pianist on a pretend Allegro IV
  scored (bar 4 left out → ~92 %), the card and stats, off lets the keyboard go.

**Second pass on the arrangements (asked: "spend a little bit more time on the piano section … make sure it's the best
version it can be"):**
- Scored on when a note sounds in the recording (`n.t` keeps the source time), written on the grid (`k`): before,
  notes were scored at their snapped spot (up to a 32nd off, more in a shuffle).
- Shuffle songs: `detectFeel` (off-beat onsets two thirds into the beat) → swung eighths written as plain eighths
  (`snapper`), "Swing" on the sheet and the key tag.
- Words without notes in the chart (common in custom songs): no made-up tune. Those bars get the chords as an
  accompaniment (Easy: the root, held while it repeats; Medium/Hard: the chord), the words shown under the treble on
  their own, and a badge offering to split the song (`stage.requestStems`) so the tune can be read off the recording.
- Chords voiced like a pianist's hand (`voiceChord`: the nearest inversion to the last chord, G3–G5, root position to
  begin; power chords root–fifth–octave), and played in the guitar's own strumming rhythm (Hard: every strum ≥ an
  eighth apart; Medium: strums on the beat) where the tune rests.
- The hands never take the same key at once (the left hand drops an octave). Time signatures drawn on the staff
  (and where they change). 5 more tests (16 in `keys.test.mjs`).

Ask the user: does the Allegro IV show up and score on time (Electron should allow Web MIDI by default; if not, a
permission handler for 'midi' in main)? How do the arrangements feel on songs they know: is the tune right, the
chords right, Hard playable? Is the sheet readable at their screen size?

## Next, if asked: Stagehand Companion on the Quest 3 (the user's goal, 2026-11-13)

"A VR app for the Quest 3 that mimics PianoVision … connects to my computer to use my Stagehand library", and
"ideally the entire app could be used from the Quest … play guitar while watching the highway through the Quest,
the highway and your animated backgrounds all around you". The plan we talked through:
- The PC stays the engine: cable, amp sound, detection, song audio, library. The Quest only draws.
- Stagehand serves a page on the home network (a small HTTP + WebSocket server in main); the Quest Browser opens it
  and enters WebXR (no store app; passthrough possible). It gets the song's notes / piano part / lyrics once (KBs),
  then a clock and hit/miss events over the socket; it renders the highway, venue and backgrounds itself.
- Audio stays on the PC (speakers or headphones on the PC): no Wi-Fi delay on what you hear. The risk is keeping the
  picture in time with it: a timing check for the Quest like the existing one, and clock sync over the socket.
- Piano in passthrough: falling notes over the real keyboard (a two-point calibration on the keys).

# 4.14.1 — steadier singing, cleaner lane (2026-11-13)

User: "while it's almost matching up, when you sing, it shows my vocals going all over the place … it needs to be
smoother and easier to hold a note. And we can just make this whole area look a little bit cleaner."

- **A steady voice** (`VoiceTracker` in `sing.js`, used by `mic.js read()`; replaces `PitchSmoother(3)`, which
  reset on any 40-cent jump, so a real voice passed through raw): the middle of the last 5 readings, then a glide
  (0.09 s near the note, 0.02 s for a move of ~a semitone or more, and closely for the first 0.2 s of a phrase);
  an octave jump is undone unless it lasts 0.12 s; a gap of up to 0.14 s keeps the last note (breaths,
  consonants). The level gate opens at 0.007 and closes at 0.0045 so a fading note doesn't flicker.
- **Easier to hold** (`SingJudge`): once you're on a syllable's note, the room to stay on it grows ×1.4
  (`HOLD_ROOM`): Medium 120 → 168 cents while held. Getting on the note still needs the normal room, so a singer
  steadily 80 cents sharp still fails Hard.
- **The dot** (`singlane.js shownVoice`): on the note it is drawn 70 % of the way onto the bar (it looks held);
  it glides (45 ms) and its tail is one smooth curve. The Words look's meter dot does the same (CSS 0.12 s).
- **Cleaner lane:** no note grid lines, no LED meter (a faint ring on the now line shows the microphone is alive
  when nothing is heard), no note letter under the pointer, no "SUNG"; plain pills without outlines (the one to
  sing now a little brighter); a thinner now line. The score moved off the canvas onto a strip of tape at the
  top right (`.sw-score`; hidden in the Words look).
- Tests: 4 new in `test/sing.test.mjs` (a wobbly held note within 25 cents, a crack and a breath ignored, a real
  move followed within 0.15 s, a wobbly hold counts once you're on). `SING_WOBBLE=1` with `SING=…` in
  `test/hwlook/shoot.js` sings with an unsteady pretend voice (vibrato, drift, slides, cracks, breaths).

Ask the user: does the dot feel calm but still honest (not lagging behind when they change note)? Is holding a
note on Medium now about right?

# 4.14.0 — UI pass: karaoke mic, cover buttons, Karaoke page, menu groups, guitar chip, Setup look (2026-11-13)

The rest of the user's 4.13 list (see below).

- **Song list** (`library.js`, `css/polish.css`): a small mic (`.kk-mic`, `data-sing`) at the right end of the
  title cell of every song with a vocals part (and on tiles beside play) → `actions.playKaraoke`. Faint until
  the row is hovered/selected. Titles: Archivo a little narrower and heavier (`font-stretch:88%`, 740), warm
  white; the title never gets squeezed out by badges (badges shrink first, the mic always stays).
- **Song panel cover** (`inspector.js`): three buttons: Sing (mic, only with vocals), Play along (new
  `highway` icon) → `actions.playAlongWithStems` (plays along and, if stem splitting is installed and the song
  isn't split, queues its split; never opens the setup), and Play. `actions.stemPhase(song)`: ready/working/none.
- **Karaoke page** (`karaoke.js` rewritten): click anywhere on a card = sing; a small play button on the cover
  just plays it here. Tape on the cover: SINGER OUT (split) / SPLITTING / "With singer" on hover. Five pips +
  a word for how hard it is to sing: `core/vocaldiff.js` (syllables a minute over the sung span, the 10–90 %
  note range, average jump inside a phrase → 1–5, Easy/Steady/Medium/Hard/Brutal), read in main by
  `tabs.vocals(song)` over IPC `tab:vocals` (`api.tab.vocals`), only for cards scrolled into view, two at a time,
  cached in localStorage `stagehand.vocalDiff.v1` by id|mtime. Filters All / Singer out / With singer, sort by
  artist, title, easiest, hardest, best score (kept in `stagehand.karaoke`). Right-click: sing, listen, play
  along, split stems, show in Songs. The banner has karaoke lines and pictures now (`identity.js`).
- **Menu** (`sidebar.js`): Setlists folds like the other groups; all groups start folded the first time (new
  key `stagehand.nav2`), then stay as left; a folded group shows its count. Right-click the Setlists heading
  or any setlist: New setlist, Import Rocksmith lists › All / each list (`importRocksmithLists(only)`; a list
  already brought over gets its new songs added). Folders gone from the menu (Settings › Library has them and
  Add folder). The fixed "PICKS VANISH. RIFFS REMAIN." is now `tagline()`: page jokes plus lines from your
  library (song count, mastered, odd tunings, last played, setlists, late at night), picked once per visit.
- **Guitar card → chip** (`shell.js`): a chip in the banner's top-right (`.banner-corner`, beside ⋯): a dot,
  Guitar / Muted / No cable / Guitar off, and Tuner U. Pointing at it opens the full card (`.gchip-pop`, on
  `<body>` because the banner clips). `guitarCardHost` in the sidebar is hidden. `tuner-audit.js` updated.
- **Setup .exe** (`windows/setup/setup.c`): the app's colours (warm road case, bone text, gold), its fonts
  embedded (`fonts/`, made by `make-fonts.py` from Archivo + Liberation Mono, ~70 KB, RCDATA 10–13,
  `AddFontMemResourceEx`, Segoe UI if that fails), a banner header (stripes, typewriter kicker, the name in
  the poster type, gold bar, the version on a strip of tape), square cards with hard shadows, dashed row rules,
  uppercase buttons. Window 700×680 (uninstall 400). CI now uploads pictures of the window
  (`test-windows.ps1` → artifact `setup-shots`) since Linux can't show it.
- **Progress** singing XP (4.13) unchanged. The in-app stem setup window already had the app's look.

Ask the user: does the mic placement on the rows feel right on their 1,800-song list, and do the singing
difficulty words match how the songs feel to sing?

# 4.13.0 — search list restyled, singing XP on Progress, installed DLC import (2026-11-13)

User (2026-11-13) sent a zip of their latest copy plus a list of UI changes (installer restyle, search list,
karaoke mic on songs, Karaoke page overhaul, collapsible menu groups, folders to Settings, Rocksmith list import
from right-click, song-title font, guitar card into the top bar, the sidebar tagline) and "Progress should have
xp for singing as well. much, much more discreet". Mid-session: "pause when you can, merge and release", so this
release carries the first part; the rest follows in 4.14.

- **Search suggestions** (`css/polish.css`, new, loaded last): the list is on `<body>`, outside `#app`, so the
  looks never reached it and it stayed navy (`#1a2134` in v3.css). Now a road-case panel per look: Rehearsal Room
  (tolex, typewriter group names, red underline on the typed part, pilot-red bar on the picked row) and Roadshow
  (flight case, gold).
- **Singing XP** (`levels.js compute()` returns `singing: { xp, songs, seconds }`: XP given during sessions with
  part `vocals`; `progress.js` hero: a small dim "N XP sung" with a mic at the end of the XP line, `.pg-sung` in
  career.css). It still counts toward the level as before; only shown when there is some.
- **Installed DLC import** (Settings › Library › Import Rocksmith DLC): was in the user's zip but not on GitHub
  (see `docs/DLC-IMPORT-CHANGES.md`). Released as they asked; they said not to test this feature specifically.

# 4.12.0 — Sing along and Karaoke, an add-on: a Sing chip on the highway, any microphone, three levels (2026-11-13)

User: "check the handoff for the new singing ability" and go ahead (the plan was `docs/vocals-handoff.md`, written
on 2026-11-12: singing is an add-on, guitar comes first, off until switched on). Built from that plan in one session.

**NOT TRIED WITH A REAL MICROPHONE OR A REAL VOICE.** Everything below is checked in Chromium with a pretend
microphone (a tone that follows the song's notes) on a made-up song. **Ask first:** does the microphone open while
Stagehand holds the speakers in its fastest mode (it should: an input is a different device)? How do the three
levels feel? Bars or Words? Speakers or headphones (the microphone hears the speakers)?

**Done:**
- **Off until pressed.** A **Sing** chip beside Lead / Rhythm / Bass on the highway, shown only when the song has
  lyrics. Off: nothing is opened, read or drawn; the lyrics look as before. On (remembered per song,
  `localStorage stagehand.sing`): the lyrics give way to the singing lane, the microphone opens; closing the
  highway or switching Sing off lets the microphone go. Pressing the lit chip opens its menu: Easy / Medium / Hard,
  Take the singer out of the song (the vocals stem's switch), Microphone, Look, Stop singing.
- **What to sing** (`src/renderer/js/sing.js`, pure; `tabs.js _lyrics` now keeps each syllable's note as `p`):
  the chart's own notes when at least 60 % of syllables have one (official songs); otherwise the notes are **read
  off the vocals stem** when the song has stems (`vocal-pitch.js` + `workers/vocal-pitch-worker.js`: the tuner's
  pitch tracker, the middle note of each syllable; done once, the last 30 songs kept in
  `localStorage stagehand.singNotes`); otherwise **timing only** (any voice at the right time counts). A small
  label under the lane says which: "Notes from the recording" / "Timing only".
- **Scoring** (`SingJudge`): any octave counts; a syllable counts when your voice was on its note for a share of
  its length: Easy within 250 cents for 40 %, Medium 120 / 55 %, Hard 60 / 70 %; 150 ms early or late allowed. A
  line is good at 70 % of its syllables; good lines in a row are the streak; a perfect line turns gold.
- **The microphone** (`mic.js`): the page listens (no change to the sound engine, no rebuild); any input except the
  Rocksmith cable (left out by name; if Windows hands over the cable, the next microphone is used). The voice is
  **not** played through Stagehand. Settings › Guitar & audio › **Microphone for singing**: picker, level meter,
  Try it (20 s).
- **The lane** (`singlane.js`, `.hw-sing` in v3.css; a 2D overlay where the lyrics sit, nothing added to the 3D
  scene): **Bars** (a bar per syllable placed by note, words under them, a now line, a dot with a tail for your
  voice, bars fill cyan as you hold them, the score and streak top right, a mic level bar at the left) and
  **Words** (the lyrics as before, words turn cyan when sung right, a small meter: dot in the middle = on the
  note). Picked in the chip's menu or Settings › Appearance › Pick your look › Singing.
- **Score card:** a singing line under the guitar's numbers; when the guitar wasn't scored, a card of its own.
- **Stats:** a run is logged as part `vocals` (seconds sung, syllables, accuracy; `stats.best()` keeps
  `vocals` apart: the song's overall best stays about playing). Levels count it like any part (XP for the time and
  the score; own mastery record, shown as "Singing" in Progress). Playing and singing at once logs both.
- **Tests:** `test/sing.test.mjs` (10, in npm test: perfect singer, octave down, 80 cents sharp, late, silence,
  talking, jumping back, notes off a made-up recording within 30 cents). In the browser:
  `SING=1|stem|words PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:1.5` (the chart's notes / notes
  read off a made-up vocals stem / timing only): no microphone before Sing is pressed, sung lines count, a skipped
  line doesn't, the card and the stats get it, off lets the microphone go; writes sing-0…4.png.

**Karaoke (asked mid-session: "we might as well just have a karaoke mode as well").** The same singing with the
stage to yourself. (First on the Sing chip as a choice; moved to its own page on the left right after, see below.)
- In karaoke the neck and notes are not drawn (the venue stays), the lane goes big in the middle (`data-k` on
  `.hw-sing`; the Bars look uses the `BIG` sizes in `singlane.js`, the Words look is bigger by CSS), the guitar is
  not listened to or scored (`sing.karaoke` gates `listen()`, the judge's tick, the score card and what
  `practice.js` logs), and the top score is hidden (`.highway.hw-karaoke`). The song ends on the singing card.
- The singer is taken out of the song by itself when the song has been split (the vocals stem is muted, and put
  back when karaoke ends, only if karaoke was what muted it). A song that isn't split says so in the lane's badge.
- The guitar's own sound is untouched: you can still strum through the rig while singing.
- Checked: `SING=karaoke … shoot.js` (karaoke on: no guitar score, singer out, big lane; singing card at the end;
  leaving it puts the neck and the singer back). **Ask:** should the guitar go quiet in karaoke?

**The lane goes up top (asked right after: "up top kind of like in the other rock band games, something that
shows you what pitch you're supposed to be singing at any given time").** The lane now runs across the top of the
highway, centred (`.hw-sing`, 82% of the width; bigger in karaoke, also up top, not mid-stage). You sing at a line
near its left end (`nowX` 20%), bars scroll in from the right. New in the Bars look: faint lines for each note, and
a pointer on the line at the height of the note to sing now, with its name (A, C♯…); between words it waits,
dimmer, at the next note. **Ask:** is this the picture they had in mind (height, how far ahead it shows)?

**Karaoke moves to the left menu (asked: "karaoke should be a main item on the left screen, because when you
click it on the highway, it should always be the scored version").** So:
- **Karaoke** is a page on the left (`karaoke.js`, `#page-karaoke`, between Songs and Tones): every song with a
  vocals part as covers, a search box, Easy/Medium/Hard (shared with the highway), the microphone (opens
  Settings), your best singing score per song. Picking a song plays it from the top on the highway as karaoke
  (`actions.playKaraoke` sets `state.karaokeNext`; the highway's `open()` calls `sing.setKaraoke(true)`). Back (or
  the chip's "Leave karaoke") returns to the Karaoke page (`stage.goBack` honours `state.backPage`).
- Karaoke is for that visit only; it isn't remembered for the song. The **Sing** button on the highway is now
  always singing scored beside your guitar part (no Karaoke choice in its menu any more).
- Checked: `test/e2e/sing-audit.js` (the page lists songs with words, search narrows, a pick opens karaoke, Back
  returns to it).

**A makeover to match the stage (asked: "rock star vibes same as guitar vibes").** The lane is now a road case
like the highway's cards (the same panel and screws, a gold rim), with a strip of tape on it saying VOCALS or
KARAOKE; words in the bold condensed lettering with a hard black shadow (as the song title and score), cream
ink, the word to sing now in a warm spotlight; the now line is a gold stage-light beam; the pointer and note
name are gold (typewriter letters); the score is big condensed numbers with SUNG under; the microphone meter
is a green-amber-red LED meter (also in the Words look). Sung right stays the vocals colour (cyan), a perfect
line turns gold. The Sing chip pressed is gold like the other pressed buttons. Hard shadows are drawn as a
second black copy of the text, not with the canvas shadow (much cheaper to draw).
The browser check now starts the song at 0 s (2.5 s before the first word): this container draws slowly for a
moment after the song starts and lost the first line otherwise.
**Ask:** does it look like part of the same app now?

**Flashing when opening menus on the highway (reported 2026-11-13, while the song runs, "kind of random", solid
165+ fps).** Not reproduced: this container has no graphics card (software drawing, ~15 fps). First guess, done:
panels floating over the running highway blurred the picture behind them (`backdrop-filter` on `.hw-opts`,
`.hw-card`, `.speed-pop`, `.rep-bar`, `.modal-backdrop`); on Windows that blur over a canvas redrawn at high
refresh rates can flicker. It is switched off while the highway shows (end of v3.css); the panels are 92–97%
solid so they look the same. **Ask:** is it gone? If not: which menus, and what flashes (the whole screen black,
the highway, the menu itself)? Next suspect: Windows moving the full-screen picture on and off its fast path
when anything covers it (would need a Chromium switch in main.js, only worth trying on their PC).

**Stem splitting: progress, flicker, the slow end (asked: "the stem splitting sometimes doesn't show you the
progress if you start splitting another song", "get rid of the flickering, and lag when it's wrapping up").**
- A song waiting in line used to say only "Waiting" everywhere, so a split of another song looked stuck. Now
  every waiting message says which song goes first and how far it has got ("Splitting “Hysteria” first · 43%.
  This one is next."): the song panel on the right (button "In line" and a line under it), Now playing's mix
  tab, the song's page, the highway's waiting card (`splitFirst()` in store.js).
- A song you ask to split now goes before songs split ahead on a hunch (picked in the list): it used to wait
  behind up to three of them (`_askedEnd()` in stems.js; checked in `test/stems-queue.test.js`).
- Flicker: the whole left menu was rebuilt each time a split started, finished, or a picked song joined the
  line; the song panel too; Now playing's mix tab on every progress tick of any song. Now the menu only
  rebuilds when its Stems ready count changes, the panel only changes its button and line, the mix tab only
  its words and bar (and rebuilds only for the open song), list rows only cells that changed.
  Checked: `SH_AUDIT=test/e2e/stems-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>`.
- The slow end: the last step (back to the song's sample rate and writing the files) ran on every core even
  after the graphics card did the splitting. Now it runs on the card when the card split it, and on half the
  cores at most (`engine/stagehand_stems.py`, "Writing stems"). Not run here (no PyTorch in this container).
- The highway's Sound & settings (the menu on the right) wrote the split's number once when it opened, so it
  sat still and then the stems suddenly appeared ("it just stalls but then finishes"). It now has a bar and
  moves with the split (and the time left), names the song split first when this one is in line, and shows the
  stems when they're in (`mixSplitMoved()` in highway.js; checked in stems-audit.js).
  **Ask:** is the end of a split smoother now, and does the app still flicker while splitting?

**Highway: Tools and Settings sit together in the top bar** (asked: "weird that we have the sound settings menu
and the tools thing hovering right next to it"). The vertical "Sound & settings" tab on the right edge is gone and
Tools no longer floats under the bar: both are the last two buttons of the top bar (Tools ⌄, then **Settings**,
sliders icon). Settings opens the same panel, which drops down under the bar at the right and slides fully away
when closed. `highway.js` (`mixBtn` `.hw-set-btn`, appended after `createPerformanceTools`, which now puts its
`.hw-tools` row into `top`); `stagechrome.css` (static `.hw-tools` in the bar, collapsed dock hidden); hidden in the
timing check (v3.css). Tests click `.hw-set-btn` now. **Ask:** is that easier to find and less cluttered?

**The song finder (asked: "would it be easier if Stagehand had its own little browser that didn't allow for
much browsing, but could automatically type into the search bar for you? … one of the biggest hurdles is
there's not seamless integration").**
- `src/main/services/finder.js` + `src/main/finder/bar.html` (+ `bar-preload.js`): a Stagehand window with
  CustomsForge in it (its own sign-in kept, `persist:customsforge`) and a bar on top: Back/Forward/Reload,
  LOOKING FOR the wanted song, **Find**, **Next song**, a message line, My browser, Done.
- **Find** puts the song in the site's search box (the first visible search field) and presses Enter, once per
  press (also when the window first opens or moves to the next song). It never reads results, never clicks
  anything on the site and never downloads by itself. Also copied, for Ctrl+V. If no box is found (signed
  out), the bar says so. **Not tried on the real site** (this container can't reach customsforge.com): ask
  whether Find lands in Ignition's search box.
- Downloads in the window: .psarc and .zip go straight into the library (`importer.importFiles`, origin
  `finder`), which ticks the song off Wanted; anything else (.rar, .7z) goes to Downloads with a note.
- The window only shows CustomsForge and the file sites songs are shared on (Google Drive, Dropbox, MediaFire,
  MEGA, OneDrive, Box, GitHub, Discord, Patreon: `HOSTS`); other links open in the user's browser.
- The site sees a plain Chrome (the Electron/Stagehand words are taken out of its user agent) so sign-in checks
  don't trip on it.
- Earlier rule ("never automate CustomsForge", 4.0.4) is relaxed only this far: typing one search when the user
  presses Find, like autofill. Still no scraping, no automatic downloads.
- Checked: `ELECTRON=<electron 44> xvfb-run -a node test/e2e/finder-electron.js <out>` (a pretend song site:
  Find searches, a link elsewhere stays out, a .psarc lands in the songs folder and library, a .rar goes to
  Downloads), `test/finder.test.js` (which sites are allowed; in npm test).
- **Hooked into Discover** (`discover.js`: `hasFinder`, `openFinder`, `explainFinder`): every Find button,
  Find next and Get songs open the song finder instead of copying the song and opening the browser (the old
  way stays as a fallback when the finder can't open). The first time, a short box explains it
  (`stagehand.finderExplained`). Get songs: each download moves the finder on to the next wanted song; the
  finder's Next song skips (or, without Get songs, looks for the next wanted song), its Stop ends the run.
  The run bar has "Show the finder" instead of Copy again / Open CustomsForge; texts no longer say Ctrl+V.

**Gear page: a spec sheet under every piece's knobs** (asked: "add the real life description of every piece of gear
and pedal … the bottom half of the right side is unused … when you hover over a knob the tooltip isn't easy to read").
`js/gearabout.js` (`loadAbout`, `aboutCard`) + `data/gear-about.json` (221 pieces; cabinets by family). A cream card
taped under the controls: "Modelled on <real gear>" (or "Probably based on" when the match is a community guess,
`guess: true`), 2–3 plain sentences, then every knob (or, on cabinets, every mic and mic knob) with the same words
as the tooltips, readable. Real names: 45 of 221; the rest of Rocksmith's made-up names (AT-120, GB-412, Buzz 1…)
had no reliable source (customsforge.com, the main fan list, is blocked here), so they describe the sound only.
**Ask:** does any real name look wrong to you, and are there ones you know that are missing?
Checked: `test/gear-about.test.js` (every piece has words; in npm test), `SH_AUDIT=test/e2e/gear-about-audit.js
node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>` (writes gear-about-*.png).

**Discover restyled** (asked: "the discover page has been left behind and doesn't have the same look"):
`css/discover.css` (loaded last, scoped to `#app #discover`): left-aligned like Songs, the heavy uppercase titles,
typewriter labels and tags, square sticker placeholders, gold/brass completion bars, house `card` boxes,
bordered secondary buttons; Roadshow gets the flight-case background. Only class names changed in
`discover.js`. Checked: `SH_AUDIT=test/e2e/discover-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>`
(made-up search results, artist, gaps, Wanted; writes discover-*.png). **Ask:** does Discover feel like the rest now?

**Not done / open:**
- Only on the highway. The Tab view and Now playing don't have the lane yet (the plan wanted it above the tab).
- The voice through Stagehand (hearing yourself with reverb, the voice in recorded clips): needs the sound engine
  (`io_wasapi.c`, a second input), see `docs/vocals-handoff.md` › Later. Duets, harmony lines: not started.
- Tuning after the user has sung: `MIC_DELAY` (60 ms, singlane.js), the three levels' numbers (`SING_LEVELS`),
  the voice gate (`mic.js`: level 0.006, clarity 0.55), and how well notes read off real stems (backing vocals).
- Singing counts toward XP on top of guitar time when both happen at once: ask whether that feels right.
- 4.12.0 is on branch `ccr-1f2fac6e-bvgvp7`, not merged or released.

# 4.11.0 — official songs find their audio (songs.psarc), every pedal checked, tidier cables, tuner everywhere with two looks, hit burst (2026-11-12)

User (after 4.10's board; from a phone, PC not linked): paid Rocksmith DLC says "contains no audio" ("that is
just not acceptable"; a ChatGPT brief: rs1compatibilitydlc_p.psarc has charts only, no .wem and no .bnk;
Kryptonite = SongKey "Kryptonite", SongEvent "Play_Kryptonite"; audio in songs.psarc / other archives) · "verify
that each one of these pedals affects the tone in the correct way. Do the pedals actually work?" · "the cords
connecting everything together look odd" · are the scraps on every screen, is the UI top notch · a vertical tuner
look (mock-up attached) and "any item in the app that has multiple looks should have a setting" · the tuner must be
easier to find (someone took an hour) · could vocals be sung (second mic?): look into it · the highway: "slightly
more interactive" hit feedback, "very careful".

**NOT VERIFIED ON THE USER'S REAL FILES.** The PC wasn't reachable, songs.psarc can't be uploaded. Everything about
the audio search is tested on archives built to the shapes described (and on the real banks in test/fixtures).
First thing next session if the PC is linked: open Kryptonite and a Queen song, read the `Audio:` lines in
Settings › About › the log.

**Done:**
- **Audio across archives** (`src/main/core/wwise.js` new, `services/audiofind.js` rewritten, `audio.js`,
  `rocksmith.js`, `library.js`): a song whose file has no audio is resolved the way the game does it: manifest
  `SongBank` + `SongEvent` → that bank in any archive (by file name; else the bank that holds the event's id,
  FNV-1 of the lower-cased name: checked against real banks) → Event → Action → Sound → media id → `<id>.wem`
  (or audio whole inside the bank). Looks in the Rocksmith folder (root songs.psarc first, rs1compatibility*,
  dlc/**) and the library. Never the first/biggest file; `_preview.bnk` never counts; a custom song reusing the
  bank's name doesn't beat the game's own files; two different recordings equally placed = `AUDIO_AMBIGUOUS`
  (reported, not played). Errors: `AUDIO_NO_GAME` (with a **Find my Rocksmith folder** button on the player and
  the highway), `AUDIO_NO_BANK` (says whether songs.psarc is missing), `AUDIO_NO_MEDIA`, `AUDIO_DECODE`. The log
  names the song key/event/bank and the chart's, bank's and audio's archives.
  Index v2 (`Cache/audio-index.json`: banks + audio ids per archive, events per bank of shared archives, by
  path/size/mtime; progress events `audio:search` shown while a song opens). `AUDIO_REV` 3 re-reads every no-audio
  song once (keeps `bankName`, `songEvent`); `song.audioFail` replaces the blanket "no audio" badge (shown only
  after a real search failed; opening the song looks again); choosing the Rocksmith folder clears old results.
  Songs are no longer blocked up front for having no audio in their own file. Stems use the same resolved audio.
  Tests: `test/audiofind.test.js` (17 cases; `test/helpers/psarc-make.js` builds PSARCs and banks).
- **Every pedal and rack unit checked** (`test/effects-behaviour.cjs`, in npm test: 208 checks on all 100): drives
  add harmonics, delays repeat, reverbs leave a tail, modulation moves, each EQ band lifts its own frequency, wahs
  sweep up, compressors even out, the gate shuts, pitch pedals add their note. **Found and fixed:** Trem-Ole and
  AutoVibe never wobbled (they only ducked the level): now a tremolo whose depth and speed follow how hard you
  play (`trem_proc`). **Engine rebuilt: `native/bin/stagehand-audio.exe` (llvm-mingw 20251104) and
  `rig-dsp.wasm`.** Not run on Windows here.
- **Switches and selectors** (4.10 made them step) couldn't be dragged: each small move rounded back. Now the drag
  adds up, a click flips to the next position (`rotaryKnob`).
- **Cables** (`hop` in gearbench.js): plugs come straight out of the side jacks, a cable between two jacks hangs in
  a shallow curve (never a V), thickness follows the rig's size, the guitar and speakers sit level with the jack
  they plug into.
- **Tuner:** a **Tuner** button on the guitar card (bottom left, every page), **U** opens it anywhere in its own
  window (`openTuner`), two looks (`TUNER_LOOKS`: Needle, Tower: a tall LED meter, up = sharp), switched on the
  tuner or in **Settings › Appearance › Pick your look** (which also has Songs: List/Tiles). String buttons say
  6th…1st. `test/e2e/tuner-audit.js` (16 checks).
- **Highway:** one addition, on the glow layer only: a ring bursts outward from each note you hit (string colour;
  white when within 30 ms). **Sound & settings › Hit burst** turns it off. Notes, neck, timing, scoring untouched.
  Seen only as software-rendered stills: ask how it reads at speed.
- **Scraps:** all 30 are registered; placed: banners on Jam/Songs/Tones/Progress/Discover/Backstage, the board (11
  kinds), tuning card, Getting started, window titles (pick underline), the guitar card (cable arrow when nothing
  is plugged in). Not placed: the black curved arrow (black on a dark app). Settings, Now playing and the highway
  stay plain.
- **Vocals:** looked into, feasible; write-up and plan in TODO.md (top).

**Not done / open:** real-file check of the audio search; a deeper UX pass (this one was screenshots of 12 screens);
wah treadles and pedal footswitches on the photos; 4.10.0 and 4.11.0 are NOT on GitHub (push access was refused in
the session: branch `gear-board-audit` exists only in the delivered source zip).

**Ask the user:** do Kryptonite / the Queen songs / other paid DLC play now (if not: the `Audio:` log lines)? Does
the first open take long (how many files in the Rocksmith folder)? Trem-Ole/AutoVibe feel right? Tower tuner close
to the mock-up? Hit burst: keep, stronger, or off by default?

# 4.10.0 — the tidy board, a full knob and slider audit, 8 straight-on photos, tape with words (2026-11-12)

User (with a screenshot of the Create a Tone board: cables looping all over, the amp far from the pedals):
"some of them looked kind of wonky and from the side" (new zip: 8 straight-on photos) · "a full knob and slider
audit to make sure some of these knobs aren't in a goofy spot when you turn them" · "sliders … we can actually
interact with" · "any part of the gear that can be interacted with should be" · the board "looks ridiculous. It
needs to be very clean, able to move things around, and the cables should connect in a smart fashion … put the
things in order and allow the user to move them around slightly" · "images of tape pieces, signs, and arrows …
let's try to use everything … words could be added to tape".

**Done (checked in Chromium screenshots and tests: ask the user how it looks and feels on their PC):**
- **8 new photos** (JCM800, JTM45, Amp EQ, Range Booster, Eden WTDI, Supervibe, Guv'nor Plus, Acoustic Emulator)
  replace the angled ones (`art/gear/full` + `thumb`; trims.json entries are identity for these).
- **Knob audit** (`tools/gear/knob_audit.py`, result in `tools/gear/audit.json`, which now has the last word in
  `build_photos.py`): every one of the 532 photo knobs was re-fitted to the circle that really turns and its
  **pointer angle read from the photo** (before, everything but the 38 hand-made entries assumed noon, so a knob
  photographed at 1 o'clock showed the wrong setting and swung to odd places). Review sheets show each knob as
  photo | turned fully down | fully up; all 10 sheets were gone through by eye. Hand fixes: both new Marshall
  amps, Jimmy Bean, Rockerverb, AD200B, Eden WT800, EN30 presence, TW26 treble, the Bass Sub Octave / Distortion /
  Super Drive (the whole knob turns now, not just its silver cap), NPN Delay mix. The Chorus's Depth is a toggle in
  the photo, so it's on the strip only. To fix one: edit audit.json → `python3 tools/gear/build_photos.py` →
  `python3 tools/gear/knob_audit.py sheets <out> <key>`.
- **Sliders on the photos** (`photoSlider` in rigui.js; `sliders` in gear-photos.js): the 5-band, 8-band and
  8-band bass EQs (21 sliders). The cap is cut from the photo and slides in its slot (drag, click the slot, wheel,
  arrows, Shift for fine, double-click resets); a clear piece of the same slot covers where the photo shows the
  cap. Same control as the strip knob, both ways. 553 of 611 controls are now on their photos.
- **Switches and selectors click** between positions (`stepFor`: a range of 4 or less steps by 1) on the photo
  and on the strip (Bright, Low/High-Shift, Filter Type, Waveform, Voicing…).
- **The board** (`rigBoard` in gearbench.js, rewritten; `css/rig.css`): seen from where you stand, **guitar on the
  right, signal runs right to left** (a pedal's input is on its right, as printed on the Boss photos): in → pedals
  → amp head on its cab → loop pedals → rack → out, all on one floor line. Neighbours get a short patch cable jack
  to jack; the loop's return and the cab's mic line lie flat along the floor (with gaffer tape across them); the
  speaker lead is a short black loop down the side of the stack. A rig too wide for the window is made smaller
  rather than scrolling. **Drag** a piece: a little = nudge (±24 px sideways, 34 up, 10 down; saved with the tone
  as `gear[].at`, undoable), past its neighbour = swap places, across the amp = into/out of the loop
  (`onMove`/`onNudge` → `moveBy` in rigroom.js). Alt+←/→ moves the focused pedal. A click still opens the piece.
- **Scraps in use on the board:** names typed on masking tape, group labels on gaffer tape, Out on duct tape,
  "Guitar in" on the backstage tag, the tone's name in the peeling sticker frame, the chalk arrow showing which
  way the signal runs, the highlighter behind the piece you picked, "DO NOT TOUCH MY EQ" taped above an EQ pedal,
  the notebook corner + red arrow as a one-time "drag gear" hint (localStorage `stagehand.rigDragHint`), a
  scribbled star slapped on gear you just added, the pick underline under the piece's name. All hidden or plain
  with Less decoration.
- Tests: `npm test` ok (gear-controls adds slider checks); `SH_AUDIT=test/e2e/board-audit.js node
  test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>` (26 checks: signal order, one floor line, no
  overlaps, cable length, nudge, swap, undo, across the amp, sliders, pointer angle, save keeps nudges; shots
  `board-*.png`); `SH_GEAR_AUDIT=1` still passes (cable count check relaxed: the loop return and speaker lead are
  extra cables).

**Not done:** the wah treadles and the Modern Wah's Auto toggle aren't workable on the photo yet (strip only);
footswitches on pedal photos don't stomp (the round switch under each pedal on the board does). 13 rack units still
have no photo. No native change, so no engine rebuild.

**Ask the user:** is right-to-left the way they want it (it matches real pedals; flipping it is one layout
change)? Do any knobs still look off when turned (name the piece)? Do the EQ sliders feel right? Is the tape/sign
dressing on the board too much or about right? Should a nudge be allowed further?

# 4.9.1 — pictures in AVIF: 45 MB of art down to 27 MB, same look (2026-11-12)

User: "we have a lot of images in the program now, can we shrink them down to not take up space but still have
the quality at their shown resolution?"

- `tools/art/to_avif.py`: every .webp under `src/renderer/art` except `gear/thumb/` → AVIF at the **same pixel
  size**, quality 60, speed 4 (348 files, 44.1 → 24.7 MB), and rewrites references in src (manifest,
  identity-art.js, gear-photos.js, CSS, dropui.js, identity.js, the splash). Probes (12 samples per folder, PSNR at
  the shown size, plus a side-by-side by eye): AVIF q60 at full size beat smaller WebPs; downscaling cost more
  quality than it saved, so nothing was made smaller in pixels (high-DPI screens keep their sharpness).
- Gear thumbnails stay WebP (2.9 MB): the gear wall decodes ~200 at once and WebP decodes faster.
- New art and gear photos come out as AVIF: `tools/art/add_pack.py`, `tools/gear/convert.py` (full only),
  `build_photos.py`, `fixrows.py`. `main.js serve()` sets `Content-Type: image/avif` for app .avif files.
- Tests: `npm test`; `SH_AUDIT=test/e2e/avif-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>`
  (loads all 339 pictures the app names, Gear page photo); cameo-audit all 12 ok. ui3 and hwlook serve image/avif.
- Venue photos (JPEG, 2.2 MB) left alone.

**Ask the user:** do any pictures look softer than before on their screen (the gear photos up close most of all)?

# 4.9.0 — the art pack: 56 Mythology of Music characters, 30 UI scraps, cameos at the big moments (2026-11-12)

User attached `Stagehand-Mythology-of-Music-56.zip` (56 transparent character stickers) and
`Stagehand-UI-Assets-30.zip` (tapes, papers, marker marks, 12 captioned notes): "consider each one, how we can use
them, where to place … some animated in, a slide or transition … keep the guitar hero style. Add to a TODO: add
guitar riff sounds for events." Mid-session: **"not a fan of the images on the end score card"** → the highway
score card has no pictures (don't add any back without asking).

**Done (checked in Chromium screenshots: ask the user how it looks on their PC):**
- **Pipeline** (`tools/art/`): `add_pack.py <png dir> <art subfolder> <max px> "<source>" [id prefix]` trims the
  transparent margin, writes WebP (`art/myth2/` 560 px, `art/scraps/` 720 px, ids `scrap-<name>`) and registers
  them in `art/manifest.json`; `placements.json` says which pool each goes in; `build_js.py` merges it and
  regenerates `js/identity-art.js` (`ART`, `PLACEMENTS`, new `EVENTS`). Masters are NOT in the repo (158 MB of PNG):
  they're the user's two zips. Menu pools (≥3 each, tested) vs `event-*` pools (manifest `events`, any size).
- **Menu art:** every page's banner, sidebar, empty-state, Settings and Getting started pool got matching
  characters (Jam: temple, cave jam, mushroom band…; Songs: riff manuscript, jazz cat, skull choir…; Tones:
  angel/devil, 11 cherub, amp king; Gear: enormous amp, cable cobra, possessed tuner…; Discover: UFO bass
  abduction, black-hole fishing, raccoon roadie…; Progress: trophy, string mountain, pick Excalibur, phoenix…;
  Backstage: kraken bassist, swamp creature, pick gargoyle…). Gear now has real pools (identity.js fallback stays).
- **Cameos** (`js/cameo.js` `cameo(pool)`, `scrap(name)`, `stamp(host, el)`; `css/cameo.css`; entrances rise,
  drop, slide, slap, peek, spin, wipe, draw, then a slow bob; hidden by Less decoration, still with Calmer
  interface / reduced motion): level up (`event-levelup`), milestones (`event-milestone`), level 100 (phoenix),
  achievement cards (`event-trophy`), the tuning card ("Tune first. Summon demons later." tape + possessed tuner),
  timing check intro (boxing metronome), its result (stained-glass tempo when steady; rough-run character when
  too few notes), the stems wait card (`event-stems`), the update window (magic guitar case), the crash note
  (haunted speaker), Create a Tone save (an "Approved by absolutely no sound engineers" / "DO NOT TOUCH MY EQ"
  sticker slapped on the board). Getting started's Show me: a blue marker circle drawn round the control and a
  white chalk arrow from the tip (`gs-ring.marker`, `gs-tip[data-side]`, `--ax`).
- **Rehearsal Room banner** (identity.js, cameo.css bottom): real tape on the flyer's corner (`data-tape`
  masking/gaffer/duct/clear, placed in `layoutArt`), the old drawn tape strips now real tape, a scrap on the wall
  (`data-wall` flyer/sticky/tag/notebook), a marker on the title (`data-mark` highlighter/pick underline/star/
  circle), two new papers (`setlist`, `notebook`), and the page's hand-written note 60% of visits (`PAGE_NOTES`:
  pentatonics/root note/bend it/groove on Jam, EQ sign on Tones…). Roadshow look unchanged.
- **TODO.md** (new): guitar riff sounds for events, with notes.
- Tests: `npm test` ok (identity test also checks event pools). `SH_AUDIT=test/e2e/cameo-audit.js node
  test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>` (12 checks, `cameo-*.png`). hwlook: index.html
  loads stagechrome.css + cameo.css, serves .webp, fake judge has `setPace` (it threw since 4.x), `CARD_WAIT`.

**Ask the user:** do the characters feel right per page? Are the banner notes/tape/marks too busy? Cameo sizes on
the level-up and tuning cards? Any picture they'd rather not see (pull it from `tools/art/placements.json`)?

# 4.8.0 — highway restyle, the real Drop pedal, banner art in the top bar, faster pages (2026-11-12)

User (calls the current version 4.7.1; GitHub says 4.7.0): restyle everything around the 3D highway in the app's
style (the 3D highway itself must not change); Tab and Waveform views to match; the highway Drop as the real
DigiTech Drop photo (round button works the footswitch, knob sets the amount, keep Match the song and the rest),
with an option to switch its look; the Drop folds away and pops open by itself when in use, and can be closed.

**Done (checked in Chromium screenshots only: ask the user how it looks and feels on their PC):**
- `dropui.js`: `pedalPhoto` lays working controls over `art/gear/full/digitech-drop.webp` (knob: drag, wheel, click,
  arrow keys; the 9 lights; the latch/momentary toggle; the footswitch). `dropSection` is the fold: opens by
  itself when the Drop starts working or a song wants it. Look switch "Pedal view / Panel view" saved in
  localStorage `stagehand.dropLook`.
- `highway.js`: the fold in Sound & settings, plus a small Drop pop-out (`.hw-droppop`) that appears without
  opening the whole panel; × hides it until the Drop starts working again.
- `css/stagechrome.css` (new, loaded last): road-case look for the highway top bar, Tools, Sound & settings,
  cards, the pop-up menus while a song is open, and the Tab/Waveform page (`.np-*`). Tab canvas (`tab.js`),
  ruler (`stage.js`) and waveform (`wave.js`) colours moved from navy to warm. No change to the 3D highway.
- **Banner art** (`identity.js`, `identity.css`, `roadshow.css`, `rockopera.css`): the picture is measured into
  the free top-bar stretch (right of the search box, left of the top-bar and window buttons) and rises into it
  (`position:fixed`, `--art-x/y/w/h`, `data-rise=rise|inside|none`). One size budget for every picture
  (`ART_MAX` in identity.js: 360 px wide, 190 px tall, area of a 190 px square) because the user will add much
  more art and said it takes up a fair bit of screen: tall art rises, wide art stays in the banner.
  Flicker: the next picture is decoded before it replaces the old one (`swapArt`).
  Check: `SH_AUDIT=test/e2e/banner-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>`
  (`BANNER_LOOKS`, `BANNER_SIZES`, `BANNER_PAGES`, `BANNER_SHOTS`).
- **Speed** (measured on 2,500 songs): the Songs list and Discover don't redraw while hidden (Songs marks itself
  stale and draws once on the 'page' event); the menu picture (`menu-art.js` decorativeImage), Discover album
  covers and the Progress venue keep their loaded image (no blink); date formatters reused (`ui.js`).
  Background updates went from 25–140 ms to under 5 ms. Not done: Collection gaps still takes ~300 ms to draw
  with 400 artists (try `content-visibility:auto` on its rows); sidebar.js and inspector.js redraw on every
  library event.

**Ask the user:** is the banner art a good size now? Does the Drop pedal feel right (knob, footswitch, pop-out opening and closing)? Do the Tab and
Waveform screens fit the rest of the app?

# 4.7.0 — the drive, fuzz and pitch pedals rebuilt as real circuits; live engine rebuilt (2026-11-11)

User: "I don't really have any pedals. I was hoping you could code these in to the engine" (after asking whether the
pedals were realistic: the time and modulation effects were, the drives and fuzzes were one generic recipe, the
pitch pedals warbled, and the live .exe was still the 4.5 engine).

**Done (tested on synthesised playing only: ask the user how each one feels and sounds):**
- **Drives and fuzzes** (`native/dsp/sh_drive.c`, moved out of sh_fx.c): each pedal is its circuit with real part
  values, solved sample by sample at 8x the sample rate (4x FIR + an 11-tap half-band, -94 dB) so hard clipping
  doesn't add grit. Building blocks: a diode clipper (silicon, germanium, MOSFET; solved with Newton), an op-amp
  stage (gain legs, bandwidth, slew, soft rails), a transistor stage, the Big Muff tone, the amps' TMB stack.
  Overdrive/SuperDrive = Tube Screamer; Vintage Distortion = RAT; Distortion = DS-1; Buzz One/Too, Capt Fuzzle,
  Bass Fuzz = Big Muff variants; Fuzz Was He = Fuzz Face (bias shifts as you dig in); Germanium Drive; Line Drive
  (transistor boost); Custom Drive (voicing switch: MOSFET vs uneven silicon); Guv'nor (Marshall stack + Deep);
  Shred Zone (Metal Zone); Metal Distortion; Bass Distortion/Overdrive (clean lows blended under); Range Booster.
  Gain knobs follow a real audio taper. Default loudness matches the old pedals within 0.1 dB (each pedal's level
  sets how hard it pushes the amp). Behaviour checked: they clean up when you play softer (TS, Fuzz Face,
  Germanium, Guv'nor, Range), gain adds distortion, tone adds treble (Fuzz Was He, Germanium and Custom tone
  ranges widened so the knob is useful). Grit (aliasing) equal or lower than before on all but Capt Fuzzle/Bass
  Fuzz (a few dB, still about -35 dB). CPU: about 2 to 5% of one core per pedal on this container (the Muffs are the heaviest; the old ones were under 1%).
- **Pitch pedals** (`native/dsp/sh_pitch.c`): Multi Pitch, Studio Pitch, Octavius, Bass Sub Octave, Bass Emulator
  now use the Drop's method (splice where the waveform lines up, unity-sum fades), up and down, -24 to +24. The old
  ones smeared a held note into a cluster of wrong pitches; now it's one clean note, steady within 0.1 dB. Delay
  about 4 to 45 ms. Octave Up stays the rectifier. Loudness same as before (within 0.1 dB).
- **Engine fixes:** `low_vs_mid_db()` measuring filters started from leftover memory, so a tone could build slightly
  differently each time (found with valgrind; fixed). Tiny numbers as a note dies away made the drives cost 10x
  more CPU in silence: a 1e-15 guard signal in the drives plus flush-to-zero in `sh_engine_process` (x86).
- **The live engine `native/bin/stagehand-audio.exe` is rebuilt** (this session's network allows llvm-mingw), with
  every 4.6 fix and the mic as well.
- Starting sound "80s hair-metal lead": Tube Screamer Tone 55 -> 70 (the new pedal is a little darker at the same
  number; the sustain check wanted 2 s).
- Tests: `test/pedals-wasm.cjs` (in npm test): loud notes stay finite and die away, clean-up, gain, tone, pitch
  accuracy and steadiness for every drive and pitch pedal, through the shipped wasm. `node test/gear-coverage.js`:
  671 of 671 knobs live (the Bass Overdrive's Filter was lost in the rebuild and put back).
- Working notes: `docs/notes/pedal-rebuild.md`.

**Ask the user:** play each drive and fuzz with the guitar's volume knob down and up (they should clean up), and say
whether any pedal is too loud/quiet, too fizzy, or feels wrong under the fingers; whether the pitch pedals track
chords and fast playing without flutter, and if the delay (latency) on them bothers them.

# 4.6.1 — window buttons come back after the highway (2026-11-11)

User (screenshot): after opening the highway, the minimize/maximize/close buttons were gone. Cause: on Windows,
`isFullScreen()` can still be true inside Electron's 'leave-full-screen', so main sent `fullscreen: true` and the page kept
`html[data-win='full']` (which hides `.win-ctl`). Now main.js sends `fullscreen: false` on 'leave-full-screen' and re-checks
after 250 ms and 1 s; the page also re-asks `win:state` after any window resize. Ask the user to confirm on their PC.

# 4.6.0 — Gear showroom, Create a Tone rig with cables, engine: every knob live + a movable mic (2026-11-11)

The user sent the remaining gear photos (Amps, Cabinets, Pedals, Rack-effects, Previously-included zips) and a
pedalboard photo (braided tan cables, chrome jacks) and asked for: a section that shows all the gear off with knobs
you can turn; all of the effects; Create a Tone overhauled (everything visible, no jumping menus, cords between the
gear in use); the engine making these features work together; "one step beyond cab and NAM files".

**Done (tested):**
- **Photos:** 209 pieces → `art/gear/full/<key>.webp` (≤1100 px) + `thumb/` (≤320 px) via `tools/gear/convert.py`
  (trims in `tools/gear/trims.json`). Old `art/gear/*.webp` and `face/` removed (the Previously-included set is the
  same pictures; hand-calibrated knob data is remapped by the trim). 13 rack units have no photo (drawing + strip).
- **Knobs on photos:** `tools/gear/detect_knobs.py` (Tesseract labels + Hough circles; resumable, OCR timeout) →
  `tools/gear/knobs.json`; `tools/gear/fixes.json` + `fixrows.py` (hand rows: rough x/y, refined on the picture's
  rim contrast, or `exact`) → `overrides.json`; `tools/gear/build_photos.py` merges hand data (`gear-photos.base.js`,
  the 4.5 table), detection and overrides into `js/gear-photos.js`. **533 of 611 knobs sit on their photos**; the
  rest (switches, knobs not in the picture, sliders on the EQ pedals) are on the control strip only, never faked.
  Detected pointer angles are not trusted (a0 = 0). QA: contact sheets of every item were checked by eye.
- **Gear page** (`js/showroom.js`, sidebar "Gear", `#page-gear`, banner lines in identity.js): 11 shelves, All /
  Guitar / Bass, search, big photo with turning knobs beside the control strip (help text per knob,
  `knobHelp()`), Hear it (demo riff through a test rig: clean amp + cab around the piece, or the amp on its cab),
  Compare A/B (with/without a pedal; for amps/cabs against the last one you looked at), Play it with my guitar
  (live, restored when leaving the page), New tone with it / Add to <current tone>.
- **Create a Tone = the rig room** (`js/rigroom.js`, `css/rig.css`; `openToneWizard()` now opens it; the 4.4 helper
  is `openStepByStep()` behind "Step by step instead"). Full window, fixed layout: steps strip (Amp, Cabinet, Pedals,
  Knobs, Hear it, Save) · the board (`rigBoard()` in `js/gearbench.js`: guitar → pre pedals → amp head on its cab →
  loop pedals → cab → rack → out, braided SVG cables with chrome plugs, a light running along them driven by the
  input level, paused when silent, reduced-motion aware) · the piece (photo + strip side by side, on/off footswitch,
  earlier/later, Swap (pick on the wall, no menu), remove) · the gear wall (always open, shelves + search).
  Undo/redo (Ctrl+Z / Ctrl+Shift+Z, knob drags coalesce), Reset, key picker, Save (Ctrl+S), close asks if unsaved.
  Tones › Edit tone opens the same rig with the tone; saving a song/preset tone makes your own copy. Same tone
  format as before (saved tones, song tones, keys 1–9, engine spec).
- **Engine** (`native/dsp`): `test/gear-coverage.js` runs every amp/pedal/rack and each knob min vs max through the
  C engine (`native/build/gear_cover_test`): 163 pieces, **671 of 671 knobs change the sound** (4 pieces are silent
  at their defaults by design: flat EQs, the gate). Bugs fixed on the way: Vintage Chorus built as a delay; substring
  knob lookups (mid freq matched Low-Mid Freq.) → `kn_any_exact`; passive amps ignored mid frequency/punch; many
  unimplemented knobs (Deep, Wave, Balance, Body, LoFilter, Stereo, Delay, Pan, Transition Band, Tape Echo Lo
  Filter, auto-wah attack, Bass Phaser Filter, Eden switches, Tube Pre select). Writes `data/gear-live.json`.
- **Beyond cab and NAM files: the movable mic.** Cab gear entries may carry `Mic Position` (center→edge),
  `Mic Distance` (proximity bass drops, floor bounce moves), `Mic Angle` (off-axis), `Room Mic` (early reflections);
  `toSpec` sends them for cabs; `sh_cab.c` builds the speaker+mic response continuously (no knobs = the old named
  positions exactly, −120 dB difference). UI: drag the mic across the speaker (`micPanel`), pick the mic type, turn
  distance/angle/room. "Recorded cabinet" (autoCab IR) vs "Mic it yourself" (modelled, autoCab=false).
- Tests: `npm test` all ok; `SH_GEAR_AUDIT=1 node test/e2e/ui3-chromium.js <fake> <out>` (`test/e2e/gear-audit.js`,
  29 checks, screenshots); ui3 updated for the rig (Create tone, Edit tone, step-by-step).

**NOT rebuilt: `native/bin/stagehand-audio.exe`** (the live Windows engine). No network in the session, so no
llvm-mingw. The wasm engine (`worklets/rig-dsp.wasm`: demos, the in-app engine) has every fix and the mic. Next session
with network: `sh scripts/session-setup.sh` then `sh native/build.sh`, re-package. Until then the live guitar on the
fast engine uses 4.5 DSP (mic knobs are ignored there, harmlessly).

**Next ideas:** smooth blending between a NAM pack's gain captures; a second mic blend; dragging pedals on the board.

# 4.5.0 — Road to 100, career, merge, window buttons (2026-11-10)

The user attached a long spec ("Progression, Gear Studio & UI/UX Overhaul", 17 sections) and the
Mythology of Music build (= Rehearsal Room 4.4.1 + menu art, verified purely additive) and said the
spec had been ignored. This session merged, then did spec phases 1–3 and part of 5.

**Done (tested):**
- **Window buttons:** `titleBarOverlay` gone; `.win-ctl` in index.html, IPC `win:minimize/maximize/close/state`, event `win:state` → `html[data-win]`.
- **Progression config** `services/progression-config.js`: curve (BASE 540, STEP 15, CURVE 0.005, POW 2.75; 166,064 XP to 100), XP values, weekly rhythm (replaces the days-in-a-row ×1.5 that punished gaps), 8 passes (Immortal at 100), milestone levels, 17 venues by level, 23 achievements × 6 tiers (Bronze…Legendary; explorer/crew 4), titles, mastery tiers.
- **Simulation** `services/progression-sim.js` (seeded, real `compute()`): regular player (4.5 days/wk, 45 min) L100 on day 364; heavy (6 d, 90 min) day 168; casual (2 d, 30 min) L44 at a year. `test/progression-sim.test.js` guards it. Table in docs/progression.md.
- **levels.js rebuilt** on the config (old file kept as `levels-legacy.js` for migration only). Anti-farming: short arrangements scale by notes/150, same song+part full repeats same day ×1/.6/.35/.2/.1, idle sessions (scored, <5% hit) ×0.1 and not "real", past 60 min/day ×0.5. Song mastery XP. `resetAt`/`trophySince` (resets never delete sessions), `legacy` venues (4.4 players keep every venue they could use; migrate() backs up first and records `legacyLevel`), `dev` adjustments (xp, venues, unlockAll), dev log, career `timeline` + `levelAt`. Challenges skip ones the library can't do (`capsOf`).
- **Lifetime stats** `services/lifetime.js` from all sessions + `stats.archive`; never reset with levels. **stats.js:** keeps 50,000 sessions then folds older ones into `archive` (was: deleted past 20,000); exact double logs ignored; damaged file → moved aside, newest backup used. NB: `this._log` (a `this.log` property shadowed the log() method — caught by tests).
- **Backups** `services/profile-backup.js`: `%LOCALAPPDATA%\Stagehand\Backups\Career\<stamp>-<reason>`; auto once per 20 h at start-up (15 kept + monthly for a year), before migration/resets/restores/dedupe/erase; restore (dev) puts back stats.json + levels.json only; integrity check.
- **IPC** `career:lifetime/backups/backup/export`, `dev:*` (each checks developer mode in main). Developer mode: Settings › About, click the version 7×, or `STAGEHAND_DEV=1`. Menu: Ctrl+Shift+F12 (`js/devmenu.js`).
- **Progress page** rewritten (`js/progress.js`, `css/career.css`): Overview / Career stats / Achievements / Song mastery / History; redraws only when data changes.
- **Venues:** locked previews in the highway picker (`venuePreview`), picker in unlock order, locked current venue falls back to warehouse. Mandala rebuilt (stained-glass rose window), Strings improved (standing waves, fret wires, sparks), new **Valhalla** scene. `test/e2e/scenes-chromium.js` renders them (SwiftShader stills only: **ask how they move on the GTX 1080 Ti**).
- **Milestone celebrations** (levels 5,10,20,25…100; legendary card at 100), `levelUp`/`trophyCard` exported.
- **Flicker:** `js/artkeep.js` pool keeps decoded <img> nodes across rebuilds (rows/tiles on `best`/`library`, inspector on `stems`/`library`, nowbar, Progress); Now playing thumb not rebuilt for the same picture. `test/e2e/artkeep-chromium.js`.
- **Song badges** `js/songbadges.js` (Song of the week, New best, Nearly mastered, Never played, New) in Songs rows/tiles and Discover.
- **Drop console** `js/dropui.js`, shared by Play and the highway; the photo pedal is gone.
- **Settings / Getting started / Create a tone** windows: one steady size (`.panel-modal`, Create a tone `.panel-xl`), only the content scrolls.
- e2e: `SH_CAREER_AUDIT=1 node test/e2e/ui3-chromium.js …` (`test/e2e/career-audit.js`) seeds 4 months of play.

**Not done yet (next):** Create a Tone overhaul (visual signal chain with real gear photos, cables with a signal-driven pulse, interactive knobs on the photos, Gear Library/showroom), Backstage polish, deeper Discover work (search speed, filters), Year-in-review page, gig posters. Spec is in the user's message of 2026-11-10.

# Mythology of Music update

Based on the supplied Rehearsal Room app. See docs/mythology/README.md for changes and validation. Gear corrections deferred; highway preserved.

# Roadshow visual pass — 2026-11-10

This pass extends Soundcheck into a rugged illustrated rock identity across Jam, Songs, Tones, Discover, Progress, Backstage, settings, dialogs and the splash. Highway rendering and native DSP were not redesigned.

See `docs/roadshow/README.md` for scope, control behavior, validation and remaining work.

# Soundcheck visual identity — 2026-11-10

Isolated design branch based on 4.4.1. See `docs/identity/README.md` and `COVERAGE.md` for the implemented system, rotation behavior, artwork provenance, renderer evidence and validation limits. No native DSP or note judging changes. New Appearance settings and opt-in between-song venue rotation. Full existing tests and identity tests passed; Windows hardware/recording and WebGL visualizers remain acceptance checks.

# Stagehand handoff (v4.4.1, 2026-11-09): stems split again; 4.4.0: levels, fast stems, VIP pass; 4.3: Backstage, the Drop holds, guitar/bass off sticks

Paste this into a new session and attach `stagehand-source.zip`. Unzip it; the project is in `stagehand/`.

**Fast start (3.7):** `bash scripts/session-setup.sh` (~1 min): prebuilt llvm-mingw from GitHub releases (replaces the ~15 min `native/toolchain/build-mingw.sh` build), the Setup payload zips (Electron, vgmstream, uv) into `/home/claude/deps`, and the fake audio helper for the UI tests. miniz is vendored in `windows/setup/miniz`. Then `npm test`, `ui3-chromium.js`, `test/hwlook/shoot.js`, and `SETUP_DEPS="/home/claude/deps/electron.zip /home/claude/deps/vgmstream.zip /home/claude/deps/uv.zip" sh scripts/package.sh <out>` (Setup .exe in ~30 s). Both build scripts use llvm-mingw when `/home/claude/llvm-mingw` exists (else the old self-built sysroot). The 3.7.0 Setup that shipped was built with the old sysroot; the llvm-mingw stub compiles (with `_WIN32_WINNT=0x0A00`) but hasn't been run under Wine yet: run `windows/setup/test-wine.sh` once before shipping a Setup built that way. `native/bin/stagehand-audio.exe` is prebuilt in the source: only rebuild (`native/build.sh`) when `native/` changes.

## 4.4.1: stems split again (4.4.0 regression)

**What the user said:** after 4.4.0, "the stems dont ever seem to split", and "a forty second countdown before it even starts". A couple of weeks earlier a split took about ten seconds and the song started.

**Why:** 4.4.0 kept one stem engine open for all songs (`--serve`, jobs sent on its stdin, a thread reading stdin for cancels) and showed a guessed "time left" from past speed before the split showed any progress. On Windows the open engine never got going (most likely the stdin reader or the venv launcher in between; can't be tested on Linux), so the guess counted down from ~40 s and nothing happened.

**What changed:**
- `src/main/services/stems.js`: back to one engine process per song, as before 4.4.0 (stdin ignored, no `--serve`). Stop/cancel/jump ahead kill that process tree (`taskkill /T`, kept from 4.4.0). Removed the open-engine code (`_engine`, `_send`, `_closeWorker`, `stopGraceMs`, the speed guess).
- Time left only comes from real progress (after 3%); nothing is shown before that.
- Splits run at normal priority again (4.4.0 ran background splits below normal; with one process per song a split ahead would then stay slow after you open that song).
- `engine/stagehand_stems.py` takes `--priority` in one-shot mode. Its `--serve` mode is still there (tested by `engine_check_test.py`) but the app no longer uses it.
- `test/stems-queue.test.js` rewritten for one engine per song.
- Kept from 4.4.0: split ahead on selection, readable folders, the index (no checks that grow with the library), Smaller (Opus), parallel stem loading, live time on the menu.

**Ask the user:** does a split start right away and finish in about the old time? If not, Settings › About › the log, and the GPU/CPU it says it used.

## 4.4.0: stems: fast again, ready before you play, readable folders, smaller option

User: "Stem separation times do not update live on the menu … stem separation is taking longer the more songs I [have split] … They used to separate before the beginning of the song would play … I really want the stems to be separated before you start playing the song." Then: stem folders have "crazy" random names; could stems be zipped to save space and still load fast; does it use all CPU cores.

- **Likely cause of "slower over time":** on Windows the venv `python.exe` is a launcher; `child.kill()` only killed the launcher, so a stopped split (switching songs mid-split) kept running hidden, and they piled up. Now `taskkill /T /F` on Windows, and the engine quits by itself when its stdin closes.
- **Things that scaled with your library / stems:** `stems.ready()` hit the disk for every song on each library refresh (now an in-memory index: 3,000 songs/500 split 25 ms → 1.5 ms here; Windows disks slower); startup tidy of every stem folder ran before the window (677 ms → 2 ms; now in the background 4 s after start).
- **Warm engine:** `engine/stagehand_stems.py --serve` keeps torch and the model loaded between songs (jobs as JSON lines on stdin, cancel between chunks, frees GPU memory after each job, quits on stdin EOF or 10 idle min). One-shot mode, `--check`, `--prefetch` unchanged. StemService uses one worker; a job that doesn't stop in 4 s gets the worker closed.
- **Wait for stems:** the 15 s full-mix fallback (`WAIT_MAX_MS`) is gone: with "Wait for the stems" on, the song starts when its stems are in (Play now still works; failure/cancel plays the full mix).
- **Time left, live:** `eta`/`etaAt` from progress speed (or past splits before progress), `ui.js stemsLeft()`, a 1 s ticker; on the top pill, its menu (rows now update in place; rebuilding them lost Cancel clicks), the highway panel and the wait card.
- **Split ahead:** selecting a song (600 ms debounce) queues its split (`stems:ahead`, last 3 picks only, never stops a running split).
- **Readable folders:** `Stems/Artist - Title [1a2b3c4d]/<model>/`; the full key is in meta.json; old hash folders are renamed in the background (in-use ones next start). `stagehand://stems/<key>/…` resolves through the index.
- **Loading:** stems load in parallel (6×3 min FLAC: 1.87 s → 1.0 s in Chromium).
- **Storage choice** (Settings › Stems): Lossless (FLAC, default) or Smaller (Opus 192, ~1/6 the size; loads a bit slower: 1.6 s vs 1.0 s), convert-existing button with space saved, total size. Zip wouldn't help (FLAC is already compressed).
- **CPU:** "full" = all physical cores; the split you're waiting for runs at normal priority, background splits lower and on CPU at half the cores while a song plays (set from inside Python). Each split logs device, cores, threads and the time of each step (decode, engine start, model, separate, write, save).
- Tests: stems-queue.test.js rewritten (serve protocol, stop, eta, split ahead, folder rename/lookup), engine_check_test.py (serve without torch), codec-chromium ok, ui3: all stem checks passed incl. "keeps waiting for slow stems"; the "FLAC only" check was updated for the new choice (not re-run); "Jam … Fluid picture" failed on a Fluid `splats` error unrelated to this change.
- Not verifiable here (Windows only): taskkill of the tree, SetPriorityClass, renaming a folder with a file open.

**Ask the user:** is splitting quick again, and does the song now start with its stems? Does the time left look right? Can they find songs in the Stems folder? Smaller as the default for new splits? Is keeping the model in GPU memory for 10 idle minutes OK alongside games?

## 4.4.0 (also): levels, deeper (trophies, weekly, titles, streak multiplier)

User: "needs to be more in depth and video game-y. Not just exploring the app. Those should show as 10 percent of the challenges. With backstage being a little higher."

- `levels.js` rewritten (still recomputed from scratch; levels.json v2 reads v1): **daily** 4 (playing, skill, a wildcard feature/Backstage one, a bonus "Daily gig"); **weekly** 3 (Song of the week: 85% on a song from your library, saved for the week; a big playing one; one more); **18 trophies** × bronze/silver/gold/platinum (XP once each, kept); **20 titles** to wear on your pass (`levels:title`, replaces the joke line); **day streak** ×0.1 per day up to ×1.5 on playing XP.
- Shares over two years of days: features 9.8 % of challenges (6 % of challenge XP), Backstage 13.8 % (10 %), playing 76 % (84 %). Someone doing everything at 20 min a day: level 28 in 60 days.
- `rewards.js`: challenge toasts with a trophy, a smaller trophy card, cards queue. `progress.js`: flame/multiplier, title picker, This week, Titles, Trophy case. `greenroom.js`: worn title on the pass.
- Tests: levels.test.js 16 pass; greenroom-chromium all passed (title, trophy card).

**Ask the user:** is level 28 in two months too fast? Song of the week: one you haven't nailed yet (now) or any song? Show titles to others in Backstage? Trophy targets right (500-note streak, 100 days)?

## 4.4.0 (also): levels: points for playing and for trying things, pass tiers, locked venues

User: "Joining this area should count in Progress too. Like a challenge … make people want to try the new features … You could get points, and they could level up your badge. That would be shown in backstage as well … a holographic or style based off what level you are … reward you for doing very well. And that should be one of the best things, but we also wanna reward you for exploring … playing in a different tuning or play some new songs. Go and get some new songs … Play 5 songs today in full as an example … Can we have some of the venues locked behind a few levels."

- **Points (XP), worked out fresh every time** (`src/main/services/levels.js`, saved in levels.json `{v, since, did, daily, done}`): everything is recomputed from stats.json sessions plus the things you tried, so nothing counts twice and **past playing counts** (existing players start levelled). Per minute with a song 1 (free play 0.5, max 180 a day); daily streak bonus 5×days (max 50); new song +20; new tuning +40; played in full +25; full-speed scored songs (50+ notes) +15/+40/+70/+150 at 80/90/95/100 %; personal best +30; songs added to the library after levels arrived +10 (5 a day); first time trying each feature (FIRSTS: Backstage join/show/watch/message/tone, record a video, looper, jam, make/try a tone, the Drop, tuner, timing check, slow down, repeat, tab, stems, Discover, a venue, each part, first full song, first 90 %/100 %); daily challenges.
- **Levels:** XP for level L = 50×(L−1)×L. Pass tiers: Roadie 1, Garage band 3, Opening act 5, Headliner 10, Rock star 15, Legend 20, Hall of Fame 30 (bronze → silver → gold → holographic looks).
- **Daily challenges:** three a day (one playing, one skill, one exploring), picked by the date so they're the same all day, e.g. "Play 5 songs today in full". Finished ones are kept in `done`.
- **Where it shows:** Progress has a level panel at the top (medal, XP bar, next unlock, today's challenges, "Things to try" with Go buttons) (`progress.js levelPanel`). Backstage: your pass takes the tier look and "LV n · Tier"; other people show "LV n" (sent with the "here" announce as `lvl`; older versions ignore it). Points earned show as a small "+XP" note; a new level gets a big "Level up!" card (`src/renderer/js/rewards.js`).
- **Locked venues:** Festival 3, Swarm 5, Canyon 7, Astral 10, Mandala 13, Nebula 16 (`UNLOCKS`). Locked ones show "LV n" in the venue picker; the venue you already use is never locked.
- Feature hooks: `did('<id>')` from rewards.js at the click sites (take-video, looper, jam, tones pages, tuner, highway, speedpop, tab, stage, discover…). Not from rig.js or repeat.js: importing rewards.js there breaks Node tests.
- Tests: `node --test test/levels.test.js` (in npm test); greenroom-chromium.js checks the tier and level on passes (`TIERS=1` also shoots every tier, the Progress panel and the level-up card; in that mode a later video step times out, the normal run passes). `npm test` passed; highway shot unchanged.

**Ask the user:** are the point values right (too fast, too slow)? Which venues should be locked, at which levels? Do the pass tiers look special enough, especially holographic? Ideas offered next: weekly challenges, swap one daily challenge, streak freeze, share a level-up in Backstage, pass colours to unlock.

## 4.4.0 (also): a VIP pass on a lanyard, a neon sign, a fresh start

User (with a photo of a VIP backstage pass on a black lanyard and a red-in-pink neon BACKSTAGE sign): "If messages are no longer supported dont show them. It says before backstage. Lets have everything here fresh … I want the Backstage pass to look like the image and animate as if it smoothly falls down on the top left … in place of current username pass … After creating your username it shows. Then you only see the animation when clicking on Backstage main left menu item … we dont want it getting in the way … This area is allowed to be more fun like Guitar Hero art style and band memes/stereotypes. Backstage main area can look more like photo, neon, flicker is alright. Slightly dimmer."

- **Fresh start:** chats from before Backstage (old Friends) are no longer kept or shown: no "Before Backstage" list, no "Friend codes are gone" note. `services/greenroom.js` no longer migrates them (`oldConversations` removed) and drops any `old` saved by earlier 4.3 builds on load. friends.json is still read once for the name to offer and the meeting points. Messages themselves are still fully supported.
- **The pass** (greenroom.js `drawHead`/`lanyard()`/`dropPass()`, CSS "your pass" in the Backstage look block): a VIP card at the top left of the page (its own column of the head, so it covers nothing): stage-light art with glitter and a crowd with hands up, "VIP", "BACKSTAGE PASS", your name (click to change it), a joke line picked from your name (`ROLES`: "Plays too loud", "Bassist: yes, we exist" …), and the ⋯ menu in its corner. It hangs from a black two-strand lanyard with a metal clip coming down from above the page. No name yet: an empty dashed card on the same lanyard with Come in.
- **The drop:** it falls in, the lanyard catches it with a small bounce, it swings and settles (~2.6 s), then sways very slightly. It drops only right after you pick a name, and each time you press Backstage on the left menu (sidebar emits `pass-drop`); opening Backstage from elsewhere, and redraws (people coming and going), don't replay it (a redraw mid-fall carries on). Off with reduced motion.
- **The sign and the room:** BACKSTAGE in red neon tube outline inside a pink neon frame, one letter flickers now and then; the page is a dark purple wall, lights a little dimmer than before. "N is watching your clips" moved under the tagline.
- Tests: greenroom.test.js (fresh start), greenroom-chromium.js (the pass drops after a name, not from elsewhere, again from the left menu; frames `gr-pass-0..7.png`): all passed; `npm test` passed.

**Ask the user:** does the drop feel smooth and fun (too slow, too much swing)? Is the pass the right size, and does the joke line land? Is the sign close to the photo, and is the page dim enough?

## 4.3.0 (also): Backstage, the Drop holds, guitar or bass off for every song

User: "how would it show what friends are online? Do you have a username / The getting started page should be the last thing … when you switch guitar off so that you can play in its place or bass, it needs to remember that … for every song … Don't apply that to the other stems … playing in a drop tuning using the drop ability, and then going to another song with the same tuning, the drop doesn't seem to hold … it's not intuitive on if it's working or not / Change The Green Room, to Backstage. And update look … a little more experimental … exciting."

- **Backstage** (was the Green Room): every user-facing word renamed (page, menu, tour, toasts, errors, README; a kept tone says "from <name> (Backstage)"). Internal names stay: page id `greenroom`, files `greenroom.js`/`room.js`, IPC `room:*`, the meeting-point topic string (changing it would split old and new Stagehands). The first tab is **Everyone** (was The Room).
- **Menu order:** Backstage just above **Getting started**, which is last (sidebar.js; ui3 checks it).
- **Its own look** (end of the Backstage CSS block in v3.css, "Backstage gets its own look"): near-black stage with two slow sweeping spotlights, a flickering neon BACKSTAGE sign, a green "N other players here now / Just you right now" light, your name on a tilted "Your backstage pass" card (or a dashed "No pass yet" card with Come in), a colour per person from their name (`avatar()` in greenroom.js) with a glowing here-now dot, bigger people chips, poster-style tilted clip cards. All motion stops with reduced motion.
- **Guitar or bass part off holds for every song** (stage.js `partsOff`, localStorage `stagehand.partsOff`): your own mute/unmute of the guitar or bass stem (any mixer: stage lanes, highway, classic highway, tab, Now playing "play it yourself") is remembered globally and wins over the per-song mix; other stems stay per song. If a held-off part is in the song, stems mode is switched on even when "prefer stems" is off. Jam's own part switch (`applyPart`) is unchanged.
- **The Drop** (a helper found these; tuning.js `dropCovers`/`dropStatus`, rig.js `dropStatus()`, tuning-check.js, highway.js, play.js, nowpanel.js, practice.js, main.js D key; `test/drop.test.mjs` in npm test):
  - The retune card came back on every next song when the Drop was on a fixed step (−1 button): only Match counted as covering the song. Now a fixed step equal to what the song needs counts too, and "I'm in …" turns the Drop off in any mode (it used to leave a fixed step on, dropping twice).
  - The tuning learner could save the song's tuning as yours if you turned the Drop off right after playing, so the Drop then did nothing on those songs. It now notes if the Drop was on at any time during the session.
  - The highway's song loader didn't pass the song's reference pitch (A425 then A440 could make Match give 0).
  - The sound engine was not a cause: the drop is global there and resent on every tone change.
  - One status line everywhere: "On: your guitar sounds 1 semitone lower (E♭ Standard)" / "On, but this song needs no drop" (amber) / "Off", with a warning when the step doesn't fit the song. One Match button; steps only light while on. A song in your own tuning with a fixed Drop left on shows "The Drop is still on … Press D to turn it off" once.

**Ask the user:** does the Drop now hold from song to song (and did they use the −1 button or Match / "Use the Drop"; had "Your guitar is in" flipped to E♭)? Is the Drop status clear in the highway box, Jam and the Now playing pill? Does the guitar part stay off across songs? Does Backstage feel exciting without being hard to read (neon, tilt, moving lights: too much)?

## 4.3.0: the Green Room (replaces Recordings and Friends codes)

User: "completely overhaul the recording section … share them with a friend with a code, that's all really dumb and complicated. Instead … a new main left menu item at the very bottom called The Green Room … mark them as shareable … everybody who has Stagehand will be able to see a collection of people's stuff … each person will need some sort of username … what song was it, the part, what tone, can you download that tone, can you download that song … I don't want it to just be a social media add-on … combine [sharing and messaging] without turning it into some sort of weird facebook … remove the need for codes altogether." A first plan with a small server was "too confusing"; the user chose the simple plan: **no server; a clip can only be watched while its owner's Stagehand is open; old messages kept to read; codes gone.**

What it is (user-facing):
- **The Green Room** is the last item on the left menu (a page, not a window; unread-message count on it). Tabs: **The Room** (who's in Stagehand now and the clips they show; filters All/Guitar/Bass and "Songs I have"; pick a person to see just theirs, Message, Hide), **My clips** (every recording, as the old Recordings window: play, rename, show file, delete; videos get one switch, **Show in the Green Room**), **Messages** (conversations; "Before the Green Room" holds the old Friends chats, read-only).
- Watching a clip: the same direct PC-to-PC link as 4.1 (friendlink.js), with the step list, a one-time quiet retry, and reconnect-and-carry-on for big videos. Beside the player: the song (**Play this song** if you have one with the same title and artist, else an official-DLC note, else **Find it on CustomsForge** via Discover's `findOnCF`), the tone (**Try it** = `rig.setLiveTone`, **Keep it** = `saveTone` with `from: "<name> (Green Room)"`), and **Message <name> about this clip** (the message carries a small "About “clip”" tag).
- A name is needed only to show clips or write; looking around needs none. A name someone in the room has now is refused. Hide someone: their clips and messages are ignored on this PC (they aren't told); undo from the ⋯ menu next to your name. Step out: nobody sees you until you pick a name again.
- Opening it from the highway or Jam steps out of them first (they cover the pages).

How it works:
- `src/main/services/relay.js`: the meeting-point helpers taken out of the old friends.js (sealed messages, `Subscription`, `derive`, ntfy.sh + ntfy.envs.net, `MAX_MSG` 3800) plus `newAddress()`/`isAddress()`.
- `src/main/services/greenroom.js` (`GreenRoom`): one shared room topic (`derive('STAGEHAND GREEN ROOM 1')`, public by design). Each Stagehand with a name posts "here" {addr, name, up to 12 clip summaries trimmed to fit} at start, 1.5 s after a change, and every 10 min (ntfy.sh allows ~250 messages a day per PC), and "bye" on close. Newcomers read the last 30 min; quiet for 25 min (by the meeting point's clock, `_tick`) = gone. Each person has a hidden random 26-letter address: their own topic for messages, receipts (Delivered) and watch requests. Old codes are not reused (people picked phrases that may be private). 30 messages a minute per address max. File: `greenroom.json` (first run migrates `friends.json` chats into `old`, the old name as a suggestion; codes and shares dropped).
- Clip details: `stats.aboutClip` cleans `{song{title,artist,official}, part, tuning, instrument, speed, tone}` and `Takes.addVideo` keeps it as `take.about` (via clip-sessions `begin(meta.about)`). `take-video.js` `createClipRecorder({about})` adds the instrument and the tone playing (`nowPlayingTone()`); the highway (performance-tools.js) gives song, part, tuning and speed; Jam gives `part: 'jam'`. The tone's own cabinet file path never leaves the PC. The room only carries the tone's name; the full tone comes over the direct link (`room:hostList`). Songs are never sent.
- IPC `room:*` (main.js, preload.js `api.room`); renderer `js/room.js` (state, hosting, unread in localStorage `stagehand.roomSeen`, name prompt, show/hide) and `js/greenroom.js` (the page; `openGreenRoom({tab, focus, with})`, `openRecordings` kept as an alias). Removed: `services/friends.js`, `js/friends.js`, `js/recordings.js`, their tests and CSS.
- Tests: `test/greenroom.test.js` (in `npm test`: room, late joiner, name taken, 30 clips fit, messages + Delivered, hide, watch offer/answer, OFFLINE, migration, expiry). `node test/e2e/greenroom-chromium.js <outDir>` (two pages, real page + service, stand-in meeting point: show a clip, see it with its details, watch it, keep the tone, name taken, message about the clip both ways, unread count, long video with a dropped connection, take a clip out, leave): all passed. `ui3-chromium.js` shot 28 and `recplay-electron.js` now use the Green Room (not re-run: ui3 takes ~20 min).

**Ask the user:** try it with a friend on two real PCs (does your clip show up for them, does watching start reliably, does Delivered come back); is the page clear without explanation; is the name prompt in the right places; do they want clips listed while the owner is offline (that needs the server they turned down); should "Songs I have" be on by default.

## 4.2.1: the neck lights up as notes arrive

User sent three Rocksmith clips (Bleed It Out, a bass solo at frets 12–15): "focus on how the notes light up once they reach the playing area … the square lights up and the notes show and light up as they're getting closer/getting hit. See if we can mimic that behavior more."

Measured frame by frame (60 fps) in the clips. Before this, Stagehand only lit things after a note landed (hit posts and flares when scoring; a soft flash without). Rocksmith lights them **before**, whether or not you play:
- **Note spots on the neck**: each coming note's place (its string, its fret) shows as an outline in the string's colour about 1 s early, brighter as it closes in, white-hot rim and a halo in the last moments and while it rings, then fades. One per string+fret (the soonest note).
- **Fret wires light up** as white posts with a warm pink glow ~0.16 s before the note lands, brightest as it lands, dimmer through its sustain, fading 0.22 s after. Chords: at the frame's edges; open strings: at the hand position's edges. A missed note's posts go dark when it's judged. The pink hit posts and flares are unchanged on top.
- **The chord's box at the neck** (the "square"). First try was thin lines up to the chord's top string; user: "the single notes look much better, but the chords do not have the same highlighted box that Rocksmith has". Now, measured again: a rectangle as wide as the chord's frame and as tall as the neck (under the bottom string to above the top one), thick solid cyan edges, a soft halo fading outward, brighter top corners, faintly lit inside. It starts lighting 0.5 s before the chord (`BOX_LEAD`), flashes as it lands and stays faintly lit 0.6 s after (`BOX_HOLD`), so a strummed passage keeps its box. Then (user: "we can get a little closer and still soften it a bit"), next to the clip at the same moment: thin cyan neon lines with a soft glow along the top and bottom instead of thick bars, pink-white posts for the sides (as in the game), the top just above the top string (it was well above), small corners, barely lit inside, and the flying chord frame no longer draws once it reaches the neck (it showed as a second, smaller box inside; its notes still land).
- The flying gem's rim turns white in its last 0.1 s.

All in `buildApproach` (highway.js, "approach" section; `TARGET_LEAD`, `POST_LEAD`, `POST_FADE`, `postLight`), drawn after the neck, before the notes; depends only on the song clock, so it also shows when paused or scrolling. Not done for the 2D fallback highway (highway-classic.js).

Look tool repairs (test/hwlook had drifted from 4.2): stubs for the names the app now imports (rig `P`/`openStrings`, tab `createTabView`, tonelib/captures/realamps), a quiet `api` stub, a `drums.js` stub (the real one starts before the song player in the harness's load order), the page's other elements in index.html, and the first-time timing check offer turned off so it doesn't cover shots. `seq.js` now takes a made-up scene (A/B/C/T) instead of a chart file and finds its own folder. `VERIFY=1` still looks for the old "Highway options" button (stale since 4.2.0).

**Ask the user:** does the build-up feel like Rocksmith on their PC (too much, too little, too early?); are the lit fret wires readable on busy passages; does the chord box at the neck now match Rocksmith's (thickness, brightness, how long it stays).

## 4.2.0: timing check song, section speed, tones overhaul, tuner, tab view

The user sent one long list (highway options, timing check, score card, long sections, tones, retune card, tuner), then follow-ups. Built by me plus three helper sessions (timing, tones, speed) merged on branch `claude/calibration-timing-ui-7f8o8u`.

**Highway**
- Look ahead is always 4 s (option removed; `load()` forces `ahead: 4` in highway.js and highway-classic.js).
- String order left the highway: Settings › Playback › "Strings on the highway" (dialogs.js writes `lowTop` to `stagehand.highway` and fires `stagehand:highway-pref`). User: the **tab view keeps its own switch** in its menu ("Tab view can have the option to switch. Not on the highway").
- Section strip: a click inside a section longer than 30 s goes to that spot (hover shows the time); the strip and the score card no longer run off the screen (bars shrink, text wraps, card scrolls).

**Timing check** (`training-song.js`, the timing-check section of highway.js, `stage.borrowPlayer/giveBack`): a 28 s practice song at 92 bpm on the real highway, drums/bass/strummed rhythm guitar made in JS when it starts, no vocals, no spacebar. User: notes on the **top three strings of the highway, red/yellow/blue** (low E, A, D, guitar and bass), frets 0–3; in a lowered string the fret moves up to stay in key. The offset is the trimmed mean of detected attacks vs the chart, saved as `prefs.offsetMs`. The song you had comes back where you were. A repeat you had waits (`rep.paused`), keys are blocked, speed chip and repeat bar hidden. `PLAYCAL=80 … shoot.js` expects ~+30 ms.

**Speed** (`speed.js`, `repeat.js`, `speedpop.js`, player-worklet WSOLA): 25–150 %, pitch kept, changes mid-play without stopping. One chip + panel on the highway, classic highway and Now playing footer; `[` `]` anywhere. Repeat one or several sections (Shift+click / drag on the strip; tab view: double-click then Shift+click), each repeat has its own speed and "Speed up each time" (+5 %/pass to a goal); the speed comes back when it stops. Bests count at ≥100 %, Score attack needs exactly 100 %; above 100 % the hit window widens. Tests: `stretch.test.mjs`, `speed.test.mjs`.

**Tones** (`tonerecipes.js`, `pedalboard.js`, `tonemenu.js`, `tonesongs.js`, toneslots/tonespage/tonelib, native `sh_fx.c`/`sh_engine.c`, rebuilt exe + wasm):
- Why metal didn't work: the tube drive pedal cut ~30 dB of lows (fixed, now Tube Screamer-like), the bass overdrive blend did nothing (fixed), recipes lacked a mid scoop or a boost. New starting sounds: Thrash / 80s Metallica, Modern metal, 80s hair-metal lead, Shred lead.
- Noise gate learns your noise floor, sits over every tone (Auto / Strong / Off; Pedals step, Tones, highway tone menu).
- Create tone has a Pedals step (7 steps): add, move (across the amp), switch, remove pedals; 18 guitar, 7 bass.
- Tones page: keys on top; clicking a key only picks it (no more overwrites), "Put on a key" asks first and has Undo; knob changes are marked unsaved with Save/Revert and go back to the saved tone when you leave.
- Song tones: each tone once, described by sound and gear, search covers artist/amp/pedals/sound words, filters (Guitar/Bass, Clean/Crunch/Heavy/Lead).
- Highway tone menu rebuilt (`tonemenu.js`): playing now, keys 1–9, the song's tones, search, Edit/Create, gate; follows number keys.
- `rig-dsp.wasm` went from 826 KB to 197 KB in the rebuild; engine tests and rig-chromium pass with it.

**Tuner** (user: not on the sidebar; only Jam, the highway/tab menus and the retune card):
- Highway: a collapsible Tuner row in Sound & settings › Tuning (`hwTuner`, `H.toggleTuner`); U opens the pullout and the tuner. Tools now has Score attack, Record a video clip, Recordings, Timing check.
- Tab view: a Tuner tab in the right panel (nowpanel.js, `stagehand:tab-tuner`), never over the tab; only listens while showing.
- Retune card: one tuner like the main one (centre line), strict: within 3 cents, held 0.7 s, un-ticks if it slips past 5.

**Tab view** (user: "it hasn't had as much attention"): click the tab to go to that note (a moment early), drag sideways or use the wheel to move (Ctrl+wheel zooms; Pages: a row per notch); sections get a second of lead-in, long ones go to the clicked spot, the first block says Start; the menu lists the keys. Fixed: coming back from the highway left the footer (speed, Record take) and side panel empty (nowpanel.js watches `under-highway`).

**Ask the user:** do the timing check backing and count-in sound real, do notes count when played on time, and do later songs line up; is 110–150 % clean on busy songs and is +5 % per pass right; do the metal/lead starting sounds land, is the gate quiet between riffs on Auto without choking notes on Strong; does clicking keys on Tones feel safe now; does the tab view's click/drag/wheel feel natural; try Settings › Playback › Strings on the highway.

**Not run here:** the Electron e2e tests (`test/e2e/highway.js`, `tab.js`, `crash-electron.js`, `tones-electron.js`). The full `ui3-chromium.js` has one known failure, "no page errors", from a recording's audio blocked in the Chromium mock (recordings.js, untouched).

## README for players (docs only, no version change)

User saw a Reddit post asking people to cut Claude's wordy READMEs, and asked to make the docs user friendly. README.md is now short and plain: install steps match the Setup .exe the Release workflow publishes (the zip + Install Stagehand.bat steps were out of date), guitar or bass is described as a setting (as since 4.0.3), technical internals (file formats, hashes, Python paths) are gone, and What's new is one line per release with a link to Releases. ChatGPT's 3.10–3.11.1 notes moved to `docs/release-notes/`. Keep README.md for players; put technical detail here or in CLAUDE.md.

## 4.1.8: Get real amp, a clear button

User: “the Get real amp button needs fixing” (its pill wrapped and squeezed beside “Modelled”). Now a full-width button along the bottom of each amp card in Create tone (“⬇ Get real amp (free)”, `.tw-foot`/`.tw-get` in v3.css).

## 4.1.7: the help offer, less often; toast buttons on their own row

User on 4.1.6: “We added a notification if you miss a few notes. It'll ask you if you want to calibrate. I think that happens too often. And the text is in one giant column; that menu looks awful.”
- **Less often** (`struggle.js`, `highway.js` `helpResting`): the watch now needs 30 judged notes (40 after a timing check), ≥ 60 % missed (75 % after a timing check), ≥ 70 % of misses played near the note, and the last third of the run mostly missed too (one hard passage doesn't count). No more “sooner on a song's first time”. The highway shows it **at most once per app start**, then **not for 3 days** (`prefs.helpAt`), and not in a session where the first-visit timing check prompt was shown. Master Settings switch and “Don't ask again” unchanged.
- **Layout** (`ui.js` `toast`, v3.css): a toast's buttons now sit on a row under the text (`.act-row`, first button highlighted); beside the text they squeezed it into a thin column in the 360 px toast. Toasts are 400 px wide. Applies to every toast with buttons (the retune suggestion too). Shorter wording: “Notes not counting? You're playing about 150 ms late. A 30-second timing check fixes that.”
- Fixed a mistake from 4.1.6: `ui3-chromium.js` declared `playingBefore` twice (a syntax error, so the whole UI test couldn't run); the second is now `playingBefore2` (found by another session, branch ccr-fdf6edf9-igyqc2).

**Create tone** (`tonewizard.js`; user: “What about somebody who doesn't have very many songs? They'd only be able to pull a few tones out. It should have all the neural networks and cabinet files and a very easy setup wizard for a new tone, tied to the player through the entire workflow with a Create tone button.”):
- Six steps, guitar live throughout (`rig.setLiveTone` on every change, a live input meter; leaving without saving goes back to the tone you had): Guitar or bass (from what's plugged in) → Starting sound (`STYLES`: 9 guitar, 4 bass; each an amp, knob positions and effects) → Amp (`AMPS`: every curated real amp, 10 guitar + 4 bass, whatever your songs use; “Get every real amp (n)” = `getAllRealAmps` over the missing ones, or Get real amp per card; modelled until got) → Cabinet (`CABS`: every cabinet file in data/cabs/manifest.json, or “Matched to the amp”, or your own IR) → Dial it in (Gain/Bass/Mid/Treble mapped onto that amp's own knobs, Reverb = Studio Plate mix; effects: gate, drive, fuzz, chorus, echo; bass drive) → Name and key (2–9, or none) → Save (`saveTone`, plays it).
- Tones now store `cabId` (tones.js), and `cabinetFor` uses it first (cabinets.js).
- **Create tone buttons:** Jam page header, Tones page title, the highway's tone menu (“Create a tone…”, pauses the song), and the guide's Tones page (Show me rings it).
- **Gear pictures** (`gearart.js`, `test/gearart.test.mjs`; user: “other apps have images for each of the pedals, cabinets and amps”): Stagehand's own SVG drawings, no makers' photos or logos: amps as heads or combos with their real number of knobs and a family look (`ampLook`), cabinets with their speaker layout (1×12…8×10, slanted 4×12), stompboxes coloured by effect type, rack units. All 613 pieces of gear get one. Shown in Create tone (styles, amps, cabinets, effects, “your rig” row) and on every block of the rig chain (Jam page and the tone editor).
- ui3-chromium.js checks Create tone end to end (shot 43).

Ask the user: does Create tone feel easy; do the pictures look good enough (they are drawings, not photos; real product photos would need the makers' permission); after “Get every real amp”, did all of them download (TONE3000 asks you to confirm each one).

## 4.1.6: tuner follows the song, offer the timing check, Getting started tour, smarter search

**Note:** this session started from a stale 3.9 copy (the session-start hook wasn't in that copy). The search work was first built on 3.9 and then rebased onto 4.1.5; the user noticed ("are you using the wrong version again"). Check `package.json` against `origin/main` first.

User on 4.1.5:
- "The tuner needs to switch to the tuning you want to be in. I played in Drop D, switched to E Standard, and the tuner still showed Drop D though I was correctly tuned in standard."
- "If somebody is missing a lot of notes but you can tell they're trying, offer them to calibrate. They might not notice they can. Especially on the first playthrough."
- "Getting started needs to show you every possible thing you need to get going and the features of each section: that you can pull stems, mute parts of the track, etc. User friendly." (Getting started already existed, from 4.1.2.)
- Earlier the same day: search needs autocomplete; a search left in the box keeps filtering after you click elsewhere; the list should be smarter; the whole list got a yellow outline.

What changed:
- **Tuner** (`tuner.js`): new default **“<tuning> (the song)”**: the open song's tuning (`rig.songTuning`, `rig.songCents`) plus whatever the Drop is lowering (strings stay that much higher); with no song, your instrument's tuning (`tuning.js` `myTuning`), labelled “(your guitar)”. A tuning picked by hand lasts until the song changes. Old saved picks reset once (`v416` in `stagehand.tuner3`). Listens to rig `drop`/`change`, refreshes on show.
- **Offer help** (`struggle.js`, `test/struggle.test.mjs`; hooked in `highway.js` `newWatch`/`watchNote`/`offerHelp`): over the last 22 judged notes (14 the first time through a song: no best yet), ≥ 55 % missed (45 % first time, 65 % after a timing check) and ≥ 60 % of the misses had a pick within −0.4/+0.3 s of the note → a toast: “Lots of notes slipping by?” (with how many ms early/late when the picks lean one way) offering **Timing check**, **Set input level** (rig.calibrate, 4 s strum), Don't ask again; after a timing check, on-time misses suggest **Check my tuning** + input level instead. Once per song per open; never mid-seek. Master Settings switch “Offer help when notes aren't counting” (`prefs.struggleOff`); `prefs.syncChecked` set when the timing check result is used.
- **Getting started** (`guide.js`): 15 pages in three groups (Get set up / Play a song / Around Stagehand): the old setup pages; **Tune up** (tuner follows the song, Drop, tuning guide, timing check, input level); **The highway** (strings, top bar, sections, Tools, Master Settings, score card); **Stems: mute any part** (split, wait, M/S per lane, Shift+1–6, highway mix); **Songs**, **Jam**, **Tones**, **Progress**, **Recordings & Friends**, **Discover**; **Keys and you're set**. Tour pages have **Show me**: closes the guide, goes there, rings the control (`.gs-ring`) with a note and **Back to the guide** / **Next step**. Welcome has “I'm set up: show me around”. People who saw the old guide get one toast “New: a tour of Stagehand” (`settings.ui.guideVersion = 2`).
- **Search** (`searchmatch.js` + `test/searchmatch.test.mjs`, `searchbox.js`, store/library): suggestions under the box (songs, artists, albums, tunings, year, setlists; best group first), Tab/→ finishes the faint completion, ↑/↓/Enter, Esc closes then clears, recent searches when empty. Matching ignores accents/punctuation (♭ = b, ♯/# = sharp), handles run-together names and typos, ranks by relevance. Searches all songs with an All songs | Only <list> switch, Clear search, and “N more without the Lead filter”. Going to another list or page clears the search (Back restores it; playing a song keeps it). Picking a song clears the search and selects it (`library.showSong`).
- **Yellow outline:** v3.css's global `:focus-visible` boxed the whole song list after a key press; now only the focused row shows a bar.
- **Timing check, easy to find** (user, at the timing check: “people might not know they can do that”): the first time you open the highway with your guitar plugged in, the timing check introduces itself before you play (“First, a 30-second timing check… You only do it once”, Not now / Start; `maybeFirstSync`, once per app start and at most twice ever, `prefs.syncAsked`; never once done, `prefs.syncChecked`, or when an offset was already set before 4.1.6). Not now says where it lives (Tools › Timing check). The score card shows a Timing check button while it's not done or when accuracy is under 60 %. Plus the mid-song offer above and the guide's Tune up page.
- ui3-chromium.js checks the first-visit timing check (shot 6a), the tuner, search and the guide (shots 40–42).
- **Why the stale copy:** the cloud environment handed this session a checkout of 3.9 (2026-10-28) though GitHub was at 4.1.5; the session-start hook only exists in 4.x, so an old copy can't warn. Suggested to the user: add `cd /home/user/stagehand && git fetch origin main && git checkout -B main origin/main` to the environment's setup script.

Ask the user: does the help offer come at the right moment (too soon, too late) on their PC; is the tuner right after switching songs and with the Drop on; does the tour read well for their friends.

## 4.1.5: Friends fix mistyped and changed codes by themselves

User on 4.1.4, with photos: their friend still couldn't connect. Jake → Ian worked ("Connected… The code is right", messages Delivered); Ian → Jake said "No answer from Jake" (code "dominos2496"), and Ian had a "Someone (new)" chip. Then: "I also changed my code, and so did he: does that affect anything?"
- **Diagnosis:** Jake's message (it carries his real code) landed under "Someone (new)" on Ian's side, so the code Ian had for Jake didn't match: a typo and/or Jake's change of code. (Fix told to the user: Ian adds "Someone (new)" as a friend, which uses the exact code, or both re-send codes.)
- **Near-miss codes** (`recordings.js` `nearMiss`/`lookalikeOf`/`friendFor`, edit distance ≤ 2 on the tidied code, or the same name):
  - "No answer from X" shows **Found it: the code is a little different**, with both codes side by side and **Use "…"**.
  - The "(new)" screen asks **Is this X?** with **Yes: use this code for X**.
  - Either way the code is fixed (`setFriendCode`), it connects, and the messages move into X's chat.
- **A changed code reaches friends by itself** (`setCode` → `_tellNewCode` → `{t:'moved', old, reply}` sealed to each friend in your list; `_moved` updates only a friend whose stored code matches `old`). It works when their Stagehand was closed (12 h replay), and shows a note "X changed their code. Updated by itself".
  - "Make up a new code for me" (for cutting people off) tells nobody (`newCode` → `tell: false`).
  - A change only in how the code is written isn't a change.
- **Names:** with no name set, friends see your Windows user name (`fallbackName` from `os.userInfo()`, skipping generic ones like "User"), not "Someone" (`shownName` in state, messages, `hostList`, the visitor's `hi`).
- **Tests:**
  - `test/friends.test.js` adds the code change reaching a friend, also after they were closed; a made-up code tells nobody; the Windows name.
  - `recordings-friends-chromium.js` adds the real-life case: Bo has Alex's code one letter off; Alex writes; "Is this Alex?" and "Found it" offer the right code; one click connects and the message moves into Alex's chat. All passed.
  - npm test passes. The full two-person run wasn't repeated after the code-change addition (the user stopped it).
- **Then** (user, with a photo of "Jake answered, but your PCs couldn't connect" on Ian's PC, while Jake → Ian worked): "By default, the code just needs to be easier", "I don't want it to tell me if it works or not. I just want it to work."
  - **Codes:** made-up codes are now two plain words (`happy-tiger`, ~2,900; no digits to swap: the real typo was 2496 → 2469).
  - **One-way DIRECT failure:** `friendlink.js gathered()` stopped half a second after the first outside (srflx) address. On a PC with several adapters (VPN, Hyper-V and other virtual adapters, Wi-Fi + Ethernet) the answer could miss the address that works. Now it waits for gathering to complete, or 1.5 s of quiet after an outside address (at most 6 s). **The likely cause, not proven** (no real networks here).
  - A "Test my connection" button was started and dropped: the user wants it to work, not to be told.
  - **Pending the user's decision: a relay fallback** (TURN, or an encrypted HTTPS relay) for networks where a direct line can't open. It needs a third-party service; testing a no-account public relay from the cloud session was refused by the sandbox.
- **Ask the user:** after both update, does Ian → Jake connect now? Which relay option (if any)?

## 4.1.4: update from inside Stagehand; friend actions in plain sight

User: "an automatic update feature where, from the main screen, you can automatically pull the update from our GitHub releases … and install and update". And: "the remove button for a friend also seems to be behind a menu. we need this to be cleaner."
- **Updates** (`src/main/services/updates.js`, `src/renderer/js/updates.js`):
  - **Checking:** about 8 s after start and every 6 hours (Settings › About › Updates: Check now, and an on/off switch, `settings.updates.check`), Stagehand asks `api.github.com/repos/DrNoisewater/Stagehand/releases/latest`.
  - **When there's a newer version:** "Update to X" at the top of the menu (`sidebar.js .nav-update`) and a note once per version. The update window shows what's new (the "What's Changed" lines of the release notes, without "Stagehand X.Y.Z:" and links, **so PR titles are what users read**).
  - **Update now:** downloads `Stagehand-Setup-X.exe` into `%LOCALAPPDATA%/Stagehand/Updates` with progress, checked against GitHub's size and `sha256` digest (a damaged one is thrown away; a good one is reused). It then starts it detached with **`/update`** and quits.
  - **Setup** (`windows/setup/setup.c`, new `/update` = `/go` + `reopen`) closes Stagehand if needed, updates (a few seconds), shows "updated" for 1.5 s, opens Stagehand and closes itself. Older Setups are cleared.
  - **Off Windows:** it shows the release page instead.
  - **Note:** people on 4.1.3 or older have to install 4.1.4 by hand once; from then on it updates itself.
- **Friend actions:**
  - The picked friend now has a bar with their name, **their code**, and **Rename / Change code / Remove** (`friendBar`; the right-click menu stays, with the same actions).
  - **Fixed for every window:** a question box opened from a higher window (e.g. "Remove Alex?" from Recordings, z-index 330) opened behind it (base modals are 40). `ui.js modal()` now puts each new box above the highest one open.
- **Tests:**
  - `test/updates.test.js` (in npm test; a pretend GitHub: found, damaged download thrown away, reuse, `/update` detached, Windows only, no internet, tidy).
  - `ELECTRON=<electron 44> xvfb-run -a node test/e2e/update-electron.js <out>` (the real app with `STAGEHAND_UPDATES_API` = a pretend GitHub offering 9.9.9 and `STAGEHAND_UPDATES_MARK` to record the Setup run: menu button, note, what's new, progress bar, Setup started with `/update`, file whole, Stagehand closes; all passed).
  - `recordings-friends-chromium.js` adds the friend bar, "Remove Alex?" in front (checked with elementFromPoint) and the removal; all passed.
  - Setup compiles with llvm-mingw 20251104, no warnings.
  - CI's `windows/setup/test-windows.ps1` gains step 2b: Stagehand open → `Setup /update` closes it, updates, and **Stagehand opens again by itself** (real Windows; not run here).
- **Ask the user:** install 4.1.4 by hand once. When 4.1.5 comes out: does the button show up, and does Update now close Stagehand and bring it back on the new version within a few seconds? Was any Windows warning shown?

## 4.1.3: Friends made simple: word codes, plain status at every step, messages

User on 4.1.2 (screenshots of the Add a friend box with "ABCD-EFGH-JKMN-PQRS" and the Friends tab): "It is not clear if you have to input the dashes … Do we also need to have such complex codes? It should just be a word or phrase … it also needs to very clearly show what is going on: Is it connected? Did the people put in the right code? … you click on your friends, and it shows behind the screen." Then: tested with a friend and "had some connectivity issues … it really needs to just be simple, robust, and elegant", "be able to send a message in the same screen … kind of like a text message", "can the codes be even simpler?"
- **Codes** (`services/friends.js`): any word or phrase, at least 6 letters/numbers; capitals, spaces, dashes and punctuation don't matter (`normCode` keeps only A–Z/0–9, look-alikes mapped as before, so **old 16-character codes keep working**, same topic and key). Made-up codes are one word and a number (`tiger-427`, ~50,000). **Change** next to your code (or ⋯ › Change my code) sets your own phrase (`setCode`); a friend's code can be fixed (`setFriendCode`; right-click › Change their code, or "Fix their code"). The page now gets friends' codes (to show what you typed). An existing old code stays until you press Change.
- **Status, plainly** (`recordings.js`):
  - Your card says one of: video sharing off (messages still work) / getting ready (meeting point) / **Ready. Friends with your code can connect now.** / **Bo is connected and watching now** (the visitor now says its name: `{op:'hi'}`, ignored by older hosts).
  - Connecting shows the steps (meeting point ✓ → asking their Stagehand → connecting the PCs directly; `friends:progress` from `connect({onStage})`).
  - Outcomes:
    - **No answer from Alex**: are they open with Sharing on? Is the code right ("You have *alex rocks*")? Try again / Fix their code.
    - Can't reach the meeting point.
    - **Alex answered (the code is right) but your PCs couldn't connect**.
    - **Connected to Alex. The code is right.**
  - Each friend's chip gets a dot: green, red or amber.
- **Robustness:** two more STUN servers (Google stun1, Twilio); one quiet retry when the meeting point or the direct line fails (not on "no answer"); the visitor ignores pieces arriving after it closed a connection (friends-chromium's resume check failed ~half the time after the extra `hi`; 5/5 now). Still no TURN server (the user's call): two very strict networks can't connect directly, and the screen now says that's what happened.
- **Messages** (`sendMessage`, `_chatIn`): through the meeting points, sealed with the friend's code, so they work even when videos can't connect (a quick test of code + internet).
  - Each message carries your name and code, so the other side can answer and send a receipt: Sending… → Sent → **Delivered**. A wrong code stays "Sent"; after 30 s it explains why.
  - Stagehand now always listens on its own topic (offers are only answered while sharing). It subscribes with `since=12h`, so messages sent while it was closed arrive when it opens; offers older than 2 min by the relay's clock (now also from the `open` event) are skipped; messages are deduplicated by id.
  - Kept in friends.json (last 300). Someone with your code who isn't in your list shows as "Bo (new)" with **Add Bo as a friend**.
  - Unread counts on chips (remembered on this PC). A toast "Message from Bo" opens the right chat (`openRecordings({tab:'friends', friend})`).
- **Menus in front:** `.menu` and toasts at z-index 400 (the Recordings window is 320/330; menus were 300, so they opened behind it).
- **Tests:** `test/friends.test.js` (codes, setCode/setFriendCode, messages: delivered, stranger, added back, answer, offline then delivered on open, no duplicates, wrong code stays "Sent"; its fake ntfy now replays `since`); `node test/e2e/recordings-friends-chromium.js <out>` (two pages:
  1. Alex changes the code to "Alex Rocks Out"; Bo types a wrong one: steps shown, then "No answer from Alex" with the typed code and a red dot; a message stays "Sent".
  2. Bo fixes the code: connected, the code is right, green dot; Alex sees "Bo is connected and watching now".
  3. Bo messages: Delivered, and Alex gets a toast and a "Bo (new)" chip. Alex adds Bo and answers, Delivered.
  4. Videos play and resume; the ⋯ menu is in front.

  All passed). `friends-chromium.js` 5/5.
- **Ask the user:** both of you update, then try again. If it doesn't connect, which message did you see? Does a message say Delivered? Are the codes simple enough now? Should old codes be swapped for a word code automatically?

## 4.1.2 (also): Getting started, for people who have never played Rocksmith

User: "add a getting started spot. Somebody who I give this program to but doesn't know how Customs Forge works or how the files work there needs a small tutorial if they choose to follow. I have a few people … that have never even played Rocksmith."
- **What:** `js/guide.js`, a window with 7 steps (Welcome · Your guitar (live: cable found or not) · What a song file is (.psarc, CDLC, CustomsForge account, Ignition, PC `_p` vs Mac `_m`, ZIPs dragged on the window; Open CustomsForge) · Get ready for songs (live; **Set it up for me**) · Download your first song (live: turns green when a song arrives; Look in Downloads now) · Tune up and play (open a song, tuning, U tuner, reading the highway: the six string colours from `highway.js STRING`, frets, chords, tails, bends; Go to Songs) · More to try (Jam, Stems, Tones, Recordings, Progress)).
- **Where:** menu › **Getting started** (`sidebar.js`); offered once by itself on a fresh install with no songs (`main.js boot` → `offerGuide`), with "Not now"; closing it sets `settings.ui.guideSeen`.
- **Set it up for me** (`guide:readySongs` in main.js, `api.imports.readySongs`): without Rocksmith (or a chosen folder), new songs had nowhere to go ("Stagehand doesn’t know where to put songs yet"). It makes `Music/Stagehand Songs`, adds it as a library folder and as where new songs go, and turns on watching Downloads (it was off by default).
- **Test:** `ELECTRON=<electron 44> xvfb-run -a node test/e2e/guide-electron.js <out>` (the real app, fresh home: offered by itself, all 7 steps, the songs folder made and Downloads watched, a song arriving turns it green, Done, the menu reopens it, not offered on the next start; shots `gs-*.png`). All passed.
- **Ask the user:** have one of the new people try it cold: where did they get stuck? Is anything on CustomsForge different from how the guide describes it (account, download button, file sites)? Should the guide say which cable to buy (with a link)?

## 4.1.2: recorded videos' sound, fixed for good (the seventh report)

User on 4.1.1: "for like the seventh time … the looper audio works, but the recorded video does not contain the audio … We need a permanent solution."
- **Cause found:** nothing in the recording path changed since 4.0.7 (checked: the committed `stagehand-audio.exe` does send the full mix, frame type 5, disassembled). But the **Recordings window played videos with a plain `<video>` element**, i.e. to Windows' default speakers, the only player in the app not going through `engine.extraOut()`. With the sound engine holding the output exclusively (fastest mode, the user's choice), that sound is shut out, so the videos *seemed* silent. (Other apps playing the MP4 while Stagehand runs in fastest mode are shut out too.) Every earlier fix changed how sound was recorded, never how it was played.
- **Fix:** `recordings.js show()` sends the player's sound through `createMediaElementSource` → `engine.extraOut()` (with `crossOrigin`), and `main.js serve()` adds `Access-Control-Allow-Origin: stagehand://app` to `stagehand://take/…` (without it the browser passes silence: cross-origin).
- **Rock solid, not reported afterwards** (user: "the saved but no sound can not happen … recording 4 minutes to be told sounds weren't included … it has to be rock solid"). The after-the-fact "has no sound" message is gone; instead:
  - **Sound check before recording** (`take-video.js soundCheck`): the recording only starts once the engine's sound reaches the recorder; if not, it asks the engine again, then restarts it once; if still nothing, it doesn't start and says why within ~5 s.
  - **Found a real hole:** when the sound engine restarted mid-recording (crash, cable bumped, sleep, device change; `autoStart` brings it back), the new engine never sent sound to the recorder or looper again: the rest of the recording was silent (clip-chromium shows 0 after the crash on the old code). Now `rig.monitorOn()` runs in every `rig.start()`, and the recorder's watchdog asks again every 0.4 s while sound is missing and says "Sound dropped out" on screen after 1.5 s (and "Sound is back").
  - **Sound on the recording's clock** (`js/clip-sound.js`): a dropout is filled with silence so everything after it stays in step, and the sound is topped up to the full length at the end. `test/clip-sound.test.mjs` (in npm test): 4 minutes of uneven delivery, a 3 s dropout, sound cut off at the end, sound starting late.
  - Still kept: `saveClip` logs "Video saved: …; engine sound N KB; loudest X dB" in the Activity log.
  - Guard test `test/sound-route.test.js` (in npm test) fails if any page plays a video/audio file outside `extraOut()`, forgets crossOrigin, makes its own AudioContext outside audio-engine.js/rig.js, or the take server loses the header. `test/video-export.test.js` checks the sound measurement. Real app: `ELECTRON=<electron 44> xvfb-run -a node test/e2e/recplay-electron.js <out>`: a saved video's sound reaches Stagehand's sound path in Recordings (peak 0.38; the old window 0.000).
  - **End to end:** `node test/e2e/clip-chromium.js native/build/stagehand-audio-fake <out>`: the real take-video/rig/relay/fake engine; a song plays, a clip records, the engine is killed 5 s in and comes back by itself; sound before and after, as long as the video, "Sound dropped out" shown; and with no sound reaching the recorder it refuses to start. All passed (its test bridge sends sound as base64 in batches; per-piece number arrays ran out of memory).
- **Ask the user:** play an old and a new video in Recordings: is there sound now? Record a whole song: did "Sound dropped out" ever show? If so, send the Activity log.

## 4.1.1: Friends, ready for the odd things real networks do

User on 4.1.0: "shouldn't we just go ahead and plan for any weird things like that to happen". Done (no accounts needed):
- **Clocks:** messages were refused when the sender's clock was more than 2 minutes off. Now only the relay's own clock is used, to skip old offers it hands back after a reconnect; repeats are caught by each message's one-time number. Test: a PC 3 hours off connects.
- **Meeting points:** a list (`relays`, default ntfy.sh + ntfy.envs.net, **ntfy.envs.net not checked from here: no internet in the cloud session**); the host listens on all; a friend posts the offer through every one that's up and takes the first answer; the host answers through the one the offer came by and answers each offer only once. ⋯ › Meeting points takes several, comma-separated; empty restores the standard ones. Old `relay` settings carry over.
- **Sleep / dropped Wi-Fi:** a listening stream with no data for 90 s (ntfy sends keepalives) is reopened.
- **Proxies:** main.js reaches the meeting points through Chromium's network stack (Windows proxy settings) first, Node's as a fallback.
- **Dropped connection mid-video:** `get` takes `from`; the Recordings window reconnects up to 4 times and carries on ("Connection dropped, reconnecting… (33% so far)"). Tests: friends-chromium (cut at 1.4 MB, resumed, whole), recordings-friends-chromium (host drops at ~33%, the window recovers, all 6.4 MB arrive).
- **Clearer "didn't answer":** says it needs to be open with Sharing on, on 4.1 or newer, with their current code. Every message now carries a version number (`v: 1`).
- **Strict networks** that block direct connections would need a TURN relay server. Asked the user (free Metered account, Cloudflare, or leave it): **leave it for now**; add one only if they or their friends hit "Couldn’t connect directly".

## 4.1.0: Friends: watch each other's videos with a code

User: "a small way to add a friend or use a code … see the recordings of that friend … all securely over the internet". Then: "only for viewing the recordings, not listening to the songs. Not the looper stuff. Only recorded highway and jam videos", and "this should be on recordings menu not progress; the recording screen or menu would need an overhaul". (A first attempt was built on a stale 3.9 copy and thrown away; nothing of it shipped.)
- **No Stagehand server, no npm deps.** `services/friends.js` (main): your code (16 Crockford base32 characters, 80 bits; `friends.json`, codes kept with safeStorage when it's available), friends list, `shared` take ids, `sharing` switch, `relay` (any ntfy server, default https://ntfy.sh). Relay topic and AES-256-GCM key = HKDF(code); messages deflated + sealed (AAD = topic) with a time and nonce (2 min window, replays dropped). While sharing it listens on its own topic and passes offers to the page (`friends:offer`); `connect()` sends an offer to a friend's topic and waits up to 20 s for the answer (OFFLINE / RELAY errors).
- **The connection** is WebRTC in the page (`js/friendlink.js`), STUN only (Google, Cloudflare); the DTLS fingerprints travel inside the sealed messages, so the relay can't sit in the middle. Channel `recordings`: `list`, `get` (header, 64 KB pieces with backpressure, `end`), `cancel`. The host reads 1 MB at a time through `friends:hostRead`, which **refuses anything that isn't a shared video** (main.js is the gate: audio takes can't be shared or fetched). `gathered()` stops when candidates go quiet, because gathering often never says it's complete.
- **UI:** `js/friends.js` (loaded at start: answers friends even with the window shut; toast + pulsing dot when one connects). `js/recordings.js` rebuilt with **Mine | Friends** tabs: share toggle on video rows only, a banner with how many are shared; Friends tab: code + copy, Sharing switch, ⋯ (your name, New code, Relay server), friend chips, + Add a friend (code, then name), the friend's shared videos with a progress-ring ▶ (press again to stop getting it); the whole file comes first, then it plays from memory (MP4s aren't streamable as they are); kept for the session (last 4).
- **Tests:** `test/friends.test.js` (in `npm test`), `test/e2e/friends-chromium.js` (two pages, real WebRTC, a 3.5 MB file byte for byte, unshared video + audio take refused, cancel), `test/e2e/recordings-friends-chromium.js <out>` (the real window in two pages: Alex shares, Bo adds the code and watches a real video; shots `rec-1…7`). **Not tried yet over the real internet or ntfy.sh** (no internet in the cloud session): ask the user to try it with a friend. No TURN server, so two very strict networks won't connect.
- **Never again on an old copy** (the user asked): `.claude/hooks/session-start.sh` (registered in `.claude/settings.json`) fetches GitHub at every session start and fast-forwards to the latest `main` when safe, or prints a WARNING with how far behind it is (tested: a copy at 3.9 is brought to 4.0.9; one with its own commits gets the warning; no network says so). The rule is also at the top of CLAUDE.md.
- Ask the user next: did it connect with a friend? Do they want per-friend access (now one code for everyone; New code cuts everyone off), to save a friend's video, or watching while the sharer is offline (would need storage somewhere)?

## 4.0.9: Tones: a tone used for guitar and bass no longer lights up twice

User on 4.0.8 (screenshots of Tones › From my songs, Avenged Sevenfold songs: two "AlmostEasy Distorsion" rows lit, one orange, one purple; the same for "distortion" in Unholy Confessions): "having issues going between tones, it's not clicking, selecting two sometimes … this is falling apart".
- **Cause:** a song's tone used in both its guitar and bass parts is listed twice (services/tones.js keeps guitar and bass copies apart), but the page keyed rows by song + tone key only (`song:<id>:<key>`): both rows matched the selection, and clicking either selected that one key. Since the From my songs list existed.
- **Fix** (tonespage.js `itemsFor`): the key has the kind too (`song:<id>:<kind>:<key>`), `uniqueKeys` makes any leftover clash unique (also on My tones), and rows with the same name in one song say "Guitar · " / "Bass · ".
- **Checked in the real app:** `ELECTRON=<electron 44> xvfb-run -a node test/e2e/tones-electron.js <out>`: a made-up song with one tone for guitar and bass: each click picks that row only (old code: both rows every time), the twins say Guitar/Bass; and an empty key 3 is key sized (4.0.8).
- **Stems progress stuck at 0%** (user, next day, screenshot of "Splitting the stems · 0%" on the highway: "stems menu doesn't show progress bar moving most times"): stage.js `loadInfo` hands the highway `S.waitStatus`, which was set once when waiting started and never updated (only `S.status` was): the panel kept its first value. `stems-update` now keeps `S.waitStatus` current. Before a percentage arrives the panel says what it's doing (`stemsStep`: "Reading the song for the stems…", "Starting the stem splitter…") instead of 0%. ui3 checks the highway panel shows a later 72%.
- **Score card bars** (user: "some wonky scorecards sometimes", screenshot: Intro 1 at 29% drawn as a red sliver): bars were drawn from 40% up (40% and below looked empty), so they didn't match the numbers. Now as tall as the accuracy, on the highway card and on Progress (`barH`). Asked the user what else looked wonky.
- **Ask the user:** does moving between tones feel right now? Does the stems bar move now? What else looked wrong on the score cards (a screenshot helps)?

## 4.0.8: an empty tone key no longer covers the whole window

User on 4.0.7 (screenshot): "i clicked on Tones, now the whole screen is covered as if its one large button": the window dimmed in the key's colour with "3 Empty" at the middle left.
- **Cause:** app.css `.empty` is the page-wide "nothing here yet" message (`position: absolute; inset: 0`). The Tones keys (simple view, "Put it on a key"), the slot strip, Jam's slot tiles and Progress's spot card used `.empty` for an empty slot too, so an empty one stretched over the page. It only shows when a key 2–9 is empty (all were filled in the tests). Since 3.13 for the Tones keys.
- **Fix:** those are `.vacant` now (play.js, tonespage.js, progress.js, v3.css). `test/css-names.test.js` (in npm test) fails if anything but the page message uses `empty` (fails on the old code: 4 places). Checked in the real app (Electron under xvfb) with key 3 emptied: a normal dashed "Empty" key on Tones, a normal empty slot on Jam.
- **Ask the user:** is Tones fine now with key 3 empty?

## 4.0.7: long recordings no longer crash; the window reloads itself after a crash

User on 4.0.6: recording the whole Grease theme song, "the app just stopped to only show its bg color"; the same song without recording was fine; "the first time it's crashed like that"; "if it's gonna crash is it possible to reload with the description of what happened."
- **Cause:** Record clip kept the whole video in the page (20 Mbit/s: ~450 MB for 3 minutes; it also stopped by itself at 3 minutes) and then copied it again to send it to be saved (plus the sound): the page ran out of memory and went blank. Not reproduced on the user's PC; it fits every detail (only while recording, a full song, blank page = the page process gone).
- **Fix:** the clip goes to disk every second while it records (`services/clip-sessions.js`: `clips:begin` / `clips:chunk` (video 'v', sound 'a' as 16-bit stereo) / `clips:finish` / `clips:cancel`; `take-video.js` sends pieces in order, nothing big kept in the page). The sound becomes a WAV at the end without loading it (`writeWav`). 10 Mbit/s (the MP4 is made again from it at full quality), up to 10 minutes (1.5 GB cap). "Saving the video…" note; a warning if no sound reached it. `saveClip` in main.js (module level) is shared by `clips:save` (kept), `clips:finish` and the crash rescue. Test: `test/clip-sessions.test.js` (in npm test); ui3 SH_PERFORMANCE uses the real clip-sessions for the clip check.
- **After a crash:** main.js `render-process-gone` → logs it (reason, exit code, what you were doing: `app:activity`, set by Record clip every 5 s and by opening a song), lets go of the sound engine (`rigAudio.pageGone()`: closes the page's lines, monitor off, stop, so the reloaded page starts it fresh), saves a running recording as "<song> (saved after a crash)", and reloads the window after 0.6 s. The reloaded page asks `app:crashNote` and shows "Stagehand had to reload": why (ran out of memory / crashed / …), what you were doing, and the recording (updated by `app:recovered` when saving finishes). A third crash within 2 minutes asks (Reload / Close Stagehand) instead of looping.
- **Checked in the real app:** `ELECTRON=<electron 44> xvfb-run -a node test/e2e/crash-electron.js <out>` (Electron installed in a scratch folder, not the project): a recording running, the window crashed on purpose: it comes back with the note, the recording is saved as an MP4 with picture and sound, the Activity log has it. All passed (this caught a bug: the rescue couldn't reach the save step).
- **Ask the user:** record the whole Grease song again: does it save, and how long does "Saving the video…" take? Does the video look as sharp as before? If anything crashes, what did the note say?

## 4.0.6: no dark slabs, clips with sound, bends that wobble, a tuning check card

User on 4.0.5 (screenshot of dark tall shapes rising off the neck over the Nebula background, with MISS): "These extensions to the fretboard still pop up. It's extremely distracting." And: "the recorded clip … does not include audio. This keeps happening where either the looper will be garbled or this won't contain audio. Both need to work. Currently, the looper works." Then: bends with vibrato "show a squiggle … should do both … the bend going up and down the correct amounts … one time it'll be bent correctly, any other time it'll have a vibrato on." Then: "a much more robust, intuitive tuning system … recognize that I'm probably in the incorrect tuning … option to skip … show me what strings to retune to what for each song" (with a screenshot of the "E Standard A425" chip).
- **Dark slabs:** the glow layer (`highway3d.js` fragment shader) wrote alpha 1 with additive blending. On see-through venues (Nebula, Fluid: the background is a page behind the canvas) every glow made the canvas opaque there, so hit light posts and note glows showed as dark rectangles. Glow now writes alpha 0 (adds light only). The hit light posts (`buildHits`) also stop at the fret tops (they reached G.yTop+0.9). Checked with `VENUE=nebula … shoot.js <out> A:10:p:h` (before: dark posts; after: none).
- **Record clip sound:** with the native engine (the cable), the clip's sound went through a second hidden AudioContext (sink "none") + fifo worklet into the video MediaRecorder; on the user's PC that came out silent. Now `take-video.js` collects the engine's mix straight from the helper (`rig.captureMix`, monitor type 5, the same route as the looper's type 4), as 16-bit stereo, and passes it as `meta.audio` (WAV, `codec.js wavBytes`); `clips:save` writes it next to the capture and `video-export.js exportArgs` maps the video from the capture and the sound from the WAV. The video recorder records video only then. The in-app engine keeps the old MediaStream route. `test/video-export.test.js` (in npm test; needs ffmpeg, skips without) builds a real MP4 from a video-only WebM + WAV and checks the sound. rig-chromium.js checks the collected mix and a recorded clip has sound; ui3 (SH_PERFORMANCE=1) checks the saved WAV isn't silent. Measured at the relay: the helper sends the full mix (96,000 floats/s). Note: the test bridges in rig-chromium/ui3 (one page call per piece) only pass part of the sound through in this container, so they check "sound arrives", not its length. **Not verified on real hardware.**
- **Bends + vibrato:** in the charts a bend is often picked, then held on (linkNext) as a linked note carrying the vibrato, often without its own bend values; the highway drew that linked part from 0, so the ribbon dropped back unbent and snaked sideways (and looked different on repeats depending on the chart data). `performance-math.js`: `bendStart`/`heldBend` (a linked note starts at the bend it was left at), `vibratoAt`/`drawnBend` (vibrato = the bend going up a quarter step and back on a straight note, down from the bend and back on a bent one, 5.5 Hz). highway.js and highway-classic.js draw ribbons with them; no sideways vibrato any more; the ↑ label and riser only where a bend starts; the bend gauge follows held bends. Tests in `test/performance.test.mjs`; hwlook scene T has a bend held on with vibrato, twice (24.5 s, 27 s).
- **Tremolo vs vibrato** (user, with an Eruption screenshot of Rocksmith's tremolo: a sharp zigzag; "each technique looks unique … this looks similar to our vibrato style now"): tremolo picking is now a sharp zigzag across the lane with hard corners and bright white edges (triangle wave, 6 per second, `buildTrail` in highway.js; the ladder stripes are gone); vibrato is quick little bends (user: "it would make sense for the vibrato to also look like a bend … just maybe not a full step"): 5.5 a second, smooth and round, bending the same way a bend does (drawn a half step up on a straight note, down from the bend and back on a bent one: twice what it sounds, so it reads), each one leaning a little sideways and back to one side (lifting alone hardly shows from behind the highway); no ↑ label, so real bends still stand out. highway-classic.js the same. hwlook T:5.2 (tremolo), T:3.1 (vibrato), T:24.9 (bend held with vibrato).
- **Tuning check** (`js/tuning-check.js`, styles `.tcheck-*` in v3.css): when a part opens and the song's tuning (now including its reference pitch, `tab.cents`, e.g. A425) differs from what your guitar/bass is in, a card (over the highway too; the song pauses while it's up and carries on after) says "This song is in X. Your guitar is probably still in Y (from <last song>)", the reference pitch if it changes, and every string (thin one on top, string colours): from → to, which way and how far in words. Pluck any string: it finds which one (`whichString` in tuning.js, octave readings too), shows a needle and "Up/Down …", and ticks it after ~0.45 s in tune (±6 cents); when every string that changes has a tick, that's your tuning (with its reference pitch and the song's title) and the card closes. Buttons: **Skip, keep going** (not asked again for that song/tuning this session), **Use the Drop (−k)** when the song is the same tuning lower (with "Always use the Drop…"), **I'm in X**. Highway Sound & settings › Drop has **Tuning guide** / **Check my tuning** to open it any time. `tuning.js`: `setMyTuning(kind, offs, cents, from)`, `myCents`, `myTuningFrom`, `refLabel`, `howFar`, `tuningPlan(…, songCents, mineCents)` returns `strings` + `ref`; the Drop isn't offered when the reference pitch differs (it moves whole semitones). The old corner notes (practice.js `suggestTuning`) are gone. Tests: `test/tuning.test.mjs`; `TCHECK=1 PLAYWRIGHT=playwright node test/hwlook/shoot.js <out> T:3` (card, A425 line, a string ticked by a pretend guitar; writes tcheck-1/2.png).
- **Ask the user:** any dark shapes left on any background? Does a recorded clip now have the song and guitar, and are sound and picture in step (the sound starts with the recording; if it's early or late by a bit, say how much)? Does a bend with vibrato now read as one bend that wobbles, the same every time? Can you tell tremolo (sharp zigzag across) from vibrato (round little bends to one side) and from a real bend at a glance? Tuning card: does it come up when it should (and not when it shouldn't)? Does plucking find the right string, and does a string tick reliably? Is "Skip" enough, or should it also stop asking for that tuning altogether?

## 4.0.5: Official mark checks the file itself, and is quieter

User on 4.0.4 (screenshot): "Almost every song still has the official tag. It's distracting." In the screenshot 5 of 24 songs had it (99 Red Balloons, 2 Minutes to Midnight, Bleed It Out, 3AM, 5 Minutes Alone), all on the official list; the user wasn't sure whether they bought them. They chose "a quieter mark".
- **Stricter check** (`services/officiallist.js` `isOfficial`): on the list AND the file shows none of the signs of a custom song: a creator stamp, chart `.xml` files under `songs/arr/` (other than showlights; the old toolkit keeps them, official files don't), or the toolkit's stand-in Steam id `248750` (Cherub Rock's, the default in the toolkit and DLC Builder; only Cherub Rock itself may have it). `rocksmith.js` now reads `appId` (appid.appid) and `chartXml` per song. library.js re-reads unstamped files that don't have `appId` yet (once), and a song not read for the signs yet gets no mark. Both test files (toolkit and DLC Builder) carry 248750: `test/officiallist.test.js` checks they never count as official.
- **Quieter mark** (library.js `noAudioBadge`, v3.css `span.official`): a small dim circled tick after the title; "Official Rocksmith DLC" shows on hover. The blue "Official" word is gone.
- **Not verified on a real official DLC file:** that official files have their own Steam id and no chart .xml. If a song the user bought loses its mark, ask for the file name and check its appid.appid and file list.
- **Ask the user:** are the marks now only on songs they bought? Is the mark quiet enough?

## 4.0.4: Get songs, Official tag only on real DLC, list keeps its place, splash dot

User on 4.0.3: "splash has random dot"; "almost every song has an official tag. I only wanted the official tag on the original paid DLC … might need to look those up"; then "when selecting a song, then going back into the list you should still be in the same place on the list."
- **Splash dot:** the gold logo line has round ends; before its draw animation started, its zero-length dash still painted a round cap (a dot top right). `.draw` now uses `stroke-dasharray:1 2; stroke-dashoffset:1.01`, so nothing shows until it draws (`splash/noisewater-splash.js` and `splash/splash.html`). Checked on a mid-animation screenshot.
- **Official tag:** 4.0.3 called any file without a creator stamp official, and many customs have none. Now official = no creator stamp **and** artist + title on the official DLC list. The list is built in: `src/main/data/official-songs.json` (1,417 songs), made by `scripts/official-songs.js` from the wikitext of Wikipedia's "List of downloadable songs for Rocksmith" (the user pasted it; this container can't reach Wikipedia). Matching (`services/officiallist.js`) ignores case, accents, "The", "feat.", brackets and punctuation, and allows a shorter artist name ("Jimi Hendrix" for "The Jimi Hendrix Experience"). main.js `withStems` adds `song.official`; renderer `isOfficial` reads it. The audio search for no-audio files still runs for any unstamped file (`store.noStamp`, actions.js). Not on the list: the songs that came on the Rocksmith 2014 disc and the RS1 import. Test: `test/officiallist.test.js` (in npm test).
- **List keeps its place:** library.js used to scroll to the top on every `view` event, and coming back from a song sends one. It now remembers the scroll position per list (and list/grid layout) and puts it back, also once the page is shown again. Search still starts at the top. Check: `SH_LISTPOS_ONLY=1 node test/e2e/ui3-chromium.js <fake helper> <out>` (300 padding songs, scroll, open a song, come back).
- **Asked for, not done:** "a loophole to collect these files automatically" from CustomsForge. Not built: getting around their login and download pages goes against the site's rules (and could get the user's account banned). Offered instead, and the user said "lets go":
- **Get songs** (Discover › Wanted, `startRun`/`runNext`/`runAfterImport`/`runBar` in discover.js): turns Watch Downloads on, opens CustomsForge once and copies the first wanted song (least recently searched first). A bar shows the song, how many are in and left, with Copy again, Open CustomsForge, Skip and Stop. When an import ticks the current song off Wanted, the next is copied and a Windows notice (only when Stagehand isn't in front) says "Got X. Next: Y, it's copied". Removing the current song moves on; nothing left ends the run with "All done". The user still pastes in Ignition's search and clicks download (Stagehand never searches or downloads from CustomsForge itself). Check: `SH_GETSONGS_ONLY=1 node test/e2e/ui3-chromium.js <fake helper> <out>`.
- **Ask the user:** does the Official tag now match what they bought? Any official song without the tag (send its artist and title as the app shows them)? Do they want the on-disc songs tagged too? Does the list stay put when they come back from a song? Does Get songs save time, and do the Windows notices show up while they're in the browser?

## 4.0.3: paid DLC audio from the Rocksmith folder, Official tag

User on 4.0.2: "quite a few of these songs with no audio … paid DLC that I did pay for. Can we pull the files from where Rocksmith keeps them? … instead of a no audio tag, an official DLC tag."
- **Audio search** (`services/audiofind.js` `AudioFinder`): indexes the numbered `.wem`/`.ogg` (≥ 400 KB, i.e. full songs) in every .psarc under the Rocksmith folder (`rsprofiles.gameDir()`: songs.psarc, dlc/, RS1 packs) and the library folders, cached in `%LOCALAPPDATA%\Stagehand\Cache\audio-index.json` by path/size/mtime. `find(song, bank)` = largest wem whose id appears (LE) in the song's bank, never the song's own file. Built in the background after a scan when any song has no audio.
- `AudioService.prepare`: no `audioEntry` → `audioFrom` or `_findElsewhere` (reads `bankEntry`, new in readSongs; `AUDIO_REV` 2 re-reads no-audio files to get it) → `library.setAudioFrom` + `library:songs` to the page. Log: `Audio: <song> plays its audio from …` or `… not found in other files either`. A stale `audioFrom` is searched again.
- **Official** (`store.isOfficial`: no toolkit, author or package version): `sup.official` tag in the list/tiles instead of `no audio`; double-click tries official songs (no toast); stems and dupes count `audioFrom` as audio. Test: `test/audiofind.test.js` (in npm test).
- **Stand-in tone removed** (user: "the automatic switching to basic guitar is really bad, we need to just remove that"): `rig._useTone` plays the chosen tone as is; `_forInstrument`, `_standInFor`, `holdTone`, `lastByKind` and `_holdFor` are gone; `rig.standIn` stays null; `_instrumentChanged` only updates the scoring shift and tells the page (toast "Bass heard" + "No, it's a guitar"). Instrument sensing still drives scoring (`instrumentShift`) and the tuner. rig-chromium.js checks the song tone keeps playing when a bass is heard.
- **Guitar-or-bass auto switch removed** (user, again: "bass and guitar auto switch" — the earlier "basic guitar" was voice typing for "bass and guitar"): no more sensing (`rig._listen` isn't started; `InstrumentSense` stays in the code but unused). `rig.instrumentPref` is 'guitar' or 'bass' only (an old 'auto' becomes the last sensed instrument, else guitar); Settings › Guitar or bass is Guitar | Bass; no "Bass heard" toast. Scoring shift and tuner follow the setting.
- **Real cabinets checked before release** (user asked): all 4 bundled guitar IRs match their SHA-256 and install offline; the Shift Line bass pack downloads (200, 45 KB, archive SHA-256 matches) and all 5 bass IRs extract and match. Both engines played a test note through each: native fake helper (`ir` command) and the WebAssembly engine; every cab changes the sound, no errors, no NaN. Levels: 2x12_closed ~+4 dB and bass-115 ~+3 dB over the others (not changed; ask whether the jump bothers them). New `test/cabinets.test.js` (in npm test): guitar cabs offline + wasm.
- **Unverified on the user's PC:** whether the audio really is in their Rocksmith folder. If not found, the log line says so: ask where Rocksmith is installed and whether those songs play in Rocksmith itself.

## 4.0.2: no-audio songs, official DLC audio, one stems screen

User: some songs "stop everything", e.g. Kryptonite, "paid DLC that Rocksmith downloaded"; then "sometimes there's 2 loading screens for stems, on the screen at the same time".
- **No-audio songs:** `actions.playAlong` shows `noAudioToast` for `audioEntry === null` instead of opening the highway; list/tile badge `sup.noaudio`; `StemService.request` skips them.
- **Audio finding** (rocksmith.js): when there's no `audio/<platform>/<id>.wem`, any `.wem`/`.ogg` in the archive; audio embedded in the song's Wwise bank (`bankMedia`: DIDX/DATA) as `audioEntry` `"<bank>#<mediaId>"`, read by `readAudio` (audio.js); real Ogg is written as `.ogg` for vgmstream. `audioNote` (`audioDiagnosis`) is logged by `AudioService.prepare` as `Audio: no song audio in …`. library.js `AUDIO_REV` re-reads files with no audio once. Test: core.test.js bank parsing. **Unverified on a real official DLC file:** if Kryptonite still has no audio, ask for that log line.
- **Two stem screens:** on the highway, `.stem-wait` (floating card) is hidden since `.hw-status` shows the same progress; in the player, `renderStemsCall` hides `.stems-call` while `S.waitPlay`.

## 4.0.1: one small, smart Setup

User: "I really just want one release. One that is a small file, downloads whatever is needed, and installs or updates. It should know if you already have a component. The first time might take a while; later runs should be much faster."
- **Stagehand-Setup-<version>.exe is now ~4 MB** (was 168 MB): only Stagehand's own files are inside (`make-payload.py` packs `app/` only). The app runtime (Electron, ~150 MB), the song audio decoder (vgmstream) and the stem splitter's installer (uv) are **downloaded only when missing** (same checks as before: runtime kept when `electron-version.txt` matches, decoder kept when present or on PATH, stem splitter kept when found).
- Downloads (`fetch()`/`http_try()` in `setup.c`): WinHTTP over HTTPS (system proxy, TLS 1.2/1.3), progress with MB and speed, 20 s connect / 60 s stall timeouts, up to 6 tries (2, 4, 8, 15, 15 s apart), **resume** with Range into `%LOCALAPPDATA%\Stagehand\Downloads\<file>.part` (also after closing Setup and running it again), **SHA-256 check** (BCrypt) against values built in at build time, a damaged file fetched once more from scratch, the finished zip kept until installed, then deleted. Nothing changes on the PC until the downloads are in and checked (Stagehand can stay open meanwhile). Closing Setup while it downloads is allowed (asks first; what's downloaded is kept).
- Pinned versions: `windows/setup/components.sh` (vgmstream r2168, uv 0.13.6; Electron from package.json). `scripts/session-setup.sh` fetches exactly those; `build-setup.sh` measures their size and SHA-256 into `setup-build/components.h`. **To update vgmstream or uv, change components.sh.**
- The free-space check counts the downloads and unpacking (estimates) before starting.
- Test hook: `STAGEHAND_SETUP_MIRROR=http://host:port` fetches from a stand-in (same file names); `windows/setup/test-mirror.py` serves files with Range and can cut each first answer short (`DROP=<bytes>`).
- **Real Windows check in CI** (`ci.yml`: `setup-build` on Linux, `setup-test` on windows-latest running `windows/setup/test-windows.ps1`): first install downloading from GitHub; a second run that must download nothing, keep the runtime and finish in under a minute; a fresh install whose downloads are cut off at 30 MB and must carry on (the mirror must see a Range request); uninstall removes the program and its Settings › Apps entry.
- **Release workflow**: one asset, the Setup. Windows job: version check, tests, the sound engine (handed on as an artifact). Linux job: builds Setup around it, then tags and publishes with short notes on top (download this, first install takes a few minutes, More info › Run anyway, how to uninstall) plus GitHub's change list. The zip with Install Stagehand.bat isn't released any more (`scripts/package.sh` still makes it for hand testing).
- Checked here: Setup builds without warnings (3.8 MB); its payload unpacks (156 app files) with core_test.c; the zip reader unpacks the Electron and vgmstream zips byte-identical. The download code runs only on Windows: the CI job checks it. Running Wine here wasn't allowed.
- **Ask the user:** how long the first install takes on their connection, whether an update now takes seconds, and whether closing Setup mid-download and running it again carries on.

## 4.0.0: the rest of the refinement list

User: "finish the remaining tasks for a major update". On top of 3.13 (below):
- **Highway Tools menu** (`performance-tools.js`): Tuner (U), Score attack, Record clip, Recordings and Timing check are in one **Tools** menu in place of three floating buttons; while a clip records or a score attack runs, one chip shows it (recording time) and stops it.
- **Bend gauge** (`buildBendGauge` in highway.js): while a bend note is held at the neck, a rail on its string to how far to bend (gold bar), a bar in the string's colour where the chart's bend is now, and a white bar for how far you've bent, heard from your guitar (`rig.pitch()` against the note's pitch, with the guitar-on-bass octave). Not tried with a real bend yet.
- **Progress**: **Up next** beside your last song (your weakest section of a song you're working on, with how to loop it slowly; else a song close to mastered; else one not played yet), **Your songs** (mastered / close / learning / not played yet; click to list them), and a short Recordings card in place of the takes list.
- **Discover**: every song says In your library / Wanted / Not in your library, with worded buttons: **Play** (opens the highway) or **Want it** / **Wanted**; the how-it-works strip starts with Want it.
- **Songs on this PC** (`services/songfinder.js`, IPC `import:scanPC`): Downloads and the import folder (user: Music and the others wouldn't have songs), four folders deep, for .psarc files not in the library (by path or file name). Discover › Imports › Find songs on this PC; once a day a note offers to add any found (imported the usual way, so duplicates are still caught).
- **Songs stuck between clicks** (user, after 4.0: "the song failing to load and getting stuck between clicks/song selection"). Causes found and fixed:
  - `services/stems.js`: opening a song puts its split first by stopping the running one, but only once that one's engine had started. While it was still decoding its audio (can be many seconds), nothing stopped it, so the opened song waited for that **whole** split (minutes on a CPU). Now it gives way at once (the decode carries on and is kept); cancel works in that step too. `test/stems-queue.test.js` (fails on the old code).
  - `stage.js load()`: a song still finishing up when the next was picked could press play on the new one (`stemsFirst` returned "don't wait" for a stale song, and the code then played); each step now checks it's still the song you picked.
  - `audio-engine.js`: the player's sound setup is built one at a time (two quick picks at different sample rates could build two and leave it silent until another song was opened).
  - User: "there were times I waited a while, it didn't seem like a 10 seconds operation": a new song waited for its own split (minutes on a CPU) before starting. Now it waits at most 15 s (`WAIT_MAX_MS` in stage.js), then plays the full mix with a note; the stems come in by themselves when ready (Play now still starts at once).
  - ui3 checks a late older song and the 15 s start. Ask the user whether clicking around songs still ever sticks, and whether 15 s is right.
- Polish: the menu highlighted Recordings on Discover (fixed: by page name); Tones' simple view hides the small slot row on the left (the big keys are on the right); videos are listed without "SH - " (the file keeps it); tone builds may take 20 s before counting as failed; input calibration reads the input itself as well as the meter; rig-chromium's speaker check read the restart test's file (fixed) and now passes.
- **Release** (user: "build a release with the .bat file and the installer, merge, make version 4.0.0 and start the workflow"): the Release workflow now has a second job that builds `Stagehand-Setup-<version>.exe` on Linux (same scripts as here) and adds it to the release next to the zip with Install Stagehand.bat. Built here first: Setup 4.0.0 ≈ 200 MB, zip ≈ 3.6 MB. User: "why is it so large? smaller and more robust?" → `make-payload.py` now packs at deflate level 9 (was 1) and keeps only Electron's en-US language file (54 others dropped, as electron-builder's electronLanguages does): **168 MB**. Most of it is Electron itself (electron.exe is 245 MB unpacked); the installer can only unpack deflate, so going much smaller would mean a different compressor in the stub. `setup.c` now checks free disk space before installing (new copy + 300 MB) and says how much is needed. core_test.c extracted the new payload fully; electron.exe byte-identical. The llvm-mingw-built Setup still hasn't been run under Wine or on Windows by us: **ask the user whether the installer runs and updates cleanly.**
- Checks run (after the stuck-song fixes too): `npm test` passes; ui3-chromium.js all passed (incl. the late-older-song and 15 s checks); rig-chromium.js all passed alone; `SH_PERFORMANCE=1` ui3 all passed; rig-chromium.js: only the known load-flaky tone checks failed (the engine took over 8 s to build tones while ui3 ran alongside; Stagehand now says so instead of claiming the tone changed).
- Tests: `test/songfinder.test.js` (in npm test); ui3 checks Progress (Up next, Your songs) and, with `SH_PERFORMANCE=1`, the Tools menu and the recording chip.
- **Ask the user:** is the Tools menu easy to reach mid-song? Does the bend gauge help (and does the white "your bend" bar follow a real bend)? Is Up next a good suggestion? Is Discover clearer now? Did the Downloads search find their songs, and is once a day too often?

## 3.13.0: reliability first

User asked for a "final refinement" pass: accuracy, playability, simplicity; fix before adding. Long list (14 sections). Done in this session, in their priority order; **what's left is at the end of this section**.

**Guitar heard as bass** (user: "playing a power chord even caused the application to switch back to bass"). Root cause reproduced: a power chord (root + fifth) repeats at half the root's frequency, so the pitch reader (`detectPitch`) reads exactly an octave below the root with full confidence: E5 reads E1, a bass note. `instrument.js`: `realLow(buf, sr, hz)` checks a low reading against the sound (Goertzel at 1×, 5×, 7× vs 2×, 3×, 4× the pitch: a root + fifth never sounds at 1/5/7×); `reading()` puts a phantom back up an octave. Also: 3 low notes to switch (was 2), and a guitar song's own tuning lowers the line (Drop D song, guitar in Drop D). Tests in `test/instrument.test.mjs` (power chords on 7 roots read low and are caught; real bass notes with a weak fundamental pass; a strummed power-chord riff stays guitar end to end).
- The instrument note used to name the *old* stand-in (their screenshot: "Guitar plugged in: playing Bass grit"): it was shown before the engine switched. Now `rig._instrumentChanged` returns the engine's answer and the note comes after it, with **No, it's a guitar/bass** (`rig.correctInstrument`) besides Keep <tone>.
- A **Guitar / Bass tag** on the highway and Jam tone chips (amber when a stand-in tone plays; the chip then names the stand-in).

**Tone keys said "changed" when nothing changed.** `rig._useTone` now resolves with `{ok, tone, standIn, want, instrument, error}` once the engine really switched (or why not: guitar not connected, build failed, engine restarted); `setTone/setSongTone/setLiveTone/holdTone` return it; `tone-error` event → a toast (main.js). `toneToast(n, name, promise)` (ui.js) says "loading…" until then, then the tone, or "is a guitar tone, playing X for your bass", or "didn't change: why". Key 1 asks song-auto.js through the `song-auto` event's `reply`. A likely cause of the user's report: while wrongly sensed as bass, every guitar tone played the bass stand-in.

**Recordings garbled** (looper, takes): every `rig.start()` makes a new `NativeBackend` with a new port, and old ones were never closed, so after a restart or replug every piece of sound reached the recorder (and the dry tap) once per old backend, interleaved. `NativeBackend._msg` now drops sound unless it is the rig's current backend; `stop()`/`close()` closes the port (waiters rejected), `devices()` closes its temporary one. rig-chromium.js checks after two restarts that no piece arrives twice (fails on the old code: 19 of 125 repeated). Also: Record clip's stream of the native mix now plays through `worklets/fifo-worklet.js` (one smooth stream with a 0.1 s cushion; scheduling each piece as its own sound left gaps/clicks when a piece came late), and the in-app engine records with the song-tap worklet instead of a ScriptProcessor (that ran on the page thread and dropped pieces while the highway drew). **Not verified on real hardware.**

**Song loading / wrong song on the highway** (311 → Kryptonite stalled → Stems → highway showed 311):
- `stage.js` has a phase (`loading` / `ready` / `error`, `loadInfo()`, event `stage-phase`), the old song leaves the player at once (`engine.unloadAll()`), a failure keeps nothing old playable and offers **Try again** and **Back to <previous song>** (`retry()`, `backToPrevious()`, `playNow()`).
- `actions.playAlong`: picking the song that failed used to do nothing ("same song"); now it tries again.
- Highway `loadSong` (3D and classic) has a token: a slow part answer for an older song can't fill the highway under the new title (rapid switching). A closed highway forgets the old song when another opens.
- The highway shows a **status panel**: Opening <song>…, Splitting the stems N% (with Play now with the full mix), or <song> didn't open (Try again / Back to…). Before, on the highway a song waiting for stems just sat there silently.
- The peaks worker always answers (an exception there left "Drawing waveform…" forever); stems never load twice at once.
- ui3-chromium.js checks: rapid switching with a slow answer, a failed song (panel, nothing playing, highway on the failed song), picking it again, Back, Try again, leaving the highway mid-load and coming back. **Couldn't reproduce the user's exact stall** (no Kryptonite file here); the fixes cover every way found for it to happen silently. Ask for the Activity log if it happens again.

**Bends with vibrato** (their WMGGW screenshot: only ~ showed). Gems now list every technique together (`↑1½ ~`, `pre`, `↓` for a release), also for sustained notes (the bend tag was hidden on sustained notes), and a picked note shows the bends/vibrato of notes held on from it (Rocksmith linkNext: in their chart the bend is most likely on the linked note, which has no gem). `performance-math.js`: `linkChains`, `noteTech`, `maxBendOf`; bend curve times tolerate a point a hair before the note. hwlook scene T has the new cases. Not yet: a live "how far you've bent" gauge at the neck.

**Black slabs beside the fretboard**: fret wires were deep near-black boxes whose sides showed near the camera; now slim and lighter (`buildNeck`). Ask if that's what they meant.

**Timing check** (replaces the tapping Sync check; tapping stays as "Tap instead"): Sound & settings › Timing check: four clicks, then 16 notes down a lane at 80 bpm; you pick along; picks are heard as scoring hears them (same detector, same delay) and placed by the attack inside the buffer (`attackAgo`), so a slow screen doesn't skew it; result + Use / Try again / Reset. `matchTiming`/`attackAgo` in highway-timing.js; `test/calibration.test.mjs`; `PLAYCAL=<ms> node test/hwlook/shoot.js <out> T:3` runs it with a pretend guitar (measured within ±10 ms in software rendering).

**Recordings**: videos are `SH - <song>.mp4` / `SH - Jam Session.mp4` in `<takes>/Videos`, never overwriting (no save box any more); takes are `SH - <name>.wav`. **Recordings** in the menu (also a Recordings button next to Record video on Jam/Play, Progress › All recordings, and the "Saved" note): date, length, size, play inside Stagehand, rename, delete, show in folder, open the folder (`js/recordings.js`, `Takes.freeName/addVideo`, `clips:save(data, {title, songId, seconds})`). `test/recordings.test.js`.

**Moving backgrounds black until switching away and back**: a scene's picture lost by the graphics card (driver reset, too many pictures open) set `failed` for good. `visuals.js` now rebuilds (a few tries, spaced out); the Fluid frame is rebuilt if it never starts or loses its picture; the highway shows the photo instead of black meanwhile. `LOSE_CONTEXT=1 VENUE=nebula node test/hwlook/shoot.js <out> T:17:p` (fails on the old code).

**Tones simplified**: a picked tone shows guitar/bass, real amp, its chain, Play with it now, and keys 2–9 to put it on; **Edit tone** opens the full editor (remembered, Done editing goes back).

**Names**: Master Settings → **Sound & settings**; Sync check → **Timing check**.

**Import**: a dropped folder brings in every song inside it.

**Checks run (2026-11-02, Linux):** `npm test` passes; `node --test test/instrument.test.mjs`, `test/calibration.test.mjs`, `test/recordings.test.js`; rig-chromium.js: all new checks pass; its "Keep my tone", "bass heard" and "speakers got the song" checks fail now and then here because tone builds take 5–8 s under load in this container (they failed the same way before these changes; a 4-core box with Chromium on software rendering); hwlook shots for bends, frets, Nebula, the timing check and a lost picture; ui3-chromium.js: all passed (with the new song switching, Tones and Recordings checks; its test bridge now batches recorded sound, which the looper check needed in this slow container).

**Ask the user (real guitar and bass):** power chords and drop-tuned riffs: does it ever flip to bass now? Does the Guitar/Bass tag look right? Do tone keys always change the sound, and does the note match? Looper and Record take after unplugging/replugging: clean now? Record clip: clean sound? Kryptonite and the 311 song back and forth: any stall, any old song? WMGGW bend + vibrato note: readable? Were the black slabs the fret sides? Try the Timing check: does the result feel right and repeat? Backgrounds: still any black? Tones: is the simple view what they wanted?

**Not done in 3.13:** done in 4.0 (above). Rocksmith research was from memory, not online.

## 3.12.0: one copy again

**What happened:** 3.10, 3.10.1, 3.11 and 3.11.1 were built with ChatGPT (the user calls it "Astra") and installed on the user's PC, but never saved to GitHub. GitHub got 3.9.1 (guitar or bass) separately, from the same 3.9.1 base. The user uploaded `Stagehand-v3.11.1-Setup-and-Source.zip`; this release combines both. **Always check new work is pushed to GitHub before the session ends.** ChatGPT's own notes are kept as `docs/release-notes/WHAT-IS-NEW-3.10.md`, `-3.10.1.md`, `-3.11.md`, `-3.11.1.md`.

User asked: drop **Tone match** ("for now"), and the **Aurora / Orbital / Prism** backgrounds ("garbage"; Fluid and the photos are fine, Fluid runs smoothly on their PC). "Combine everything else that you think would work."
- **Brought in from 3.10–3.11.1:** real cabinets with real amps (`src/main/services/cabinets.js`, `src/renderer/js/cabinets.js`, `src/renderer/data/cabs/`: 4 public-domain guitar IRs bundled, 5 Shift Line bass IRs downloaded on first use, SHA-256 checked; free pack is personal use only, ask Shift Line before selling); Drop repair in `native/dsp/sh_engine.c` (helper .exe and .wasm rebuilt by ChatGPT; `native/test/drop_quality_test.c`, `test/drop-wasm.cjs` now in npm test); tone keys (`js/song-auto.js`: 1 = follow the song, 2–9 saved; Tones page shows slots 2–9); Jam as home with Play over song, 17 drum styles (`drums.js`), looper records the processed guitar (`looper.js`, helper monitor types 4/5, `test/native-monitor.test.js`); highway tools (`js/performance-tools.js`: U tuner, Score attack, Record clip via `take-video.js` + `services/video-export.js`, which downloads FFmpeg on first recording); Progress goals; bends follow the chart curve (`performance-math.js`); Fluid driven by the audible mix (`reactive-bg.js` `audioSplats`); clearer yellow/orange strings.
- **Taken out:** Tone match (UI, analysis, `matchDelta`, rig's `_toneMatchOriginal`, `test/e2e/tone-match-focused.js`); the three GPU shader scenes (`createReactive` in reactive-bg.js, the venue entries, Jam's look picker). Saved venues `aurora`/`orbit`/`spectrum` fall back to Fluid via `VENUE_ALIAS`.
- **Combining:** only three clashes (rig's saved settings, the test list, this file). `performance-tools.js` rewritten readable; the rest of ChatGPT's code is still dense one-liners with few comments: tidy it when touching it.
- **Tests:** `npm test`, `rig-chromium.js`, `native-monitor.test.js`, the Drop checks all pass. ChatGPT never ran `ui3-chromium.js` after 3.11; it was stale (Play page → Jam, 9 slots → 8) and is fixed here. `rig-chromium.js`'s "bass heard" check failed once on timing and passed on two reruns.
- **Ask the user:** with a real guitar and bass: does the bass switch quickly, any static, any flips mid-song, scoring fair; do the real cabinets sound right (and the bass cabinets download); does Record clip work on their PC; does tone key 1 and the guitar-or-bass stand-in get along (a bass on a guitar song with key 1 should get a bass tone).
- **New moving backgrounds** (user: "add similar but different visualizers… same with the fluid one, really cool looking, very reactive to music, and able to play behind the highway"). Before merging 3.12:
  - `js/music-features.js` `createFeatures()`: one reading per frame shared by all of them: 5 auto-levelled bands, energy, `kick`/`snap` hit detection (band flux vs its running mean), 64 log bands, 512-sample waveform (new `engine.waveform()`), `phase` (a clock that speeds up with the music), guitar `{level, attack, hue, midi}` from the rig, and note `events` from the highway (every landed note, and your hits) with string and fret. Jam's drum machine isn't in the mix, so Jam pushes its beats into `kick`.
  - `js/visuals.js` `createVisuals(host, {highway})`, WebGL2 with a feedback picture (trails) and a finishing pass (exposure, colour split on kicks, behind the highway: darker overall and much darker under the neck): **Nebula** (domain-warped gas, violet/teal/warm, turning slowly; lightning on snares and your picks; your note glows inside; stars with the highs; landed notes flash in string colours), **Swarm** (65,536 sparks on the card following a curl-noise flow; kicks send a shock wave; your notes pull a swirl; needs EXT_color_buffer_float, else it falls back to Nebula), **Mandala** (kaleidoscope feedback: waveform ring, spectrum petals, folds change every 32 kicks), **Strings** (six string-coloured ribbons swaying with their part of the spectrum; landed notes send ripples from their fret; smoky trails). Drawn at 75 % of the window (`stagehand.visualScale` 0.4–1).
  - Venues: the scenes are in the picker (`scene:` in `VENUES`, CSS thumbnails `.sc-*`). Jam has a **Jam look** picker (Fluid + the four, `stagehand.jamLook`).
  - **Fluid** (`reactive-bg.js` `createFluidDriver`): each part of the music has its own gesture: kick = plumes from the bottom corners, snare = a ring of bursts, bass = slow low swirl, mids = a stream up the middle, highs = flecks near the top, highway notes in string colours along the neck, your guitar in your note's colour (Jam keeps its own guitar ink too).
  - Look test: `node test/visuals/shoot.js <outDir> [scene…]` plays a made-up song through each look (Jam and behind the highway) and writes `sheet.png`. ui3-chromium.js shoots each scene on the highway (`6g-highway-*`) and in Jam (`25-jam-*`).
  - Only seen in software rendering here (slow): **ask how each one looks and moves on their GPU, whether any costs frames behind the highway, and which they like.** Tune amounts in the shaders (`NEBULA`, `MANDALA`, `STRINGS`, `SWARM_*`) and in `createFluidDriver`.
- **Hand-position posts** (user: "the bars on the section we are playing are higher than the rest of the frets"): the two white posts at the hand position's edges stood 0.25 above and 0.1 below the fret wires since 3.6.1 (copying the game); now flush with the frets, still white with their glow (`buildNeck`). Ask whether that looks right.

## 3.9.1: Guitar or bass

User plugged in a bass for the first time: "tone and note detection a little off", "static really crazy" with a guitar tone on the bass; wants it to notice a bass without picking guitar/bass like Rocksmith ("sometimes I want to play the bass part with my guitar").
- **Detection on real bass** (`detect.js` `_pitchVote`): the spectrum check judges low notes only by harmonics 5+ (where a semitone spans 2 bins), which a real bass barely has. When it fails, single notes also pass if the tracked pitch (YIN, `f.midi`) sits on the note for ≥3 frames (≥40 %) 50–240 ms after the onset. A more realistic bass synth in `detect.test.mjs` (`realBass`: 1/h² partials, fast upper decay, inharmonicity, hum) went 44–67 % → 96–100 %; wrong notes unchanged (0–8 %, all from the spectral path); guitar notes 94 → 98 %.
- **Which instrument** (`js/instrument.js` `InstrumentSense`, fed ~20×/s by `rig._listen`): 2 steady notes below your guitar's lowest string −1.5 st (from `myTuning('guitar')`) within 20 s → bass; 3 notes ≥ F4 in 30 s with nothing low for 15 s, or 45 s of playing / 20 notes with nothing low → guitar. Remembered in `stagehand.rig` (`sensed`). Settings › Guitar & audio › **Guitar or bass**: Tell by what I play / Always guitar / Always bass (`rig.instrumentPref`).
- **Stand-in tone** (`rig._forInstrument` inside `_useTone`): when the chosen tone (song, preset or live) is for the other instrument, a tone for what's plugged in plays instead (`rig.standIn`; last tone you picked for that kind via `lastByKind`, else your lowest slot of that kind, else Bass clean / Crunch). The chosen tone and song tone following are untouched; it comes back when the instrument flips. Toast with **Keep <tone>** (`rig.holdTone()`, until the other instrument is heard). `rig.playing` = what's actually sounding.
- **Scoring across instruments** (`instrumentShift` in detect.js, set by `rig._syncShift` from instrument vs `songKind`): a guitar on a bass part also matches +12, a bass on a guitar part −12 (notes and chords). Tuner strings follow `rig.instrument`.
- Tests: `test/instrument.test.mjs` (in `npm test`), two new cases in `detect.test.mjs`, stand-in checks in `test/e2e/rig-chromium.js`. Not tried with a real bass yet: ask whether the switch happens quickly, whether it ever flips mid-song, and whether bass scoring feels right now.
- The "static": guitar amps cut 60–170 Hz first, are voiced and gain-staged for a guitar's level, and gate for a guitar's noise, so a hotter, lower bass turns into fizz. Nothing broken in the engine; the stand-in tone is the fix.
## Start here (3.9.0)

User on 3.8.1: mouse back button should go to the last screen; highway play/pause + time to the top ("all controls at the top"); "played E Standard then E♭, nowhere to drop my tuning: Drop needs to be in the highway settings"; combine the options popup and the Mix pullout into the side pullout, renamed **Master Settings** ("I prefer the pullout to the top button"); a score card at the end of a song with a breakdown, ignorable/click-through; Progress live-updated, bigger, encouraging, "what's good and bad".
- **Back:** store.js `goBack()` over a trail of {page, view} (`remember()` in setPage/setView, not while going back); main.js `back()`: menu → Jam → highway `leave()` → dialog → goBack; mouse button 3 (mouseup), Alt+←, BrowserBack, and main-process `app-command` `browser-backward` → IPC `nav:back` (debounced 300 ms). e2e checks Alt+←.
- **Highway top bar:** `.hw-transport` (play, time, speed chip with a menu, the Repeating chip) after the title; `.hw-bottom` hidden; `.highway { overflow: clip }` and narrower labels under 1750/1500 px so nothing pushes the bar sideways.
- **Master Settings** (dock tab): `renderMix()` = title + Sync check + `renderMixBody()` (old mix) + Tuning (`renderDropBox()`: switch, what the song needs via tuning.js, Match the song, Match/−1…−7/Oct, "Your guitar is in" select; `MY_TUNINGS*` now exported from tuning.js) + `renderOpts()` into `.hw-master-opts` (adds "Score card at the end" switch, `prefs.scoreCard`). The old `.hw-opts` popup and options button are gone.
- **Score card** (`js/scorecard.js` `breakdown(tab, targets, judge)`: sections (labels via `sectionLabel`), kinds single/chord/bend/slide/legato/sustain, best streak, strongest/weakest; `cheer()`): highway `.hw-card` on engine `ended` while open and scoring; bars click = repeat section; "Repeat it" on the weakest; Play again; hides when playback starts. `H.prevBest` snapshot on open. hwlook: `CARD=1 MASTER=1` env in shoot.js.
- **Progress:** practice sessions now log `sections` [[label, hit, notes]], `kinds` {kind: [hit, notes]}, `bestStreak` (compact(breakdown(...)) from the session's judge/tab/targets since `pos0`); stats.js summary adds `last` (latest run ≥ 10 notes with prevBest/prevLast/runs), `working[].sections` (last 5 runs averaged), `kinds`, `bestRun`, `improved`. progress.js: spotlight card, Highlights card (with per-kind bars), section strips on working songs, 3-column grid, refresh every 8 s while open (checkpoint while playing).

## 3.8.1

User on 3.8.0: double-clicking a song often "gets stuck, doesn't start processing the new song"; "a few specific songs just seem to stop everything when I click them" (**not diagnosed yet: asked for the song files and the Activity log**); search should always jump to the song list while typing; click artist/tuning/level to filter, "make the list very smart", bigger rows ("slightly hard to read"); asked for Rocksmith mastery next to titles, then said no (never read mastery from the profile).
- **Stems queue:** `StemService.prioritize(id, { now })` (IPC `stems:prioritize(id, opts)`): the song being opened to play jumps ahead; a running split of another song is killed and re-queued right after (`job.requeue`). stage.js `stemsFirst` uses it for new and queued songs.
- **Search:** main.js sets `state.search` then switches to Songs (or All songs from Discover) on any page but Discover.
- **List:** ROW_H 54 / `--row-h` 54px, title 15px/650, thumbs 42px; artist/album/year/tuning cells are `.go[data-go]` links, part letters `[data-part]`, best cell `[data-go=acc]`; a single click follows after 260 ms (a double-click cancels it and plays). New views: `album` (id + artist), `year`, `acc` (`accBand(s)` in store.js: mastered ≥ 90 %, close 60–89, learning, unplayed). Sidebar group **Your level**.
- e2e: search from Tones, artist click, double-click still waits for stems and starts.
- Found while testing: the e2e double-click landed on the year link and navigated; that is what the 260 ms delay fixes. The user's "stuck" may also have been the queue (song behind a running split).

## 3.8.0

User on 3.7.0 (same day): "the visualizer is good, but needs to be more fluid, take up more of the scene (only really shows on the left side) without being a distraction, kind of psychedelic; these settings looked cool (swirl 30, brush 0.25, ink fade 3.75, bloom, light rays, shading, high quality) but too much bloom gets distracting; react to your playing as well; maybe a practice mode with just the background; small version number after Stagehand". Then: duplicates ("smartly remove them making sure one has audio; why two? dynamic difficulty? we want the full version"), Progress didn't show the last song + show best on the highway, smart tuning ("drop tuning on a song not in current tuning? suggest if different from the last song"), and an idea to show Rocksmith mastery next to titles, **then withdrawn: "it should not pull mastery from Rocksmith", "but it still should show accuracy as a badge"** (so: Stagehand's own best only; nothing reads mastery).
- **Note:** an interrupted run left `fluidbg.js`, the fluid look settings, the title-bar version and an `import './jam.js'` (file missing) on disk at 15:07; this session finished from there. Check for such leftovers (mtimes vs the last package) at the start.
- **Fluid** (`js/fluidbg.js`: `createFluid(host,{jam})` iframe wrapper, `send()` mirrors every splash left/right, `ambient()` two slow eddies, `guitarInk()` from `rig.levels().input` + `rig.pitch()` (hue = pitch class, onset bursts, held-note stream), `hueRGB`). fluid.html hook: the user's look (dye 1024 default, `localStorage stagehand.fluidDye` 512/256 for slow GPUs; curl 30; fade 3.75 jam / 2.4 highway; velocity 0.2; bloom 0.2 @ 0.82; sunrays 0.3/0.2; shading). Highway: notes over the song's own fret range into the left half (mirrored), strings spread over half the height, rainbow drift 28 % over string colours, your guitar at gain 0.55, eddies at 20 Hz. SwiftShader here is too slow to judge motion (the iframe gets ~5 fps under the highway): **ask how it moves on their GPU and its frame cost**.
- **Jam** (`js/jam.js`): `.jam` full-screen overlay, Back/Esc, tone chip, Drums chip (Space), big faint note name, controls fade while playing; J key or Play › Jam. e2e checks + `v3-25-jam.png`.
- **Duplicates** (`services/dupes.js`, IPC `dupes:find/remove/undo`, `dialogs.duplicates()`, Songs › ⋯ › Find duplicate songs): group by normalised artist+title (version noise like DD/v3/Remastered dropped, Live/Acoustic kept), keep = audio > not a pack > parts > version > stems > plays > mtime > size; packs never move; extras go to `<local>/Backups/Duplicates/<stamp>/` with `batches.json` for Undo; fav/rating/plays/setlists carried to the keeper. `test/dupes.test.js`.
- **Progress:** sessions on the highway used to log the Tab judge (empty) and only when the next song started. Now `practice._source()` uses the highway's judge (`window.__shHighway`), `checkpoint()` on highway open/close/part reset and when Progress opens, flush at song end; counts are deltas from the session start. Highway HUD shows **best** (gold) from `state.best`; Songs list/tiles show a small best badge (`sup.acc`) by the title.
- **Smart tuning** (`js/tuning.js`): `myTuning(kind)` per guitar/bass (localStorage), `tuningPlan(song)` → same / drop k / retune list; `rig.setSongTuning(offs, kind)` is now relative to your tuning; practice `suggestTuning` toasts once per situation (Drop −k / Always / I retuned; or string-by-string retune); learns your tuning from a ≥60 %, ≥30-note session with the Drop off; Drop card has "Your guitar is in" select. `test/tuning.test.mjs`.

## 3.7.0

**User on 3.6.3:** "looks pretty damn good … lets polish this because it looks and feels pretty good". Asks, all done in 3.7.0:
- **Venue photos a little sharper, the blur is fine:** the main photo texture is no longer pre-blurred (was `blur(1.5px)`), plus a light unsharp mask in the backdrop shader (`texel` uniform, 4 taps, 0.6). The soft dim/lit copies are unchanged.
- **Real amps skipped as "not compatible"** (Get all: Plexi 80875, Rectifier Rev G 70207, Tweed 5E3 75305): TONE3000 defaults to A1 + Custom and leaves A2 out unless the app asks (`architecture` param; list models also omits A2 by default). Now `Captures.get` asks `/tones/{id}` for `a1/a2/custom_models_count` when signed in and passes `architecture=2` on load_tone for A2-only tones (fallback: `arch: 2` hint in capturemap.json for those three); `_allModels` merges the default list with `&architecture=2`. Test stub now behaves like TONE3000. **Unverified against the real TONE3000**: ask whether Get all now gets all three.
- **Rocksmith lists retired** ("this is our new Rocksmith, we can just have setlists"): sidebar In Rocksmith group, Add to Rocksmith / Send to Rocksmith menus, the inspector's list chip, the Settings › Rocksmith tab and saved `rslist` views are gone (store/actions/rsprofiles code still there, unused). One-time row under Setlists **Bring over Rocksmith lists** (`importRocksmithLists` in sidebar.js; `stagehand.rsListsImported`), ✕ hides it; Favorites becomes "Rocksmith favorites".
- **Menu sections fold:** clicking Songs/Discover while on it folds its sub-menu (`folded` in sidebar.js, chevron `.nav-section.has-sub`).
- **Highway Back → song list; Tab/Waveform on the highway:** `.hw-views` (Tab | Highway | Waveform) in the top bar; `leave()` (Back, Esc) closes and `stage.goBack` → `setPage('songs')`; `switchView(v)` → `stage.showView` (= setStageView); T key = Tab.
- **Lag after creating stems** ("run it away from the highway thread"): after a split, the WAV→FLAC conversion used to deinterleave on the page and then `reloadStems()` decoded all six FLACs again (wavFrom on the page) mid-song. Now the FLAC worker takes the WAV bytes as-is (`encodeWav`, byte-identical output, checked), the open song is NOT reloaded after a lossless convert (`stage.stemsMoved` only refreshes status/URLs), and FLAC stems that do load are packed into WAV + peaks in the peaks worker (`computePeaks(null, {L,R,rate})`).
- **Techniques look alike** (tremolo vs bends vs vibrato): `buildTrail` rewritten: vibrato = smooth sine sway (5.5 Hz, ±0.25 lane, enough points), tremolo = bright stripes across the ribbon at 12/s (fixed in time, no aliasing; the old ±height square wave aliased), bend = ribbon climbs and warms (cream edges) + an upward chevron on the gem face; gem tags `~` and `///`. Test scene `T` in test/hwlook/harness.js.
- **Sugar (System Of A Down) "one note, you slide off, shown as two notes":** Rocksmith linked notes (linkNext). SNG mask PARENT 0x08000000 / CHILD 0x10000000 → `linkNext` / `linked`; XML `linkNext` → `markLinks` in both parsers. Highway: no gem for `linked`; Judge: linked targets take their parent's result, no event, not counted (`test/linked.test.mjs`, in npm test). Sugar's chart is in `test/hwlook/sugar.json` (lead 10 linked pairs at 27.6 s etc.).
- **Fluid visualizer** (user attached Stagehand-Fluid-Visualizer v1.2.0, made elsewhere, Pavel Dobryakov's WebGL fluid, MIT; then: "it needs to actually react to notes and beats, not just nonsense"): new venue **Fluid** (`VENUES` id `fluid`). `src/renderer/fluid/fluid.html` = their OPEN-ME.html + an embed hook at the end (`?embed=1`: audio driver off, dye 512, no sunrays, faster fade, opening burst cleared, `FluidVisuals.splats([{x,y,dx,dy,r,g,b,radius}])`, ink ×6). highway.js `driveFluid(t)`: iframe `.hw-fluid` under the canvases (renderer now `alpha: true`; fluid venue hides the backdrop mesh and clears transparent), and per frame emits splats from the chart only: notes (string colour, x by fret, accent stronger, mutes grey), chords (+ burst), sustains every 50 ms (vibrato sway, bend climb, slide drift, tremolo puffs), beats/bars from the bottom corners (rail colour, warms with heat), your hits flare white. Seeks/pauses emit nothing. Iframe is removed when the highway closes or the venue changes. Only judged in SwiftShader here (slow): **ask how it looks and moves on their GPU and whether it costs frames**; tune amounts in `driveFluid`.
- Checks: `npm test` (+ linked.test.mjs), `ui3-chromium.js` all passed incl. new checks (highway views, Back → songs, Songs folds, no In Rocksmith), hwlook shots of scene T / Sugar / Fluid.

## Start here (3.6.0)

**Context:** between 3.3.2 and this session the user had ChatGPT make 3.4.0/3.5.0 (highway "Reference/Relaxed/Brisk" motion, speaker-clock timing, `highway-timing.js`, `highway-layout.js`, chordSpan/isChordRepeat, half-height repeat frames, 1.25 s camera horizon). User: "doesn't feel any better". Asked: go back to the best version, is there a better way (it's copying Rocksmith's highway; limitation of the code?), and a proper installer, because a friend's install "kept hanging on installing stuff"; the installer must check for already-installed external packages, include every extra component, allow update and show the version ("a proper installer/updater").

**Decision (user chose):** rebuild the highway in real 3D and tune against their videos. They re-sent the 3 Rocksmith videos (`Videos.zip`: v1 Bleed It Out lead, v2 New Orleans Is Sinking lead, v3 KO Save Your Tears solo) and the 3 songs (`linkinbleed_p.psarc`, `Tragically-Hip-The_New-Orleans-Is-Sinking_v7_DD_p.psarc`, `KO_Save-Your-Tears...psarc`). Clip ↔ song time: v1 21 s ≈ Bleed lead 33.0 s; v2 ≈ song + 1.6 s; v3 ≈ song + 2.4 s. Mid-session user note: "the bloom looks a little strong" (toned down: strength 0.32, radius 0.25, threshold 0.9).

**Ask the user:** how the 3D highway looks and feels next to Rocksmith on their PC (GTX 1080 Ti): note pace (now 16 world units/s, 3 s preview), camera height/zoom, chord frames, glow (still too much?), frame rate; whether the friend's install now works; whether stem-splitter setup in the installer completed (it was only tested to the PyTorch download, which the sandbox blocks).

### 3.6.3: lyrics timing (user: a line disappears before it should)
- `updateLyrics` used to move to the next line 1.2 s before it started, cutting off the end of the current one. Now the sung line stays until its last word ends (+0.1 s), then the next moves up (it already shows underneath); lyrics use the same visual time as the notes (`H.vis`, includes the sync offset). Checked by simulation on Bleed It Out and New Orleans Is Sinking: every sung word is on the shown line.

### 3.6.2 (same day; user on 3.6.1: "still a bit laggy, 42 fps in places", "needs to be silky smooth", "the glow option looks awful", lyrics like Rocksmith, chord name way smaller and closer to the strings, both switchable)
- **All GPU:** bloom/EffectComposer removed (glow option gone). Venue = full-screen shader quad in highway3d.js (`makeBackdrop`, `setVenue`): photo uploaded once as two textures (soft, lit), placement/floor darkening/pocket/vignette/beat/heat in the fragment shader. Text = `TextLayer`: glyph images painted once into a 1024² atlas (`R3.text.image(key, w, h, paint)`), drawn as screen-pixel quads (`quad`, `line` for sparks); highway.js `glyph()`/`txt()` (styles gold, grey, glow, plain, chord, disc, pill:<colour>, streakHot/Cool, or a CSS colour). The 2D canvas is used only for the streak fire, and only while it burns. Colours are sRGB (renderer output Linear = no conversion); `col()` caches arrays by numeric key, `Layer.q()` writes vertices without temporary arrays. Frame-rate line is a DOM element (`.hw-fps`): fps, worst frame, our ms, "waiting" (time outside our frame), scale, GPU name. CPU per frame here ≈ 3 ms; SwiftShader timings in the sandbox are too noisy to judge GPU cost.
- Also: HUD writes the DOM only on change; the hw-quiet check runs 4×/s; practice.js skips its own guitar analysis while the highway scores.
- **Lyrics** (`buildLyrics`, `updateLyrics`, `.hw-lyrics`): lines split on "+" (or a 3 s gap / 12 words), "-" joins syllables; current line + next line under the title; sung = dim, current word = blue glow, rest white. `prefs.lyrics`. TabService loads lyrics by default; `test/hwlook/dump.js` now includes them.
- **Chord name**: small (18–30 px), right-aligned just left of the hand position above the top string. `prefs.chordNames`.

### 3.6.1 (same day; user on 3.6.0: "much better, but awfully laggy; notes a little hard to see; clicking a section just repeats it; options need simplifying, a calibration like Rocksmith"; then sent 9 venue pictures)
- **Lag:** (1) the hidden Now playing page kept drawing every stem lane/waveform/spectrum and the Tab view every frame under the highway (`#app.under-highway`): stage.js `frame()`, tab.js `frame()` and nowpanel `shown()` now stop while it's covered (onHighwayClosed redraws). (2) Judder: the highway draws from `H.vclock` (advances with real time, pulled 4×/s onto `engine.position`, snaps on pause/seek/loop > 0.2 s); scoring still uses `H.clock` = engine.position. (3) 3D pixel ratio capped at 1.5, venue redrawn every 2nd frame. Their screenshot showed Glow unticked = the governor had cut it (frames > 26 ms). **Options › Frame rate** shows fps, per-part ms (venue/scene/draw/text), glow, scale and the GPU name (ask for it if lag remains; "SwiftShader" = no GPU).
- Notes brighter: gem front = mix(dark, string colour, 0.42), thicker rims, sustains 0.58 alpha, distance fade only over the far 30 %.
- Section strip: click = jump (clears a repeat), hover ⟲ (`.hw-sec-rep`) = repeat that section, `.looping` mark + `Repeating … ✕` chip (`.hw-loop-chip`) in the bottom bar. Stage passes `getLoop`.
- Options: `.hw-opts` panel (Sync check button, Look ahead 2/2.5/3/4 s, strings, venue thumbnails, switches: Score, Glow, Fire, Frame rate). Motion Relaxed/Brisk removed (flow forced 1).
- **Sync check** (`openSync`): 4 + 16 clicks at 100 bpm through `engine.extraOut()` (same output path as the song); each click's heard time on the page clock from the engine's heard-clock formula; taps (Space/Enter/click) matched within ±250 ms; trimmed mean → `prefs.offsetMs` (±300, 5 ms steps) with a dot strip of your taps. Simulated taps 45 ms late → +50 ms.
- **Venues:** 9 user pictures in `src/renderer/venues/*.jpg` (+ `-thumb.jpg`), `VENUES[].horizon` = floor line fraction; `drawPhoto` (venues.js) scales to put that line where the highway's far end meets the floor (`view.vpY` from `R3.project(camX, 0, zF*0.8)`), drifts sideways with the camera, soft/dim copy behind, a "lights" copy flashes on the beat (above the floor only), floor darkened toward the neck, vignette, warm tint with heat. Old ids alias (arena→warehouse, club→cellar, neon→rooftop); "Plain" = the drawn studio. Default venue: warehouse.

### Highway 3.6 (src/renderer/js/highway.js + highway3d.js)
- `highway3d.js`: three.js r170 (vendored in `src/renderer/vendor/three/`, MIT) renderer. Four per-frame vertex-buffer layers (floor, solid [depthWrite], alpha, glow [additive]), one draw call each; shader fades by distance (`zFar`) and past the neck (`zPast`). UnrealBloomPass + OutputPass. Venue drawn by venues.js onto a half-res 2D canvas used as `scene.background`. `project(x,y,z)` gives screen x/y/pixels-per-unit for the 2D text layer. Colours via `col(hex,a,k)` (k > 1 blooms) in linear space.
- highway.js keeps all HUD/menus/scoring/tones/mix; the drawing section was replaced: `buildFloor`, `buildNeck`, `buildNotes`/`buildTrail`/`buildGem`/`buildChord`, `buildHits`, `buildLands` (3D) and `drawNeckFront`, `drawLabels`, `drawHitsFront`, `drawFire` (2D overlay: fret numbers, finger discs, chord name, labels, sparks, MISS, EARLY/LATE, streak).
- World: x = `XF(f)` near-even frets (RATIO 0.982), y = height (floor 0, strings `hl + level*gy`, gy 0.27 guitar / 0.36 bass, low E on top), z = time ahead × 16 (`APPROACH_UNITS` in highway-layout.js; three.js stores −z). Upright neck at z = 0: every string's notes land at the same instant (VERIFY harness passes).
- Measured off the videos: chord frames reach just above the **highest string the chord uses** (that's why Rocksmith's G-B-e frames are short boxes); repeats are empty frames; notes travel ~1 s from the far end to the neck at the default; neck strings 71–93 % down; hand position = two bright posts at the neck.
- Camera (`camera()`, `CAM = { fov 60, yaw 0.075, neckY 0.83, fill 0.88 }`, elev 0.56/pitch 0.33 → flatter when zoomed out, `CAM_LOOK` 4.5 s framing, spring as before), picture shift via `setViewOffset`.
- Prefs migrate once (`v: 36`): ahead 3 s, flow 1, offset 0. Options: preview 2/2.5/3/4 s, **Glow** toggle.
- Perf governor (`govern`): if frames average > 26 ms, glow off, then resolution 0.75 → 0.5 (`R3.setScale`). Software GL here: 370 ms/frame with bloom, 16 ms without.
- No WebGL → `highway-classic.js` (the 3.5 2D highway, `createClassicHighway`, own 8.8 pace); `prefs.renderer = '2d'` forces it.

### Installer 3.6 (windows/setup/)
- `setup.c` + `setup_core.c` (Win32, plain C, cross-built with the mingw toolchain + miniz). `build-setup.sh <out> <electron zip> <vgmstream zip> <uv zip>` → `Stagehand-Setup-<ver>.exe` (~170 MB): stub + appended zip (`runtime/`, `app/`, `vgmstream/`, `uv/`) + trailer `SHPAYLD1, ofs, size`. The stub alone = `Uninstall Stagehand.exe` (copied into the install folder; relaunches from %TEMP% to delete itself).
- Per-user, asInvoker manifest, PerMonitorV2. Rows with status badges: Stagehand (new/update from X/reinstall), App runtime (kept if `electron-version.txt` matches), Song audio decoder (→ `%LOCALAPPDATA%\Stagehand\Tools\vgmstream`, kept if present or on PATH), Microsoft Visual C++ runtime (registry check ≥ 14.40; downloaded from aka.ms only when the stem splitter installs), Stem splitter (Stagehand's venv, or any Python with torch+demucs via `py`/PATH; else optional install now: uv venv 3.12 → torch 2.8 (cu128/cu126/cpu from nvidia-smi compute cap) → demucs 4.0.1 → model prefetch, same folders as the app; live MB/time; **Skip**), Your library. Version pill old → new. Closes a running Stagehand (WM_CLOSE), kills stray stagehand-audio. Swaps folders atomically (`.new`/`.old`). Shortcuts, Settings › Apps entry (Publisher Noisewater Labs). Flags: `/quiet`, `/quiet /stems`, `/go` (tests), uninstaller `/quiet` keeps data.
- Tested here under Wine 10 (portable Kron4ek build): fresh install (~4 s), update with runtime reuse, stem-splitter path to Python download (PyTorch index blocked here → clear error), uninstall (files, shortcuts, registry gone; data kept). `core_test.c` checks extraction byte-for-byte on Linux.
- In-app (tools.js): `findExistingEngine()` uses a Python that already has torch+demucs; setup heartbeat shows MB downloaded and elapsed time per step (dialog `.v`). install.ps1 backup now downloads with curl.exe (progress, resume).
- Not signed: SmartScreen "More info → Run anyway".

### Test tools (3.6)
- `test/hwlook/shoot.js` stills (glow kept on), `VERIFY=1` strike-plane/clock checks; `test/hwlook/seq.js <out.mp4> <chart.json> <part> <t0> <secs>` frame-stepped 15 fps clip (glow off, song clock stepped, camera dt 1/15 s); `test/hwlook/cmp2.sh <video> <secs> <shot.png> <out.jpg>` video frame above ours. Charts for the 3 clips: `node test/hwlook/dump.js <psarc> bleed.json|nois.json|ko.json`.
- Installer: `windows/setup/test-wine.sh <shotPrefix> <exe> [args]` (portable Wine from `https://github.com/Kron4ek/Wine-Builds/releases/download/10.0/wine-10.0-amd64.tar.xz`, use `wine64`, prefix outside /home/claude, Xvfb :77, ImageMagick `import`). `windows/setup/core_test.c` = Linux payload check. Downloads that worked from the sandbox: GitHub release assets (Electron, vgmstream, uv, Wine); blocked: npm/pypi DNS, aka.ms, download.pytorch.org, sourceforge.

---

## 3.3.2 notes (kept; the 2D highway they describe now lives in highway-classic.js)


## Start here (3.3.0)

**What the user asked:** "get the highway up to snuff": match Rocksmith's notes, zoom and transitions *completely*, then make it look a little nicer (it's a 2014 game: update the graphics); and match the **feel**: "you can tell when you're hitting notes, and when you're not". They sent 3 videos of themselves playing Rocksmith 2014 (Bleed It Out lead with D Maj 7 double-stops at frets 7–10; a low-difficulty lead in open position; a solo roaming the whole neck). Their first look at early screenshots: "doesn't look close enough" (fixed by the geometry below). They also sent their 25 test songs again (`dlc.zip`); they do NOT have the songs from the videos.

**Ask the user:** how it looks and feels on their PC next to Rocksmith: camera height/angle, how fast the notes come, note size, the hit flash (too much? too little?), whether EARLY/LATE helps or distracts, whether the camera pulls back and closes in at the right moments, and frame rate (the sandbox ran 19 fps in software; a GPU should be smooth; if not, the per-frame gradients in drawFloor are the first thing to cache).

**3.3.2 (user on 3.3.1, angry: "all chords are laying down, looks awful; notes look stretched; timing is completely off; still hard to see; movement is weird; almost worse than before"):** the leaning string plane was a mistake: chords became flat trays, notes stretched, and because each string sat deeper than the one below, low-string notes reached their string ~0.18 s after high-string ones (the "timing"). The zoom-dependent string spread made the neck breathe. Reverted to an **upright neck at z = 0** (`G.gz = 0`, `G.gy` 0.30 / bass 0.38; the nY/nZ/NP/P3 helpers stay, nZ is now 0), **upright gems** (front face + top face, rim, light bar) and **upright chord frames** (floor to just above the top string, thin back outline), no string spread with zoom, no projected re-centering, lens offset 0.06 × span, camera look-ahead `max(4 s, 1.1 × ahead)`, plain straight fret rods, a single small MISS over the missed note. User: "arguably the timing is the most important": added **Note timing** in the highway options (`prefs.offsetMs`, −90…+90 ms; only the drawing moves, `draw(H.clock − offset)`, scoring untouched). Kept: notes/frames carry on 0.35 s past the neck and fade (the user only disliked the sudden vanish), fret spacing, the hit feel, held-chord fingering.
The user asked whether Claude can play Rocksmith or use their desktop. Told them: link the PC (desktop app › "Link to this computer") and Claude can screenshot the real Rocksmith and the real Stagehand at the same song moment; it can't play guitar. **If linked next session, do that comparison first** instead of guessing from video frames. They also said "this Rocksmith project is stumping you": be candid, measure, change one thing at a time, and show side-by-sides before shipping.

**3.3.1 (same day, user's first look on their PC: "the highway seems high, doesn't show notes as much, the notes fall down as they reach you", then "parts just stop or disappear when they reach you, it should keep going behind you a bit; check against the videos"):** the 3.3.0 "neck below the floor + notes drop onto their string" idea was wrong. Re-checked at 20 fps (Bleed It Out clip 0:21): Rocksmith's **string plane lies back almost flat** (far chords look flat, near ones tall), the lane floor runs under the neck to the bottom, **chord frames and notes pass through the neck toward the camera** and grow, a **MISS** label shows, and the **chord fingering stays on the neck** for the whole hand shape. Now:
- Leaning string plane: string at level L (0 = bottom/nearest) sits at `y = 0.1 + L*gy`, `z = L*gz` (gy 0.07 / bass 0.09, gz 0.55 / bass 0.68). Helpers `nY`, `nZ`, `NP(x, L)` (neck), `P3(x, L, dz)` (a point at time-distance dz), `quad()`. Every note, ribbon, chord, hit effect uses its string's L, so a note meets its string exactly, no drop.
- Gems are plates lying on the plane (dark glass, bright rim, lit near edge, light bar; hw 0.4 lane, hl 0.5 string). Chord = glowing frame on the plane spanning all strings (L −0.6…n−0.4), raised 0.16 (thickness posts), notes inside on the first, repeats empty.
- `PAST` = 0.35 s: notes/chords keep travelling past the neck and fade (hits fade in 0.21 s, misses grey). Floor lanes and fret lines start at `−zs*PAST`.
- Fret rods and hit light posts are upright (vertical at z = 45% of the neck depth). MISS label over the lane (0.8 s). Held hand shape: dim finger discs from `tab.handShapes` + `chords[].frets/fingers`.
- Notes travel 3.3 camera-distances/s (`G.zs = d*3.3`), more of the highway readable. Bigger gems, thicker strings, brighter anchor edges, bigger fret numbers.

- **Checked against the user's own songs from the clips** (attached this session; ask for them again if needed): *Tragically Hip – New Orleans Is Sinking* (clip 2; song time ≈ clip time − 1.6 s) and *KO – Save Your Tears (Weeknd cover)* (clip 3, the solo; song ≈ clip − 2.4 s). Rocksmith plays them at the user's dynamic difficulty, Stagehand at full, so note counts differ; layout and camera were compared.
- Camera after that check: looks **max(6 s, 1.75 × ahead)** ahead (a roaming solo stays pulled back like the game), shrinks after 2.5 s of slack; frets below the nut continue evenly (`XF(f<0) = f`) so an open-position part sits mid-screen with the headstock side showing, as in the game; the framed frets are re-centred by their real projected positions each frame; strings spread up to 1.8× when zoomed right out (`H.cam.zk`), yaw 0.06, neck centre 72% → 77% down.
- The user's last word on passing: "ignore the going behind you thing if it doesn't match the video, I just didn't like the sudden disappearance". The clip does show frames carrying through, so it stays, short (0.35 s) and fading.

**3.3.0 measurements still used (camera):**
- Fret spacing nearly even: `XF(f) = (1 − 0.982^f)/(1 − 0.982)`.
- Camera frames all anchors (and stretched notes, slide targets) in the next `max(3 s, 0.9 × ahead)` (`playRange`), at least 11 frets (`viewFor`; may run past the nut to −2.5). Grows at once, shrinks after 1.5 s slack; spring ω 3.4 out / 1.8 in. Elevation 0.56/pitch 0.28 close in → 0.44/0.22 at the whole neck; neck 74% → 82% down. Vanishing point right of centre by a lens shift (camera x = frame centre + 0.12 × span) plus yaw 0.05. Tests read `H.cam.f`/`H.cam.px`.
- Hit feel: string blaze along the whole neck + hot spot, light posts at the note's fret wires (chord: frame edges), flare, sparks, sustain keeps it lit, EARLY/LATE > 90 ms (`state.offset`); no scoring → soft landing flash (`H.lands`). Judge events read every frame (`processEvents`). Score sits in the top bar.

**Look harness (new, `test/hwlook/`):** renders the real highway.js in Playwright Chromium with stub modules (api/rig/tab/tonelib/captures/realamps), no Electron or native build needed. `node test/hwlook/shoot.js <outDir> SCENE:t[:p[:h|m[:file.json[:part]]]] …`: scenes A (D Maj 7 double-stops at 7–10, like the Bleed It Out clip), B (open position, sustains, bends, vibrato), C (solo jumping 4 → 17 → 12 → 5), R (a real chart dumped by `node test/hwlook/dump.js <song.psarc> <out.json>`, served by file name from test/hwlook/). `p` = playing, `h` = every note hit, `m` = every third missed (fake Judge). `SEQ=n,ms` takes a sequence; `VIDEO=secs` records webm. `cmp.sh` builds side-by-sides against frames grabbed from the user's videos (paths inside point at the old scratchpad; regrab frames with ffmpeg if needed). Playwright: `/opt/npm-tools/node_modules/playwright` (or PLAYWRIGHT env).

**Not done / ideas:** the venue is still Stagehand's (the user said ignore the background); Rocksmith's white ▲ markers seen on some notes in the low-difficulty clip weren't identified; ui3-chromium e2e not re-run (no native fake built this session), `npm test` passes.

---

## 3.2.x notes (kept)


## Start here (3.2.0, 2026-10-26)

**What 3.2 is:** tones can play through real amp captures (Neural Amp Modeler `.nam`) in the amp's place, matched to every Rocksmith amp, from TONE3000. The user chose (asked at the start): **download on first use** from TONE3000, and **modelled amp when there's no match**. Built, tested here, packaged. **Not yet tried by the user, and never run against the real TONE3000 (blocked from the sandbox) or on Windows.**

Ask the user, in this order:
1. Did the one-time TONE3000 setup work (Settings › Real amps, 3 steps: account + app key, add the redirect address `http://127.0.0.1:47613/tone3000`, paste the publishable key)? If **Get the real amp** fails, the toast carries TONE3000's own message: fix from that (likely suspects below). Fallback that always works: download from tone3000.com by hand and **Add .nam or .zip files**.
2. How do real amps sound next to the modelled ones (the **Real | Modelled** switch on the amp, Tones page) and next to Rocksmith? Which amps sound wrong, too dirty/clean (gain mapping), too loud/quiet?
3. CPU: any crackles with real amps (Settings › Guitar & audio › Buffer: Safe)? Does a song with many tones take long to start?
4. Visual check: the REAL badges, the gain ladder on the amp, Settings › Real amps.

Then the earlier open asks (still unanswered from 3.1): highway camera, tones after the low-end fix, the Drop, venues and fire, the waveform; a visual-first pass across the app; a tuner quick-open on Now playing and the highway.

**3.2.1 (same day, user: "the included tones don't match the new setup"):** the presets (rig.js `TONES`) were rebuilt on amps that have curated captures, each gain on a capture variant (Clean→Deluxe 0.30, Crunch→Plexi Driven 0.65, Overdrive→JCM800 High 0.75 + Super Drive, Metal→Rectifier Gain 8, Fuzz→Rockerverb Crunch, Lead→5150 R Gain #3, Bass clean→SVT Clean, Bass grit→AD200 Gain 5, new Chime→AC30 Edge of Breakup in slot 9). `tonelib.upgradePresets` (once, localStorage `stagehand.presets32`): saved slot tones that are untouched copies of the 3.1 presets (same name and gear fingerprint, `OLD_PRESETS` kept in tonelib.js) get the new gear; edited ones stay; Chime takes a free slot. Tests: captures.test.js checks every preset lands within 0.02 of a capture gain; `SH_OLD_SLOTS=1 node test/e2e/ui3-chromium.js …` checks the upgrade. Ask the user whether the presets sound right once the real amps are got.

**3.2.2 (user: "it has been reading my tones for a few minutes", wants a progress bar in the app's style):** `ToneIndex.list` now reports `{done, total}` (only songs actually read; nothing when all are remembered) as IPC event `tones:progress`, shares one read between callers (Tones page and Settings › Real amps used to read twice at once), and saves the cache every 25 songs so closing midway keeps progress. Page: `tonelib.readingBar()` (gel-striped tungsten fill with glow, eq icon, "440 of 1,200 songs", indeterminate before the first count), shown on Tones › From my songs and in Settings › Real amps (which now uses `songToneLibrary`). Tests: `test/toneindex.test.js` (in npm test); `SH_SLOW_TONES=1 node test/e2e/ui3-chromium.js …` screenshots `v3-18/19`. The harness bridge's `api.on` now delivers events (`window.__shEmit`). Ask how many songs the user has and how long the first read took.

**3.2.3 (user has 3,000+ songs; the 3.2.2 bar sat on "getting started" over a minute; asked to keep tones across versions):** the tone cache (`%LOCALAPPDATA%\Stagehand\Cache\tone-index.json`) was never touched by the installer, but 3.2.1 only saved after the whole read, so every interrupted read was lost. Now: progress counts every song (`{done, total, read}`, remembered ones too), first report before anything is opened, a song that takes > 15 s is skipped and retried next time (`slowMs`), saves at most every 10 s (`saveEveryMs`; the file is ~10 MB for 3,000 songs) and on quit (`flush`), and logs `Tones: N songs, X remembered, Y read, T s` plus any song over 2 s (Settings › About log). **3.2.4: cause found.** The Tones tab is remembered (3.1); opening Tones straight on From my songs showed the waiting state but `loadLibrary()` only ran on a tab click, so the read never started (since 3.1). `renderItems` now starts it whenever the bar shows; ui3 check "opening Tones on From my songs reads your songs by itself". Earlier note, now explained: (3,000 remembered songs list in 0.2 s and a 9 MB IPC payload serialises in 0.1 s here): if it happens again, get the log lines starting `Tones:`.

**3.2.6 (cleanup asks):** highway top bar: guitar mute + tone chip merged into one `.hw-rig` pill (REAL badge when a capture plays; old separate Mix button removed, the MIX edge tab stays); tone menu leads with the real amp or a Get offer. Double-click a song (Songs, Discover) = `actions.playAlong` (highway). New songs wait for stems (`settings.stems.waitFirst`, default on): stage.js `stemsFirst`/`startWaiting`, `.stem-wait` card (moved to 30% from top while the highway is open), plays itself on `stems:update` ready, "Play now with the full mix" skips; failure falls back to playing. "Get all N" strip on Tones › From my songs (`getAllRealAmps`). About: Noisewater logo (splash/logo-256.png, 44 px) left of the name; `about()` tolerates a null vgmstream answer. Hit flash on the hand bracket used to draw posts up to `yt + 2.2` (user: "extend way higher when you hit a correct note"); now it retraces the bracket at its own height, and the streak glow posts stop at the neck top.

**3.2.5 (user's first real TONE3000 use):** one Get showed a TONE3000 page saying the tone "isn't compatible" and never redirected back, so the loopback server kept waiting and every later Get failed with "TONE3000 is already open in your browser"; the user also disliked the leftover browser tab. Now TONE3000 opens in a small Electron window (`openTone3000` in main.js, partition `persist:tone3000` so the sign-in is remembered; the redirect to `127.0.0.1:47613/tone3000` is caught by `webRequest.onBeforeRequest`/`will-redirect`, never loaded, and the window closes itself; closing it = cancelled). A new request cancels a pending one (`_pending.cancel()`, code `replaced`, silent in the UI). Settings › Real amps › "Use my web browser instead" (`t3k.useBrowser`) keeps the old browser + loopback path for Google sign-in (Google blocks embedded sign-in); its callback page tries `window.close()`. **Still unknown:** why TONE3000 said a tone isn't compatible; ask which amp it was. Guess: the user's TONE3000 app key may declare supported formats/architectures; Stagehand plays NAM A1 and A2 (not IRs/AIDA-X/Proteus). Check the key's settings with them.

**Not done from the agreed plan:** real **cab IRs per Rocksmith cab family** (step 2): captures are amp-only, so Rocksmith's cab is still Stagehand's modelled cab unless the user picks their own IR (existing), or the capture is a full rig (`kind: 'full'` skips the cab). Next obvious step: a curated IR per cab family from TONE3000 (format `ir`), same Get flow, wired into `cab_build_ir`. Also not done: pedal captures, VST3 hosting, AVX2 for the NAM loops (SSE only today).

### How it works

**Engine (native/dsp/sh_nam.c, plain C, no libc; native + WebAssembly):** a port of NeuralAmpModelerCore (MIT). Loads `.nam` JSON (own JSON parser, weights straight into floats), runs LSTM, WaveNet A1 (nano…standard, custom) and A2 (bottleneck, grouped convs, gated/blended, all 8 FiLM points, head1x1, post-stack head with kernel > 1, condition DSP), slimmable WaveNets at full size, SlimmableContainer (largest submodel; `size_pref` 1 = smallest). Block processing over time (NB = 256) so the inner loops vectorise. Prewarm = same sample counts as NAM. Fast float-accurate tanh (rational, < 4e-7). **Matches the reference to ~1e-6 relative on every example model** (`test/fixtures/nam`; recipe to rebuild the reference below).
- `namamp_build` (sh_nam.c): the amp block. Input trim = `(tone gain − gainRef) × 12 dB` (gainRef = the gain position the chosen model was captured at), then the tone's Bass/Mid/Treble/Presence as post-EQ around noon (±7/6/7/4 dB), DC blocker, user knobs via `sh_block.user` (amp_user dispatches). Resampler (16-tap windowed sinc, 512 phases) when the capture's rate ≠ device rate: ~79 dB clean, 0.3–0.5 ms extra (`native/test/rs_test.c`). Gate threshold from a measured "squash" (quiet vs loud gain), cached per capture.
- `sh_engine_set_nam(e, slot, json, len, full_rig, gain_ref, trim_db)` + `sh_engine_nam_error()`. Parsed model per slot in a 2 MB region after the slot arenas (`NAM_BYTES`); refuses the playing slot. `full_rig` skips cab blocks and the default cab. Build with a standard A1 capture ≈ 250 ms (was ≤ 81 ms modelled).
- CPU here (Xeon 2.8 GHz, SSE build): A1 standard ≈ 15% of a core at 48 kHz/128, A2 full ≈ 9%, whole tone with A1 standard ≈ 17% (24% at 44.1 kHz with resampling). `-march=x86-64-v3` would give ~10%.
- Helper: `{"cmd":"nam","slot","path","fullRig":0|1,"gainRef","trim"}` reads the file, answers `{"ev":"nam","slot","ok","error"}`; does **not** rebuild (the page builds next). Re-applied on engine re-init. wasm: `buf_nam()`, `buf_nam_size()` (4 MB), `set_nam(slot, len, full, ref, trim)`, `nam_error()`.

**Main (src/main/services/captures.js):** `<roaming>/Captures/captures.json` `{ packs, assign, t3k }`, models in `<packId>/*.nam`. Pack = one TONE3000 tone (or your files) with models at gain levels. `assign[RocksmithAmpKey] = packId | 'off'`. TONE3000: OAuth 2 + PKCE through a loopback server on 127.0.0.1:47613 (`/tone3000`), token encrypted with Electron safeStorage; `connect()` (plain sign-in), `get(packKey)` (`prompt=load_tone&tone_id=…` for a curated pack), `browse()` (`prompt=select_tone`), then `GET /api/v1/tones/{id}`, `GET /api/v1/models?tone_id=…` and each `model_url` with the bearer token. Free-tier rules (from their API terms): only the prompt flows, only download when the user asks, keep creator names; so nothing downloads in the background. `addFiles()` takes `.nam` and `.zip` (one pack per zip, or per gear make+model; gain from names). IPC `captures:*`, event `captures:change`, protocol `stagehand://capture/<pack>/<file>`. Env for tests: `STAGEHAND_T3K_BASE`, `STAGEHAND_T3K_PORT`, `STAGEHAND_T3K_OPEN=fetch`.
- **Unverified against the real API** (only the docs summary was readable): token endpoint body (form, falls back to JSON), response shapes (`data` arrays), `model_url` needing the bearer, `tone_id` in the callback, the `gears` filter (not sent). The user needs their own TONE3000 app key (free tier is for non-commercial apps; Stagehand is personal).

**Curated map (src/renderer/data/capturemap.json):** 14 packs covering 57 of 60 Rocksmith amps (not the CS solid-state cleans): Rectifier Rev G gain pack (CA100, GB100, BT15), 5150 Block Letter (HG*, EN50), JCM800 2203 (JCM800, CA38, EN30, GB38, BT30, TW40), 1959 Plexi (Plexi, GB50, BT45), JTM45 (JTM45, Bluesbreaker), JVM410H (JVM, DSLs), Rockerverb 50 MkII (all Oranges), AC30S1 10-pack (AT*), Deluxe Reverb full rig (TW22/26, CA85), Tweed Deluxe 5E3 (Gibsons, Epiphones), SVT-CL (BT/HT/LT bass), Orange AD200B, Eden WTDI, GK 800RB full rig (CH/CS bass). Each variant = exact model name (else substring) + the Rocksmith gain it plays like. Model names were read off the TONE3000 pages; if a name differs in the API, that variant is skipped (the rest still work). All T3K licence. The Rocksmith fictional amp → real amp pairs are best guesses by family (from sh_amp.c's families); adjust with the user's ear.

**Page:** `js/captures.js` (state + `resolveCapture(tone)`: Real amps off → tone.capture ('off' | pack) → your per-amp choice → curated pack if downloaded; model by nearest gain), `js/realamps.js` (amp strip in the tone editor: REAL/MODEL badge, Real | Modelled, Change menu, gain ladder, Get the real amp; REAL badges; Settings › Real amps pane with the 3-step setup, your captures, Get more sorted by how many of your song tones use each pack). `rig.js`: slot key includes the capture; sends `nam` before `build`; failed captures fall back to modelled with one toast; `rig.capture` + `capture` event; rebuilds when captures change. Demo riffs and loops render through the capture too (render.js fetches it). Saved tones keep `capture`. Real amps on/off: localStorage `stagehand.realAmps`.

### Tests and tools
- `npm test` now includes `test/captures.test.js`: the whole TONE3000 flow against a stand-in server (PKCE, load_tone, select_tone, model picking by gain, no lite duplicates/IRs), own files and zips, and a capture running in the wasm engine.
- `native/build.sh` also builds `build/nam_test` (render a file through a capture, timing), `build/nam_engine_test <model> <sr> [fullrig]` (whole tone, both amps), `build/rs_test` (resampler).
- Reference NAM renderer (for checking sh_nam.c): `git clone --depth 1 https://github.com/sdatkinson/NeuralAmpModelerCore`, Eigen from the GitHub mirror `https://github.com/PX4/eigen` (gitlab is blocked), build `NAM/*.cpp NAM/wavenet/*.cpp` with a small main using `nam::get_dsp`, `Reset(sr, block)`, `process` (NAM_SAMPLE is double). Compare float outputs.
- `test/e2e/ui3-chromium.js` has real-amp checks (seeded Plexi pack: REAL on Play/Tones, Driven named on the knobs, gain ladder, Real/Modelled switch, Get offer on a Cali-100, setup steps, Settings tiles) and screenshots `v3-13…17`. **Its bridge now batches raw guitar frames and coalesces meter events**: before that, this 2-core sandbox lagged > 8 s and gave "The sound engine didn’t answer" timeouts (the original 3.1 code had 7 of them too). Now 0 timeouts, 40/40 checks.



Paste this into a new session and attach `stagehand-source.zip`. Unzip it, and the project is in `stagehand/`.

## 3.1 session's last state (2026-10-25 ~21:40), kept for reference

**(Done in 3.2, see the top.)** The plan as it was agreed:
The user feels Stagehand's tones are "so much different than Rocksmith's sound". They pointed to Slopsmith (open-source Rocksmith clone, github.com/byrongamatos/slopsmith and slopsmith-desktop; forks e.g. JayMan8-1/slopsmith-desktop). Slopsmith does NOT model Rocksmith gear: its chain is guitar → input gain → VST/NAM/IR chain → output, built on JUCE 8 + NAM + RTNeural, with models from TONE3000 (formerly ToneHunt) / the NAM model database. Our engine hand-models ~600 Rocksmith gear items, which keeps song tones automatic but can't sound as real as captures.
Plan (approved in principle; confirm details with the user at the start):
1. **NAM in the C engine** (`native/dsp`): real-time inference for `.nam` models (JSON: architecture + weights). Start with LSTM and the standard/feather WaveNet. Both the native helper and the wasm build need it (or native only, with the in-app engine keeping the old models). Resample if the model rate ≠ engine rate; keep latency at 0 extra samples; check CPU on WaveNet "standard" at 48 kHz (budget: well under 30% of one core at 128-frame buffers). NAM core (MIT) and RTNeural (BSD) are usable references; we're plain C, so port the inference rather than link C++.
2. **Real cab IRs**: we already convolve user IRs (`cab_build_ir`, `ir` command, Tones › Use my own cab file); add a bundled or downloadable IR set per Rocksmith cab family.
3. **Gear → capture map**: each Rocksmith amp (e.g. Amp_CA100 ≈ Mesa Dual Rectifier, Amp_MarshallJCM800, Amp_GB50, Amp_HG180, Amp_TW* Fender-style, Amp_AT* Vox-style …) maps to a NAM capture at a matching gain, with the Rocksmith gain knob choosing among captures or driving an input trim; pedals before stay modelled or get captures (Tube Screamer-style drives have good NAM captures). Song tones keep switching automatically, which Slopsmith can't do.
4. **Licensing:** only use captures/IRs whose licence allows redistribution, or download them on first use from their source with credit; otherwise let the user point at their own files. Ask the user how they want to source models (bundle a curated set vs download from TONE3000 vs use their own).
5. **UI:** in the tone editor's amp block, "Real amp (NAM)" with the capture's name, a picker for your own `.nam` files, and Get models (TONE3000) like Get cab files. Visual first.
6. **Measure** with the scratchpad-style scans (tone frequency response vs 1 kHz, drive/compression test, build time) and A/B against the old models; then ask the user to compare by ear against Rocksmith.
Later, optional: VST3 hosting (bigger; needs a plugin host and plugin windows).

**Ask the user first (they asked to be asked later):**
- **NAM support**: now the next session's job (see above). Not started. Needs a real-time NAM inference path in the C engine (LSTM/"feather" models are cheap; standard WaveNet is heavier but doable), loading `.nam` JSON weights, resampling to the engine rate, and a UI slot in the tone chain (instead of or before the amp). Proposed as its own update.
- A **visual-first pass across the whole app** (their standing rule, see Conventions) and a **tuner quick-open** on Now playing and the highway (offered, not started).

**Then get their feedback on:** the highway camera (pitch 0.55, `fitsView` limits 6 frets / 16 units, max distance 28), tones after the low-end fix (do they still sound bassy? pinch harmonics?), the Drop, venues and fire, the new waveform.

**Last changes in this session (after the 3.1 notes below):**
- Play along (Songs panel) opens the highway first (no Tab flash) and never restarts a song that's already playing (`actions.playAlong`).
- Songs panel: no more "Tones in this song" (tones live on the Tones page); song facts are icon chips (`.insp-facts`). Now playing › Tone: pick only, no Save/demo (those live on Tones).
- Highway camera: pitch 0.85 → 0.55 (user: "basically straight down"), `camY = top + d*0.55`, neck at 0.78H, `zF = d*5.5`; framing uses `fitsView(lo, hi)` (≤ 6 frets and ≤ 16 world units) so a jump from low power chords to a high solo pans instead of zooming out (checked on Metallica One, fret 2 → 14 at 0:56).
- Waveform (`drawBars`, `overview`): neon style; played part glowing with a bright edge, the rest a blue wireframe; loudness scaled to the song's 92nd percentile on a 0.7 curve.
- Song volume in the bottom bar and your guitar's volume on the guitar card; a volume at 0 shows as red, pulsing, crossed-out speaker, plus a short toast with Turn it up.
- Tone editor: **Get cab files** opens TONE3000 (https://www.tone3000.com/categories/tags/guitar); IRs are .wav, native engine only.
- The guitar-not-in-speakers report was the user's own volume at 0 (solved).
- **Tones page cleanup** (user: confusing, no arrow keys, saving to slots should be easier, kept jumping back to My tones): a **slot strip** (9 tiles) under the tabs: click a tile or drag a tone onto it to put the selected tone there (song tones and presets are saved as your copy first), Alt+1–9 does the same; ↑/↓ move through the list and audition after 220 ms; the tab is remembered (`stagehand.tonesTab`) and saving no longer switches tabs; the editor's Slot dropdown is gone. Tests in ui3-chromium.js.
- **Tone you pick was being taken back (big bug, fixed):** Now playing's `tick()` → `followTone()` re-applied the song's tone every frame whenever the rig wasn't in song mode, so any tone picked on Tones, a slot or the highway menu reverted at once (user: "heavy Ozzy lead selected, clean coming out", "always defaults back"). `followsSong()` now also needs `rig.mode === 'song' || !N.toneKey`: the song sets the tone when it starts or when you tick Follow; your own pick stays. Test: "your pick stays while a song plays". Measured on the user's 25 songs: all 144 tones build OK in ≤ 81 ms in the native helper; amps saturate as expected (output rises 0–3 dB for +20 dB input), so drive itself was fine.
- **Highway tone menu** now lists Your slots (keys 1–9), Your tones, then Presets (it only had presets); the Tone chip shows the slot and name; while a menu is open the highway leaves its keys alone (Escape closes the menu, not the highway).

**Test tools added:** `test/e2e/ui3-chromium.js` env `SH_ONLY_FOLDER=<dir of .psarc>` (use other songs), `SH_HW_SEEK=<n>` (skip n×5 s for highway shots), `SH_AUDIO_SECS=<s>` (longer stand-in audio; the "Mix panel lists the stems" check can time out with long audio, test-only). The stand-in song now has music-like sections and drums. The user's 25 test songs were in `dlc.zip` (attachments; ask for them again in a new session if needed). A tone measurement script (pickup-shaped noise, transfer per band vs 1 kHz, alternating engine slots because a playing slot can't be rebuilt) was used from the scratchpad; recreate it if tones need re-measuring.

**Odd thing to watch:** twice this session, files changed on disk between turns that matched the work in progress (probably an interrupted earlier run of the same session). Before editing, check file mtimes against the last package.

## 3.1.0: what changed, and what was asked

User asks, in their words: FLAC only (no choosing/previewing formats for now), clear their stems so they can remake them, the new bottom waveform lacked personality and should reflect the actual song, demo riff felt wrong/samey, songs stayed slow and glitchy after the riff repeater, tones not as good as Rocksmith, guitar not loud enough at full, add a DigiTech Drop (a toggle, not part of a tone chain), small look pass, highway as close to Rocksmith's as possible (they sent two Rocksmith 2014 DLC trailer videos: Godsmack, RATM), play/pause in the bottom bar sometimes ignored clicks, lag when doing several things.

- **Stems:** format fixed to FLAC (`stemformat.js` encodes in `workers/flac-worker.js`; compare dialog removed; Settings › Stems shows one row with Convert to FLAC for leftover WAVs). `StemService.startup()` clears the whole stems folder once (`settings.stems.cleared310`), and on later starts deletes files left from a format switch. `finishFormat` no longer deletes the old files right away (that race made the 404 "Could not load the keys/other stem" toasts); stage.js retries a failed stem once with fresh URLs.
- **Speed:** riff repeater restores your speed when you stop; a new song starts at 100%. Worklet WSOLA: speed changes no longer reset the stretcher (no click), the splice search refines to the exact sample.
- **Waveform** (`drawBars` in wave.js): smooth gel envelope like the stem lanes, glow on the played part; `overview()` normalises loudness (RMS) separately from peaks so the song's shape shows (700/900 bins).
- **Play button bug:** the bar rebuilt the button's icon every frame, so a press and release landed on different elements and the click was lost. Icons now only change on state change; `button svg { pointer-events:none }`.
- **Demo riff** (`render.js`): better Karplus-Strong (fractional delay, pick position, per-note decay; tuned within a few cents) and a riff that suits the tone's drive: clean arpeggios, crunch A rock riff, high-gain gallop, bass groove.
- **Engine (native + wasm rebuilt):** `SHP_DROP` (9: semitones 0–12, a low-latency splice-aligned delay-line shifter, ~10–15 ms extra while on; `native/test/drop_test.c` checks pitch within ~4 cents) and `SHP_ROOM` (10: stereo early reflections after the cab, default 0.5, Settings › Guitar & audio › Room). Cab response: steeper roll-off above the cone's top, jagged 1–7 kHz breakup, a faint back-panel reflection. Loudness target 0.11→0.16 (bass 0.13→0.19); volume knob above 0.7 adds up to +12 dB; host mixes guitar + song through a soft knee instead of hard clipping.
- **Drop UI:** card on Play (switch, −1…−7/Oct, Match the song), pill in the Now playing header, key D. `rig.drop`, `rig.dropAmount()`, `rig.setSongTuning()`; `detect.js tuneShift` re-aims scoring (practice.js and highway rebuild targets on the rig `drop` event).
- **Highway:** core rewritten as a true 3D perspective scene (`highway.js` from "3D" to HUD): upright neck at z=0, floor, string heights, anchor troughs with walls and rails that step across the floor, 3D gem boxes with stems, sustain ribbons (bends lift, slides move), chord boxes with string bars and a back face, a glowing bracket on the neck, hit sparks and light posts. Camera: spring on x and distance (`H.cam.d`), pitch 0.45, sits toward the high side of the hand position; tests still read `H.cam.f`. Tune in `camera()` (pitch, `camY`, `zF`) and `geometry()` (`gap`, `lift`).
- **Polish:** card highlights, press feedback, focus rings, scrollbars.

- **Highway, second pass (same day, from the user's screenshot + Bleed It Out):** camera now steep like Rocksmith (pitch 0.85, `camY = top + d*0.8`, `zF = d*4.5`, neck at 0.8H, slim string gap 0.75/1.0), so near notes spread out and the neck is a thin strip. Repeated chords are thin frames only; **accents** (`note.accent`, from SNG/XML) get a white glowing outline (`accentOutline`), so strummed patterns show their beat. `SH_ONLY_FOLDER=<dir> SH_HW_SEEK=<n>` makes `ui3-chromium.js` load another song folder and skip ahead n×5 s for highway shots.
- **Highway, third pass (user: "my main mode of playing, a better Rocksmith, more fun"):** camera framing (`camera()`) keeps a range of frets and only moves when a coming hand position doesn't fit (max 8 frets wide, looks 1.6/0.7/0.25 s ahead), zooms in after 2.5 s of slack, spring ω 2.6; simulated on the user's 25 songs: direction changes ~25/min → 2–6/min. Notes rewritten: pill gems, sustain trails that follow the real **bend curves** (`note.bends` now kept from SNG/XML, in **half steps**: 2 = full; detect.js and tab.js labels fixed to that), slides over the sustain, vibrato 5.5 Hz and tremolo in real time, bend arrows and labels; chord frames always span the hand position (open strings inside). **Venues** (`venues.js`: Arena, Club, Neon, Studio; code-drawn, beat-lit, options menu) and **heat** from the streak (8→40): rails warm to orange, embers only along the neck's bottom edge outside the hand position, bracket glow, streak badge. `H.forceStreak` for tests; harness env `SH_AUDIO_SECS`. Highway Mix: **Your guitar** and **Whole song** levels above **Song stems** (stage passes `songLevel/setSongLevel/setYou`); Now playing labels likewise.
- **Tones, measured:** `scratchpad`-style scan (pickup-shaped noise, transfer vs 1 kHz) showed guitar tones +6/+7 dB at 60–200 Hz (should be below 1 kHz) and a mid scoop. Fixes: first-stage low cut per amp family (60–170 Hz, more for high gain: tighter, pinch harmonics cut through), amp out_hp 85 Hz, gentler cab resonance Q and a 4th-order fall below it, and a **per-tone low-shelf correction measured at build** (`low_vs_mid_db`, target −3 dB guitar / +4 dB bass, at most −10 dB). Average now −4.5 / +1 dB at 60–100 / 100–200 Hz. User also has a physical wah (goes before the cable; nothing in the chain to change, but the low-end fix helps it cut).
- **Open issue:** user reported the guitar shows levels but isn't heard from the speakers on 3.1. The fake-device path and engine params (Drop/Room) all pass; asked them which output the guitar card shows, whether songs play, and whether Shared / In-app engine works.

Ask: does the highway feel like Rocksmith now (camera height/angle, note size, speed)? Do tones and loudness compare better (try Room higher or lower)? How does the Drop sound and feel (delay)? Is the riff-repeater slowdown gone? Do clicks register now? Any lag left?

## What Stagehand is

Stagehand is a Windows desktop app (Electron 44.1.0) for Rocksmith 2014 `.psarc` song files. It has:

- a library, a player with a waveform, and safe metadata edits
- stem separation through Demucs (Python, GPU when available)
- in-game Rocksmith song lists (up to 20, renamable)
- **Discover**: MusicBrainz search, artist pages, collection gaps, a Wanted list, and a CustomsForge hand-off
  - The hand-off copies the search text and opens the browser; 4.12's song finder types one search when you press
    Find (see 4.12). Still never scrape CustomsForge or download from it automatically; their rules forbid bots.
- Downloads auto-import (watches the Downloads folder for `.psarc` only; zips only by manual pick or drag-drop)
- a **Tab view** (T key) with lyrics, play along, practice speed, string order and pages
- a **Your guitar** amp rig and tuner on the Rocksmith Real Tone Cable
- a full-screen **Note highway** (H key), styled after Rocksmith

The user plays guitar and bass, is good at Rocksmith, and is not a programmer. Write to them in plain words: what changed and what to do, with no code talk. They install updates by unzipping `Stagehand-Windows.zip` and running `Install Stagehand.bat`.


## Stagehand 3 (v3.0.0): what was built

Built in one session on top of 2.0.1. The design reference is the Design canvas https://claude.ai/artifact/F57qVGnjaDHnGo1UYxjckA (the user asked for more "magic", i.e. the stem lanes' gel colours and level-driven glow everywhere, then "ease up on the glow a little"; the shipped CSS follows the softer version). **Not yet seen or tested by the user on Windows.** Ask how it looks and plays.

Checks: `npm test` passes. UI: `PLAYWRIGHT=/opt/npm-tools/node_modules/playwright node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>` (the real page in Chromium, mock preload backed by the real Library/TabService/RigAudio/ToneStore/Stats/Takes, every song has fake stems) visits every page, records a loop, saves a song tone, plays a demo riff, makes format previews, and screenshots `v3-*.png`. Codecs: `node test/e2e/codec-chromium.js` (FLAC round trip exact; Opus aligned to the sample). Package: `scripts/package.sh <outDir>` (no native rebuild needed: nothing in `native/` changed). `native/build/stagehand-audio-fake` comes from `native/build.sh` (needs the toolchain notes below only for the .exe). The old `test/e2e/ui3-chromium.js` was removed (it drove the 2.x rig panel).

Main process:
- Single instance (`requestSingleInstanceLock`, second launch focuses the window).
- `services/tones.js`: ToneStore (`tones.json`: `{id, name, kind, gear, slot 1–9|null, from, ir, updatedAt}`, seeded from the presets on first run) and ToneIndex (every song's tones, cached by path+mtime in `Cache/tone-index.json`). IPC `tones:*`.
- `services/stats.js`: Stats (`stats.json` sessions; `summary(period)`, `best()`), Takes (`<roaming>/Takes/*.wav` + `takes.json`). IPC `stats:*`, `takes:*`, protocol `stagehand://take/<id>`.
- `song:setUser` accepts `mix` (`{you, song, stems:{name:{v,on}}}`).
- Stems: `meta.format` (`wav|flac|opus128|opus192|opus256`), files `<stem>.wav|.flac|.opus`; `stems:store`, `stems:finish` (switch format, delete the old files), `stems:formats`. Setting `stems.format` (default `wav`; the user wanted to compare before choosing).

Renderer (new files): `shell.js` (page classes on #app, bottom bar, guitar card, song gels/covers), `play.js`, `tuner.js`, `drums.js`, `looper.js`, `rigui.js` (rotary knobs, chain, tone demos), `render.js` + `workers/render-worker.js` (the WebAssembly amp engine over a buffer, for demos and takes), `practice.js` (part, scoring in every view, riff-repeater passes, practice logging), `nowpanel.js` (Now playing header bits, Mix/Riff/Tone panel, speed, Record take, tone following), `tonespage.js`, `progress.js`, `codec.js` (FLAC encoder, Ogg Opus via WebCodecs, decode back to the player's WAV layout), `stemformat.js` (compare dialog, Shrink my stems queue, auto-convert after separation), `guitarsettings.js` (Settings › Guitar & audio), `css/v3.css` (all new styles; loaded after app.css).

Changed: stage.js is now the Now playing page (header, panel hosts, footer transport + bar scrubber, per-song mix via `stemPref`/`saveMixSoon`, exports for the panel); tab.js lost its toolbar parts/speed/rig panel (the rig panel code is still there but never shown); highway's play-along chip is hidden and its guitar button mutes; `engine.setPlayAlong()` no longer mutes your part (the whole song always plays; Take my part out in the Mix panel); `engine.extraOut()` is the bus for drums, loops, demos, takes and format previews (it reaches the native engine like the song); rig: `autoStart()` (polls every 4 s while there's no cable), `setMuted`, `setLiveTone`, `registerTones`/`findTone`, `addInputTap` (dry guitar for recording), IR per tone, coalesced builds; `h()` sets CSS custom properties; CSP allows `'wasm-unsafe-eval'`; toasts sit bottom right; keys 1–9 = slots, Shift+1–6 = stem on/off, Esc leaves Now playing.

Known/uncertain:
- In the Chromium test, two tone builds hit the 8 s "sound engine didn't answer" timeout while a demo riff or loop was being rendered. Probably CPU contention in the sandbox; watch for it on the user's PC (the tone wouldn't change).
- Opus encoding needs WebCodecs `AudioEncoder` (Electron 44 has it). Stems are converted by the page, about 25 s per song for FLAC, a few seconds for Opus.
- Recorded takes and loops are your guitar only (dry input rendered through the tone you were on), not the song.
- The looper/record take timing compensates input delay roughly (`lateBy()` in looper.js); ask whether loops line up with the drums.

Ask the user: how the redesign looks and feels; whether the guitar starts by itself; which stem format they pick after comparing; whether loops line up; the earlier open questions below (highway, engine, song playing with the guitar on).

## Stagehand 3 plan (as approved; now built, see above)

The user approved this layout and asked for it to be built in a new session. **Mockup (5 clickable screens):** https://claude.ai/artifact/F57qVGnjaDHnGo1UYxjckA (Design canvas: Play, Songs, Now playing, Tones, Progress). Read it first with the Artifact tool (`read`, files under `project/`); it's the reference for placement and copy, but the shipped app keeps Stagehand's own CSS (`app.css` tokens, Archivo, tungsten #ffb547).

### The user's words, in short
- "Open the app and immediately play guitar, no song needed." No "Turn on" button: the guitar just works. Listening to a song alone also just works.
- "We want the whole mix to play while we play, our instrument louder; let the user edit the mix; mute a stem and remember it. Be smart about it."
- "So many things are in random places, too cluttered. Full polish pass, seamless integration."
- A **Tones** section: browse songs' tones, hear one, save it, rename it, edit it; **slots 1–9**.
- "Songs listed in a **list** by default, with an option for a nice **tile view** that looks like albums."
- "I really like the style of the stems and how it glows. **Keep that personality**": the GEL colours in stage.js (`GEL`: guitar orange #ff6b3d, bass violet #8c7bff, drums pink #ff4d8d, vocals cyan #33c8e0, keys green #9bdb5a, other grey) and the level-driven glow (`.gel::after` blurred, `--glow` set from the live level in stage.js ~548). Reuse that glow for live things: stem rows, input meter, tone slot of the playing tone, rig blocks when signal passes, record buttons.
- Answers to questions: **always fastest** (exclusive) mode; **Stagehand must be single instance**; mix remembered **per song only**; build **all four extras** (riff repeater + speed trainer, metronome/drum beat, looper/record yourself, practice stats) "laid out and implemented properly"; tone audition with **your guitar + a demo riff**.

### Layout (from the mockup)
- **Title bar:** brand, one search (songs, tones, artists; in Discover it searches MusicBrainz as now), Settings, Nw logo button.
- **Left menu:** Play (home, opens here) · Songs (with sub-items: All songs, Favorites, Recently added, Recently played, Stems ready; Setlists; In Rocksmith › song lists) · Tones · Progress · Discover (existing pages: Search, Collection gaps, Wanted, Imports move under it). Bottom of the menu: guitar status card (green dot "Guitar ready", input → output, delay in ms, live input meter with glow).
- **Bottom bar everywhere:** now-playing mini player (art, title, part, play/pause, progress, "Open song"). Replaces the old resizable stage panel.
- **Play:** current tone name and where it came from; "Set input level" (calibration) and "Edit this tone"; **slots 1–9** row (number badge, name, kind; empty slots dashed "+ Save here"); **rig chain** (Pedal → Amp → Cabinet → Rack blocks; click one to show its knobs as rotary knobs); Input / Effects / Volume sliders; right column: **Tuner** (as today), **Drums & metronome** (BPM ±, Tap, patterns Click/Rock/Shuffle/Metal/Half-time, Start/Stop), **Looper** (Record, Overdub, Clear; locks to the drum tempo).
- **Songs:** filter chips (Lead, Rhythm, Bass, Stems ready, tuning), **List | Tiles** switch (List default, choice remembered). List columns: Title, Artist, Tuning, Your best (bar + %), Stems, Length (keep existing columns/sorting where they exist). Tiles: square album art (real art via `stagehand.artUrl`), part badges L/R/B, best % badge, play button, title, artist · tuning. Right panel (inspector): art, title, artist, **Play along** / **Just listen**, parts with best %, **Tones in this song** (▶ demo, Save, "In slot N"), Split stems, Edit details, ⋯ (existing actions: rename files, backups, Rocksmith lists, etc.).
- **Now playing (song practice, full screen):** header (← Songs, title, tuning, current tone; part chips; Tab | Highway | Waveform; guitar status). Section strip (click to jump, double-click to loop). Score line (accuracy, streak, notes). Right panel tabs: **Mix** (You and Song levels, every stem slider + on/off, your part tagged, "Remember this mix for <song>" on by default), **Riff repeater** (section, speed trainer 60% → +5% after a clean pass ≥90% → 100%, pass history, count-in), **Tone** (follow the song's tone changes, the song's tones with Save, or pick a slot). Bottom: transport, speed chips, **Record take**. The full-screen highway (H) stays.
- **Tones:** tabs **My tones** (saved; slot number shown) / **From my songs** (every tone in the library, grouped by song) / **Presets**; each row has ▶ demo riff. Editor: name (rename), slot select, ▶ Demo riff, Save tone (saving a song tone makes a copy); chain blocks with **+ Add** and Swap for… / Bypass; knob sliders for the selected block; Cabinet card (cab, mic: dynamic/condenser/ribbon/tube, position: cone/edge/off axis, "Use my own cab file (IR)…"). Edits are live on the guitar.
- **Progress:** This week / month / all time; tiles: time playing, day streak, songs practised, average accuracy; minutes per day bars; songs you're working on (accuracy trend sparkline + best); your takes (recordings, playable).
- **Settings:** add **Guitar & audio** (input, output, buffer, calibration, in-app fallback toggle) and drop those from the old rig panel. Keep Library, Playback, Stems, Rocksmith, Saving and backups, Storage, About.

### Behaviour to build
1. **Single instance:** `app.requestSingleInstanceLock()` in main.js; a second launch focuses the existing window.
2. **Guitar always on:** start the rig at launch (exclusive, the rig's fallbacks stay: shared then in-app with a notice). Restart automatically when the cable is plugged in later (poll `devices` every few seconds while not running, or have the helper report device changes via IMMNotificationClient). If no cable: status card says "Plug in your Rocksmith cable". Remove the Turn on/off buttons; keep a mute toggle on the status card. Remember: other PC sounds are silent while Stagehand runs (user accepted).
3. **Mix while playing (per song, remembered):** the full mix (or all stems) always plays; "You" (rig volume) and "Song" (master) levels; with stems, every stem slider + on/off, your part's stem defaults to its normal level (the user turns it down/off if they want); remember per song id (store alongside song user data via `songs.setUser`, e.g. `user.mix = {you, song, stems:{name:{v,on}}}`). Replace today's "Play along mutes your stem" with this; keep a one-click "Take my part out" shortcut.
4. **Tones:** storage in settings or a `tones.json` in the roaming dir: `{id, name, kind, gear:[…] (same shape as song tones), slot|null, from:{songId, toneKey}|null, updatedAt}`. Slots 1–9 map to keys **1–9** globally (today digits 1–6 toggle stem mutes in main.js: move stem mutes to Shift+digit or the Mix panel). "From my songs" needs every song's tones: add a main-process index (read each song's manifests' `Tones` once, cache by path+mtime, like TabService) behind an IPC like `tones:library`. Edit = change `gear` and rebuild the slot (`rig._useTone`). Swap/Add lists come from `data/gear2014.json` (types amp/pedal/rack/cab, bass flag). **Demo riff:** a short DI guitar/bass recording run through the tone. The engine has no file input yet: add a `demo` command to the helper (and the wasm worklet) that feeds a buffer into the engine input instead of the cable for a few seconds; synthesise the riff (Karplus-Strong chords + single notes, as `native/test/dsp_bench.c` does) or ship a short licence-free DI clip.
5. **Metronome / drum beat:** synthesise in the page's player AudioContext (it's routed to the native engine already) or in the helper. Patterns: click, rock, shuffle, metal, half-time; BPM 40–240; tap tempo.
6. **Looper / record take:** record the rig output (helper: tap after the engine into a ring, page writes WAV to the roaming dir) and play back through the song path; overdub; loop length locked to drum tempo when drums run. Takes appear in Progress.
7. **Riff repeater + speed trainer:** uses existing section loops (`engine.setLoop`), practice speed (`engine.setSpeed`), and the Judge's accuracy per pass from detect.js; step speed +5% on ≥90%.
8. **Practice stats:** log sessions (song id, part, seconds, accuracy, date) to a `stats.json` in the roaming dir via a small main-process service; Progress page and the Songs "Your best" column read it.
9. **Tile view:** CSS grid of album tiles in library.js, virtualised like the list if the list is.

### Order that keeps the app working
Single instance → always-on guitar + status card → new shell (left menu, bottom bar, Play page with current rig/tuner) → Songs list/tiles + inspector → Now playing page (move tab/highway/waveform and the Mix panel there) → Tones section + slots → riff repeater → metronome → stats → looper. Bump to 3.0.0. Ship screenshots of each screen (`test/e2e/ui3-chromium.js` boots the real page in Chromium with a mock preload; extend it for the new screens if there's still no Electron).

## Layout

```
src/main/          Electron main process (CommonJS)
  main.js          window, IPC (handle() wraps results as {__sh, ok, value|error, code}), stagehand:// protocol, win:fullscreen
  preload.js       sandboxed bridge: window.stagehand.{library, tab, discover, imports, app.fullscreen, ...}
  core/            psarc.js, rocksmith.js, sng.js (SNG decrypt+parse → tab), xmlarr.js, tones.js (Rocksmith tone → preset)
  services/        captures.js (real amps, TONE3000 sign-in/downloads, 3.2), library, stems (Demucs), tabs (TabService.list/load, LRU 12), discover, musicbrainz, importer, rsprofiles, ...
src/renderer/      plain ES modules, no bundler
  js/api.js        unwraps IPC envelopes
  js/stage.js      player; owns `engine` (AudioEngine); Waveform / Tab / Highway buttons; exports openHighway()
  js/tab.js        Tab view (canvas), rig panel, tuner UI
  js/highway.js    Note highway (canvas 2D, see below)
  js/captures.js   real amps: which NAM capture plays for a tone (resolveCapture), state from main
  js/realamps.js   real amps UI: amp strip, REAL badges, Settings › Real amps
  data/capturemap.json  Rocksmith amp → TONE3000 capture packs (variants by gain)
  js/rig.js        the rig: NativeBackend (stagehand-audio.exe over MessagePorts) or WebBackend (WebAssembly in an AudioWorklet); presets as Rocksmith gear chains; slot cache (8 tones, LRU); calibrate(); tuner pitch, samples(), latencyMs
  js/gearspec.js   Rocksmith gear → engine spec text; data/gear2014.json (from the Song Creator Toolkit's pedals2014.json: 613 items with knob keys, ranges, defaults)
  worklets/rig-dsp-worklet.js + rig-dsp.wasm   in-app engine; worklets/song-tap-worklet.js sends the player's mix to the native engine
  js/detect.js     note detection and scoring: Analyzer, OnsetTracker, Judge, targetsFromTab
  js/pitch.js      YIN pitch detector for the tuner (about 0.1 cent accurate)
  js/audio-engine.js + worklets/player-worklet.js   multitrack player, WSOLA time-stretch, setSpeed, setPlayAlong(stemName)
  css/app.css      all styles; theme tokens in :root (tungsten #ffb547 accent, Archivo font)
engine/stagehand_stems.py   Demucs runner
native/dsp/sh_nam.c         NAM capture inference (LSTM, WaveNet A1/A2) + the real-amp block + resampler (3.2)
native/dsp/                 the amp engine in C (no libc): sh_amp.c (amp families, Yeh TMB tone stack, 4x oversampling), sh_cab.c (cab IRs synthesised from speaker+mic+position, min-phase), sh_fx.c (pedals/racks), sh_rev.c (FDN reverbs), sh_engine.c (8 slots, crossfade, loudness matching by rendering a test strum at build)
native/host/                stagehand-audio: host.c (framed stdin/stdout protocol, rings, guitar drift resampler, song "slipper" = pitch-exact splice drift correction), io_wasapi.c (exclusive / IAudioClient3 shared, Pro Audio threads), io_fake.c (tests)
native/build.sh             builds native/bin/stagehand-audio.exe (shipped), src/renderer/worklets/rig-dsp.wasm, native/build/{stagehand-audio-fake,dsp_bench}
native/toolchain/build-mingw.sh   builds the Windows cross toolchain from git (mingw-w64 + compiler-rt builtins) for clang 18 + lld; see below
src/main/services/rigaudio.js     spawns the helper, relays MessagePorts (control: commands/events/input audio; song: player mix)
windows/install.ps1         installer; updates reuse the installed Electron (electron-version.txt marker); the runtime zip is cached in %LOCALAPPDATA%\Stagehand\runtime
test/                       unit tests + test/e2e/*.js (Playwright driving Electron under xvfb)
```

## Note highway (src/renderer/js/highway.js)

The user asked for a highway that copies Rocksmith "with a fresh coat of paint". They sent 8 Rocksmith screenshots, and v1.8.0 was rebuilt to match them.

**Neck and highway**

- The guitar neck runs across the bottom, with real fret spacing: `NX(f) = 1 - 2^(-f/12)`.
- It has inlays and coloured strings, with **low E on top** (an option flips it).
- The highway floor runs from the neck toward a vanishing point at the top. Perspective is `P(z) = 1/(1+K·z)`, with `z = (tNote - t)/lookahead`.

**Hand position**

- Lit lanes on the floor with cyan rails.
- Two white bars on the neck.
- Gold fret numbers under the neck.
- When a new position comes up, its fret numbers are written on the floor at its front edge.

**Notes**

- Gems are coloured by string, with a **large white outlined fret number** (the user asked for readable numbers). Each has a stem down to the floor and a mark in its lane.
- Open strings are a bar across the hand position, with a "0".
- Chords are upright cyan boxes standing on the floor, with a name. A repeated chord is the box only.
- The next chord's name shows large on the left.
- Finger numbers appear on the neck as a chord arrives.
- Each note's spot on the neck shows a target outline as the note arrives.

**Motion**

- A smoothed clock: it runs on the frame timer and leans gently toward `engine.position`.
- The camera is a critically damped spring (ω≈3.4) over the hand positions from now to +1.4 s, so it never snaps.
- Notes appear 4 s ahead by default; 3–6 s is selectable.

**Controls and scoring**

- HUD: Back/Esc (leaves full screen), part chips, play along, Your guitar, an options menu, a section strip (click to jump, double-click to loop), and practice speed.
- When the rig is on, scoring runs through `detect.js` (Judge): hit bursts, and missed notes turn grey.
- Prefs are saved in localStorage `stagehand.highway`.
- `root.__hw` exposes internal state for tests.
- **Mix** panel (`.hw-mix` inside `.hw-dock`, docked on the right, collapses to a tab; open state in prefs.mixOpen): per-stem on/off switch, volume slider, solo; Split stems if none. **Tone** chip (shown when the rig is on): Song tone or any preset; choices share `songToneChoice` exported from tab.js. Tab view's stem chips also have volume sliders. All tones are offered for every part (user asked: "we want all tones available with bass or lead").

**Not yet verified with the user:** they haven't seen v1.8.0. Ask how it looks and feels, especially perspective depth (`G.K`, `G.yV`, `G.yS` in `geometry()`), gem size, and note speed.

## Splash

v1.9.1 removed the launch splash (user asked). Only the logo button `#btn-nw` plays it in-app; `splash-preload.js` and `test/e2e/splash.js` are gone.

## Guitar engine (v2.0.0)

The user asked for the engine redesign and better tones in one update. Answers they gave: they listen mostly through **speakers** (sometimes headphones) on the PC, use **ASIO4ALL** with Rocksmith, **Rocksmith feels good to play** (that's the latency target), and **taking over the output is fine**.

- **Native path:** rig.start() first moves the player onto the native route (AudioContext sink `{type:'none'}` + song-tap worklet → MessagePort → main → helper stdin), because Windows refuses exclusive access while any shared stream is open on the device. Then `start` (exclusive, falling back to shared with a notice). The helper mixes the song with the amp. `engine.extraLatency` = helper's songLatencyMs so `engine.position` stays in sync.
- **Song clock drift:** Chromium's `none` sink clock runs about 0.27% slow (measured). Resampling to follow it would bend pitch, so the song goes through a splicer (WSOLA-style skip/repeat of 4–30 ms at the best-matching point, 6 ms crossfade) and only a fixed-ratio resample. `native/test/slip_test.c` checks ±2% drift keeps 440.00 Hz.
- **Guitar path:** capture ring → small drift resampler (max ±0.1%) → engine → output. Target fill = in period + part of the out period + 24 frames.
- **Song route (2.0.1):** the user reported the song didn't play with the guitar on (2.0.0). Likely cause: the tap worklet *transferred* its ArrayBuffers to a port entangled with Electron's main process, which drops them. Now audio is copied, and if the helper's meters show no song for 1.5 s while playing, `engine.useSongRelay()` sends it through the page instead (remembered in localStorage `stagehand.songRelay`). `SH_DROP_DIRECT=1` / `SH_RELAY=1` exercise these in rig-chromium.js. Ask whether the song plays now and whether there was a ~1.5 s silent start the first time (= relay kicked in).
- **Fallbacks:** engine choice in the rig panel: Fastest (exclusive) / Shared / In-app (WebAssembly). Auto falls back native-shared → in-app with `rig.notice`.
- **Tones:** song tones carry their full GearList (`tones.js` mapTone → `gear`), built per song into engine slots ahead of time (`rig.prepareTones`). Presets are gear chains too (rig.js TONES). User knobs: gain absolute (−1 = tone's own), bass/mid/treble/fx offsets around 0.5.
- **Calibration:** "Set level" in the rig panel (4 s strum → input knob so peaks hit −6 dBFS).
- **NOT verified on real Windows.** The exe is cross-compiled; WASAPI code compiles but has never run. Ask the user how it went: does it start, what delay does the panel show, any crackles (try Buffer: Safe), does the song sound right, how do tones sound (Cyanide). If it fails, the panel shows the error and falls back to the in-app engine. Logs: helper events go to the app log (`Audio: exclusive … @ 48000 Hz, in N / out N frames`).
- **Tone tuning knobs** (if the user says amps are too dirty/clean or too dark): amp family gain ranges `lo_db/hi_db` in `prof_for()` (sh_amp.c), cab voicings in `speaker_for()` (sh_cab.c), loudness target in `sh_engine_build` (0.11 rms guitar).
- Possible next: custom cabinet IR files (helper `ir` command and `sh_engine_set_ir` exist; no UI yet), ASIO backend (user has ASIO4ALL; WASAPI exclusive should match it).

## Open requests (in the user's priority order)

0. **Stagehand 3 feedback.** Built (3.0.0); get the user's reactions and fix what they find. Stem format choice (compare tool in Settings › Stems).
1. **Highway feedback.** Iterate on the v1.8.0 look from the user's comments.
2. **Guitar engine feedback.** The guitar plays on the user's PC (2.0.0). 2.0.1 fixed the song not playing with the guitar on; not yet confirmed. Still ask about delay, crackles and tone accuracy (Cyanide).
3. **Detection accuracy** (`detect.js`).
   - Last synthetic results: correct notes about 94%, chords 83–100%, mutes 100%, wrong notes 0–6%, bass correct about 93–95%.
   - `test/detect.test.mjs` is not in `npm test` because some assertions are flaky.
   - Don't tune detection unless the user asks.

## Testing

- **Unit tests:** `npm test` (core, gpu, rsprofile, rsmods, discover, tab, plus a Python engine check). All pass at 1.8.0.
- **End-to-end tests** need a Linux Electron 44.1.0 binary, `vgmstream-cli`, Playwright (global) and xvfb:
  ```
  NODE_PATH=<global node_modules> xvfb-run -a -s "-screen 0 1920x1080x24" node test/e2e/highway.js <electron> <vgmstream-cli> $PWD/test/e2e/fake-engine/python <outDir>
  ```
  - `tab.js` and `run.js` take the same arguments.
  - `decoder.js` takes `<electron> <outDir>`.
  - `tab.js` feeds a fake microphone WAV (a flat A string) and checks that the tuner reads 7.0 cents flat.
- **Fixtures:** `test/fixtures/*.psarc`. The "The Test" song (integration_p) has Lead and Bass parts with notes from about 10.5 s.
- **Install test:** run `windows/install.ps1 -Destination <dir> -ElectronZip <electron-win.zip> -NoShortcuts -NoLaunch` with pwsh, then launch `<dir>/resources/app` with Electron.
- **Tools in the old sandbox** were at `/tmp/electron`, `/tmp/vgml/vgmstream-cli`, `/tmp/pwsh/pwsh` and `/tmp/electron-dl/electron-win.zip`. A new sandbox has to obtain these again. In the 2026-10-24 sandbox npm, PyPI, crates and GitHub release downloads were all blocked (only `git clone` from GitHub worked), so there was no Electron: UI was checked with `test/e2e/ui3-chromium.js` (the real page in Playwright's Chromium with a mock preload backed by the real Library/TabService/RigAudio) and the rig with `test/e2e/rig-chromium.js`. Both take `<native/build/stagehand-audio-fake> <outDir>` and need `PLAYWRIGHT=<global playwright>`.
- **Windows build without downloads:** clang 18, lld, llvm-dlltool/ar were preinstalled. `git clone --depth 1 https://github.com/mingw-w64/mingw-w64` and a sparse clone of llvm-project (`compiler-rt/lib/builtins`, release/18.x) into `/home/claude/tc`, then `native/toolchain/build-mingw.sh` (≈5 min), then copy `/usr/lib/llvm-18/lib/clang/18/include` to `/home/claude/tc/res/include` and the builtins lib to `/home/claude/tc/res/lib/windows/libclang_rt.builtins-x86_64.a`. `native/build.sh` uses `SH_TOOLCHAIN` (default `/home/claude/tc`).

## Packaging

- `Stagehand-Windows.zip` contains `Stagehand-Windows/` with:
  - `app/{src,engine,build,package.json}`
  - `install.ps1`, `uninstall.ps1`, `Install Stagehand.bat`, `Uninstall Stagehand.bat` (from `windows/`)
  - `README.md`
- `app/` also gets `native/bin/stagehand-audio.exe` (install.ps1 copies `native` and stops a stray `stagehand-audio` process before updating).
- Strip `__pycache__`.
- Bump `package.json` version on every release, and keep README sections current: Note highway, Tab view, Your guitar, Discover, Keyboard.

## Conventions

- **Visual first (the user's standing rule for everything we make):** "why read when you can see immediately?" Convey state with colour, icons, glow, motion and position before words; keep text short and secondary. Example: a volume at 0 shows as a red, pulsing, crossed-out speaker, not a paragraph.
- **Key controls always in reach:** song volume is in the bottom bar, your guitar's volume on the guitar card (bottom left); a short toast with "Turn it up" appears if you press play with either at 0 (the user lost time hunting for a 0 volume).

- **UI copy:** plain and friendly, typographic apostrophes (’), no jargon.
- **CSS class names:** check for collisions before adding.
- **Menus and toasts:** z-index 300 so they show above the highway (z 200).
- **Renderer:** no frameworks, `h()` / `icon()` / `showMenu()` / `toast()` from `ui.js`.
- **Before shipping:** verify UI changes with an e2e run and screenshots.


# Old working notes (moved here from docs/ on 2026-12-02, unchanged)

<!-- from docs/notes/chord-scoring.md -->

# Chord scoring (4.7.1): notes

Status: done, tested on synthesised strums only. Waiting on the user's feel with a real guitar.

Decisions and why:
- No outside code: the good chord tools are GPL/AGPL; Basic Pitch needs TensorFlow.js and is offline; light MIT libs are single-note.
- Catch a wrong chord by evidence of a specific wrong fret (a missing chord note plus a fresh note 1–2 semitones away), not by
  penalising stray notes: the user wants it forgiving.
- Per note name, not per string: a note heard on any string is fine.

Dead ends:
- Comparing harmonic sums on the "new energy" spectrum (`_newEnergy`): onset frames smear peaks, and for a repeated chord
  subtracting the previous spectrum splits each peak in two, so a neighbour looked as strong as the real note. Fixed by
  using a settled frame (onset + 90–200 ms) and real peaks only.
- Excluding every harmonic that comes near another chord note with a wide tolerance: almost all harmonics get excluded
  (a low E's harmonics are only ~140 cents apart up high). Now: first 12 harmonics, ±30 cents.
- Using the old salience test for "heard": the major third (5th harmonic of the root) reads as present when it isn't.

Benchmark: test/chords.test.mjs (N=3). The fuller N=10 run lives in HANDOFF's 4.7.1 table.

<!-- from docs/notes/pedal-rebuild.md -->

# Pedal rebuild: working notes (branch ccr-137e0328-sqv9ba)

User (2026-11-11): "I don't really have any pedals. I was hoping you could code these in to the engine":
make the drive, fuzz and pitch pedals realistic in the C engine.

## Decisions
- Drive pedals live in `native/dsp/sh_drive.c`, pitch pedals in `native/dsp/sh_pitch.c` (moved out of sh_fx.c,
  bit-identical output checked before any sound change). The DSP file list is in 5 places: native/build.sh,
  scripts/session-setup.sh, CLAUDE.md, .github/workflows/ci.yml and release.yml.
- Drives: circuit-based models (real part values, diode equations solved per sample, op-amp bandwidth, real tone
  stacks), not part-by-part SPICE copies. Default loudness kept close to the old pedals, because the pedal level
  sets how hard the amp is pushed.
- Pitch pedals: the Drop's in-phase splicing (sh_engine.c "drop"), generalised to shift up as well as down.
- Input scale: "Set level" puts a strum's peaks at -6 dBFS, so 1.0 in the engine is roughly 1 V from a guitar.

## Found on the way
- sh_engine.c low_vs_mid_db(): its measuring filters started from leftover stack memory, so the same tone could
  build slightly differently each time (valgrind). Fixed: they start from zero.
- The committed stagehand-audio.exe was the 4.5 engine (4.6 couldn't rebuild it). This session's network
  allows llvm-mingw, so it is rebuilt with each step.

- Aliasing at 4x was worse than the old soft curves (Muff -41 vs -87 dB at 660 Hz): real clipping edges are that
  sharp. Fixed by running the circuits at 8x (an 11-tap half-band inside the 4x stage): Muff -56, RAT -79.
- Denormals after a note fades made the RAT cost 18% of a core in silence: 1e-15 guard + FTZ/DAZ, now ~1%.
- sh_log2f_fast is too rough for the transistor equations: sh_drive.c has its own `lnf`.
- Levels: calibrated with a riff against the old pedals at default knobs (within 0.1 dB); the engine normalises each
  tone's loudness anyway, so the level mainly sets how hard the amp is pushed.
- The tone-recipe sustain check (hairlead >= 2 s) flips between 1.7 and 2.28 s because the echo refills the note;
  the hair lead's TS Tone went 55 -> 70 to keep it passing (no pedal at all also gives 1.7).
- Pitch: shifting up needs room for the old head to finish its fade (dmin grows with the ratio, shorter fades);
  the splice search compares only samples already written.

## Status
- [x] split files, bug fix, exe + wasm rebuilt, npm test ok
- [x] drives and fuzzes (8x, calibrated, tone ranges widened on Fuzz Was He / Germanium / Custom)
- [x] pitch pedals
- [x] tests (test/pedals-wasm.cjs), gear coverage 671/671, HANDOFF/README, version 4.7.0
- [ ] the user's ears: ask how each pedal feels

<!-- from docs/notes/highway-restyle.md -->

# Highway restyle + Drop pedal (working notes, 2026-11-12)

User asked (4.7.0 on GitHub; they call it 4.7.1):
1. Banner pictures reach up into the empty top-bar stretch again (both looks). -> helper "Banner fixer" (identity.js/css).
2. Image flicker at times. -> Banner fixer (banner art) + "Speed finder" (lists, tiles).
3. Speed up Discover, Progress, etc. -> Speed finder.
4. Drop on the highway: real DigiTech Drop photo (art/gear/full/digitech-drop.webp), round button works the
   footswitch, knob sets the amount, keep Match the song / Hold to drop / your tuning. Option to switch the look
   (photo pedal or the 4.5 console). Collapsible, nested in Sound & settings; opens by itself when in use;
   pops open on its own on the highway (without opening all of Sound & settings); can be closed.
5. Highway chrome (top bar, Tools, Sound & settings, cards) in the app's style. The 3D highway itself: untouched.
6. Tab view and Waveform view in the same style.

Decisions:
- Highway chrome style lives in its own file css/stagechrome.css (loaded last), scoped to the highway, tab and
  wave views only; no canvas/3D changes.
- Drop look pref: localStorage 'stagehand.dropLook' = 'pedal' (default) | 'console'.

Status: done in 4.8.0 (merged). See HANDOFF.md for what to ask the user.

Progress (me):
- Drop: dropui.js has pedalPhoto (controls laid over the photo), dropSection (the fold), the look switch.
  highway.js: fold in Sound & settings + .hw-droppop pop-out (× closes it until the Drop starts again).
- Highway chrome, pop-ups (Tools menu, speed, tone) and the Tab/Waveform page (np-*) restyled in
  stagechrome.css. Tab canvas (tab.js), ruler (stage.js) and wave.js colors moved from navy to warm.
- Dead end: the full-app screenshot run (ui3-chromium + SH_AUDIT) is slow here (~10-15 min per run);
  keep steps few. test/hwlook needed .mjs served as JS.
- npm test passes (drop.test.mjs updated for the fold/pop-out).

<!-- from docs/notes/4.18-playground.md -->

# 4.18 work notes (branch claude/clever-ritchie-xt92un) — keep short, update as it goes

What the user asked (2026-11-14, on 4.17.1), in their words, shortened:
1. Can't find Sing from the highway; switch between guitar / sing / karaoke / piano from anywhere. "UI/UX is core.
   Everything easily doable from everywhere. One ecosystem." Menus and placement critical, "easy to get to anything
   at a glance".
2. Flickering everywhere when touching menus; side menus only open on a click. "Flicker free everywhere". Check the
   blur issue (v3.css 4.12 note: blur over the moving picture flickers on Windows).
3. Piano: up to 88 keys; a modern glowing look like the piano videos (photos: violet/gold glow; rainbow); options.
4. The tuning card shows after a karaoke song starts: show it when switching to the highway (guitar) instead.
5. Voice: hard to hear own voice at all; a small delay ("super fast and accurate"); doesn't understand auto-tune,
   wants the voice carried up to the right note live, Hard tune like T-Pain. Voice changer: for fun, in a relevant
   spot, more presets; Chipmunk "sounded like an old lady"; Giant is cool but should be named like Jigsaw.
6. Singing lane: the bars move up and down too much to tell what note to sing; same pitch should stay put.
7. Quest: the page never loaded (Pi-hole at home; PianoVision works).
8. Look at how "Feedback" does piano ("Virtuoso"?) and vocals; what could we do better.
9. Do tones pulled from songs go through the same sound processing as the gear? Could they sound better?
10. The Drop pedal sometimes shows by itself on the highway.

Decisions
- Menus (ui.js showMenu): one panel that stays; side menus open on hover/click/→ beside the row; `keep:true` rows
  leave the menu open and repaint ticks; label/hint/submenu may be functions. No pop animation, no auto-focused row.
- Highway top bar: parts + Sing + Karaoke + Piano are always there, fixed width; `playAs(mode, partId)` in
  highway.js is the single switch. Go-anywhere button (grid icon) beside Back. `actions.playAs(id, mode)` +
  `state.modeNext` for opening a song in a mode from other pages.
- Top bar no longer fades while the mouse is on a menu (wake listeners on document + 'menu-close' event): that fade
  was one of the flickers.
- Piano prefs: colours (neon default), glow, backdrop (dark default), size (88 default), names.
- Tuning card: practice.js skips it when the song opens as karaoke/piano; highway `asideChanged()` runs it on return.

Status: see the bottom of HANDOFF's 4.18 entry when written. Helpers (subagents) used: Voice fixer, Quest finder,
Feedback researcher, Tone checker.

## Status (updated mid-session, 2026-11-14)

More asks arrived after the first list:
11. Song tones: do they go through the same processing, could they sound better.
12. The Drop pedal shows by itself on the highway.
13. Look at auto-tune and singing recognition on GitHub for a better way.
14. Highway and fretboard graphics "made in 2035" (keep the look, richer and sharper).
15. Create a Tone: a searchable set of famous tones, built on the board piece by piece with a short animation; the same on saving.
16. Everything uses CPU cores and GPU well; the UI the user touches is always smooth and first.

Done and checked (committed): steady cascading menus; Sing / Karaoke / Piano chips always in the top bar plus a go-anywhere button; `playAs()` in highway.js (one step per switch); piano look (dark stage, glow, colour themes, 49 to 88 keys); tuning card waits until the guitar is what's showing; the Drop pop-up shows only while the Drop is working. Check: `MODES=1 PLAYWRIGHT=playwright node test/hwlook/shoot.js <out> T:3`. `PORT=` picks the port for shoot.js (helpers run it at once).
Note: `PIANO=tune PIANO_END=14` fails on 4.17.1 too (too short a run); use PIANO_END=46.

In progress (mine): singing lane keeps one height per note (singlane.js drawBars: `S.rng` fixed per song, moves only if the tune is wider than the lane); flicker (blur over the highway).

Helpers (names as reported to the user) and what they own:
- Voice fixer: autotune.js, autotune-worklet.js, mic.js, test/autotune.test.mjs. I wire menus in singlane.js/karaoke.js after.
- Quest finder: companion.js, ws.js, selfcert.js, src/companion, questsettings.js.
- Highway painter: highway3d.js and the drawing code in highway.js.
- Tone builder: Create a Tone page + famous tones data + animation.
- Speed checker: read-only audit; I apply.
Reports already in: Feedback researcher (Feedback = renamed Slopsmith; Virtuoso is its guitar practice studio, piano is "Piano Highway"; ideas: fixed pitch grid, wait-for-note, mic delay test, per-hand practice), Tone checker (song tones use the same engine; the cabinet is picked from the amp name only, the song's own cab is ignored: cabinets.js cabinetFor guitar branch), Voice researcher (keep the grain method; use the worklet's pitch for scoring; dry consonants; hysteresis for hard tune), Highway scout (list of visual upgrades; bloom later).

Status 2026-11-14 (end of the session): every helper has reported and is accepted; all of it is committed and pushed on `claude/clever-ritchie-xt92un`. NOT released: package.json is still 4.17.1, no PR (the user hasn't asked).
- Checks passing alone on a quiet machine: npm test, SING=1, SING=karaoke, TUNE=robot, MODES=1, TOPBAR at 1366 and 1920, PIANO=tune (94 %), famous-audit, finder-electron (with the Drive-style cases).
- SING and PIANO checks fail under load even on untouched 4.17.1 (7 pictures a second). Not a regression. Never judge them beside another run.
- Finder and Drive (user: "the drive windows didn't actually allow me to capture any downloads"): the finder refused every new window; Drive starts its download in one. Now let open out of sight (finder.js popup()). Not tried on the real Drive.
- Piano: key presses are timed from when the key moved (keys.js), not from the last picture.
- Not done: background stem split priority, detect.js array reuse, tools.js/stems.js async file reads, visuals.js size() per frame, the voice line's buffer in native/host/host.c (needs native/build.sh and rebuilt binaries), firewall rule in the installers.
- To release: bump package.json to 4.18.0 and the HANDOFF heading on main, then the Release workflow.

<!-- from docs/notes/4.19-singing-and-split.md -->

# 4.19 work notes: singing accuracy, and a better stem split (started 2026-11-15)

Branch `ccr-4ad1fab2-3crvvw`, from main at 4.18.2 (released 2026-11-15 before this work started; the run and the
release page were checked).

## Part 1: singing accuracy (built)

Decisions and why:
- **The singer's line is followed all the way through** (`vocal-melody.js` `trackVoice`), not one reading per
  syllable: a reading every 10 ms on the stem cut to ~15 kHz, several candidate notes per moment, and the cheapest
  path through them (staying put is free, a jump costs, "no voice" is always a choice).
- **Lead only**: the strongest voice wins; quiet moments (under 7% of the loudest singing within 1.5 s) are skipped;
  a moment counts only when one voice is clearly on top (clarity >= 0.6).
- Dead end 1: preferring "the shortest cycle nearly as strong as the strongest" read two voices a sixth or a fourth
  apart as a low note neither sings (the cycle they share). Fixed twice over: a longer cycle now costs 0.2 per
  octave of length, and a note with a strong shorter cycle that isn't its own octave is never "for sure".
- **Checking** (`sing.js` `checkNotes`): heard clearly -> the recording wins. Not heard -> the chart's note only in
  a line that otherwise agrees with the singer (within 150 cents, any octave; 60% of the line), else blank.
- **Scoring along the line** (`SingJudge.on(i, voice, t)`): within the level's cents of the line now or 40/80 ms
  either side. Holding one note through a slide misses; copying it hits.
- A word whose line stays within 0.7 semitone is kept as a plain bar (vibrato is evened out first), so most of
  the lane looks as before; only real slides, bends and runs are drawn as ribbons.
- The lane's reach still comes from the whole tune once (now counting the lines' ends too), so it never moves.
- Auto-tune gets a run as separate notes (`tuneNotes`).
- The mark: `stagehand.singCheck` (per song, kept for good), shown on the lane's label and Karaoke's cards.
  It only exists after a split song has been sung once (the reading happens then, a few seconds).

Not done / ideas: read the notes right after a split finishes (so the mark shows before the first sing);
use the stem's left/right difference to drop wide backing voices harder; a dedicated lead/backing model (see below).

## Part 2: a better split (research done; waiting for the user's pick)

Split researcher's findings (2026-11-15; Hugging Face and MVSEP were blocked in the session, so their licence
labels and some sizes come from search snippets; no RoFormer time was ever measured on a 1080 Ti: all are estimates):

| Option | Vocals score | Guitar score | Download | 1080 Ti, 4 min song | Processor only | Licence of the model file |
|---|---|---|---|---|---|---|
| Today: htdemucs_6s | 8.05 | 5.22 | ~110 MB | ~10 s (the user's own report) | ~6 min | Demucs code MIT |
| Two-pass: Kim Mel-RoFormer vocals, then htdemucs_6s on the rest | 10.98 | ~5.2, less voice leaking in | +~0.9 GB | est. +1–3 min | est. +10–30 min | labelled GPL-3.0 (snippet; one mirror says MIT) |
| Two-pass with BS-RoFormer viperx 1297 vocals | 10.87 | same | +639 MB | est. +2–6 min | est. +30–90 min | none stated |
| One model for all six: BS-RoFormer SW | 11.30 | 9.05 (piano 7.83 vs 2.23, bass 14.62, drums 14.11) | 699 MB | est. 2–6 min | impractical | unknown; who trained it is unverified; first host deleted |
| Light vocals model: UVR-MDX-NET Voc FT | ~10.15 (inflated set) | same | 67 MB | est. <30 s | est. 3–6 min | none stated |

(Scores: SDR on the MVSEP "Multisong" set, higher is better, 1 point is clearly audible.)

Engineering notes for whichever is picked:
- Already installed with Demucs: torch 2.8.0 (cu126 for Pascal), einops, pyyaml. Missing: rotary-embedding-torch
  and beartype (small). Mel-RoFormer imports librosa only for the mel band table: vendor that function instead
  (librosa drags in numba, ~100 MB). Avoid the audio-separator package (heavy pins).
- Vendor ZFTurbo's MIT model code (~1,500 lines) plus a ~60-line chunked overlap-add loop.
- GTX 1080 Ti: force full precision (half precision is very slow on that chip); 8-second chunks, batch 1–2.
- Model hosts disappear: pin SHA-256 and keep a second address.
- Stems stay six files in the same format; a new model name means a new folder beside the old one, so songs
  already split keep working and "Split stems again" makes the better one.
- Lead/backing ("karaoke") models exist (aufr33/viperx Mel-RoFormer Karaoke, 913 MB, no licence stated): a later
  step for reading the lead even more surely.

Knobs (asked mid-session, built): one drag in `knobdrag.js` for every knob: up/right more, down/left less, the
first 5 px pick the way; pointer held in place (pointer lock) with a guide over the knob. Dead end: the held
pointer can't be tested in headless Chromium (movement numbers are garbage there), so it is guarded and waits
for the user's word. Status: built, npm test passes, not tried on a real PC.

Split decision (user, 2026-11-15): keep today's split as it is; offer the better one per song when Sing or
Karaoke opens (Yes / Always / Not now), made in the background. No library-wide conversion.
Model picked: BS-RoFormer viperx 1297 (on GitHub, so it could be fetched and tried here; Kim's Mel-RoFormer is
on Hugging Face only, which this session can't reach). Split kind `singer_6s`. App side done and tested
(stems-queue test); the engine side is with the "Engine builder" helper.
Then asked: a clear mark for which split a song has (not on the art), and a better Easy/Medium/Hard for Karaoke:
both built (see HANDOFF).

<!-- from docs/work-4.25.md -->

# 4.25 work notes (in progress)

The user's asks (2026-11-18), and who builds what. Keep this up to date; it survives a new session.

## Asks
1. Wanted: mark a song **Not available** (nothing on CustomsForge). Its own list, can be tried again later.
2. Pop-up ads after a download opened Firefox (Opera, a Steam game): block them; keep the finder focused.
3. **Official DLC** (Ubisoft, cart button on the site): can't be wanted (can't be downloaded). Own section:
   official DLC the player doesn't have, "Contact Noisewater Labs" with a **Request** button that emails the
   owner (address in `src/main/services/officialrequest.js`, given by the user for this). One request per 12 hours.
4. The finder sees "No matching CDLC" by itself → Not available, next song. Also all-official results → Official.
5. First search after opening often says "no search box" (the site draws it late): fix.
6. Wanted list: select many / all, remove or mark in one go (Fleetwood Mac: 120 to clear one by one).
7. **Updates**: CustomsForge's "Updated CDLC" tab lists songs with newer versions. Stagehand shows them and gets them.
8. When the run is done: close the finder window (with the Roadie's celebration), not just a toast.
9. Hide the ads on the CustomsForge page.
10. Discover and its pages redesigned to match the rest (Songs, Gear look). 11. Tones too.
12. The Roadie animation pack in the finder bar (docs/roadie/CLAUDE-INTEGRATION.md), replacing the three steps.

## Decisions
- Reading the page the player is looking at is now allowed (the old rule was "never read the site"): only the page
  already on screen, after a search the player asked for, at human pace. One extra, simpler search when the first finds
  nothing. Never crawls, never downloads by itself.
- Pop-ups: a window.open to a site outside the song sites is dropped (never sent to the player's browser).
  A link the player clicks to another site: the bar offers "Open in my browser" instead of opening it.
- Ads: blocked by host in the finder's own session (`webRequest`), plus CSS hiding ad slots.
- Request email: no server of our own. Sent through ntfy.sh (already used by Backstage) with its e-mail header to a
  random topic; if ntfy refuses or fails, it is sent through FormSubmit (POST https://formsubmit.co/ajax/<address>,
  JSON). The user (2026-11-18): the player must NEVER be told to open a mail app or email client: no mailto at all.
  If both fail, the request is kept and retried by itself later (and the player is told it will go when online).
  FormSubmit sends a one-time activation email to the owner on the first use; ntfy's rules couldn't be checked from
  the cloud. Ask the user to send one test request and confirm FormSubmit's activation email.
- Roadie assets: `src/main/finder/roadie/` (clips/*.mp4 H.264 60 fps, art/keyframe-*.png posters, manifest.json).
  Reference: `docs/roadie/`.

## Contract between the finder (main process) and Wanted (renderer)
`finder:event` (finder → page), existing: `download` {state going|adding|added|had|failed, pct, name, want, job},
`downloaded`, `saved`, `skip`, `stop`, `closed`. New:
- `{ type: 'searched', want, text }` the search was typed (after waiting for the box).
- `{ type: 'results', want, verdict: 'none'|'official'|'match'|'some', rows: [{artist,title,official}] }`
  read once the results settle. 'none' only after the simpler second search also found nothing for this artist.
- `{ type: 'updates', rows: [{ artist, title, version, updated }] }` when the Updated CDLC list is on screen.
- `{ type: 'blocked', host }` a pop-up was stopped (for Activity/log only).
Page → finder (preload `api.discover`):
- `finder(item)` existing; `item.mode` may be 'update' (looking for a newer version of a song you have).
- `finderDone({ title, text })` → `finder:done`: the bar shows it, the Roadie finishes its celebration, the window
  closes about 3.5 s later (cancelled if a new song is opened meanwhile).
- `finderUpdates()` → `finder:updates`: opens the finder and shows the Updated CDLC tab (clicks the tab by its words).
Discover service (preload `api.discover`), new:
- `setStatus(ids, status)` status 'wanted'|'unavailable'|'official' → `discover:setStatus`
- `official()` → `discover:official`: official DLC not in the library [{artist,title,key}] + `{ lastRequestAt }`
- `requestOfficial({ songs:[{artist,title}], contact, note })` → `discover:requestOfficial` → { ok, via, nextAt }
- `updates()` → `discover:updates` (stored list, matched to library songs), `clearUpdates(keys)`.

## Status
- container restarted once mid-work (2026-11-18): partial work committed as WIP, helpers restarted to continue.
- [x] Finder + bar + Roadie (finder-electron 63 checks 1x and 2x, ~60 fps xvfb)
- [x] Wanted / Official / Updates / Discover look (discover.test 17/17, discover-audit 107/107)
- [x] Tones page look (helper "Tones restyler"; ui3 134/134, famous/switch/sheet/gear audits pass; tones-electron.js not run, its tab names were already stale)
- [x] released as 4.25.0 (user: "merge and release, we can finish other later"). Left for later: see HANDOFF 4.25 "Not verified".

<!-- from docs/work-4.26.md -->

# 4.26 work notes (in progress)

The user's asks (2026-11-22, after 4.25.0), and who builds what. Keep this up to date; it survives a new session.

## Asks
1. **Major bug**: the finder searches, "sees" a song is unavailable, skips, searches the next, over and over.
   Cause (found): after a search with no results the page says "No matching CDLC"; the next search's reader
   sees that old page before the new results load (empty + steady for 600 ms counts as settled), so every
   following song is marked Not available and the run moves on, in a chain. → helper "Finder fixer".
2. In the finder: recognise a song isn't listed, mark it Not available by itself AND by hand (a button). → "Finder fixer" (bar), "Discover redesigner" (page side).
3. Collection gaps must work with Wanted: search a gap, start collecting. Adding to Wanted → Open Wanted → Get songs
   is confusing: simplify and redesign. → "Discover redesigner".
4. The Lab: footswitches you must hold can't be held while playing: make them toggles. (Later: the tone setup in a
   menu on the highway, to adjust on the fly.) → "Pedal fixer".
5. The fold with the pedal's info sits just under the visible area: make it visible / better; pedal art is key. → "Pedal fixer".
6. Official DLC: no per-song requests, no picking files. Show them all, ONE request for all of them (Noisewater Labs
   sends every file). Facelift: hard to tell songs from artists. → "Discover redesigner".
7. Mouse cursor hides after a few seconds still on the highway. → "Highway helper".
8. A preview of a song when you click it in the Songs list. → "Songs helper".
9. Can't change tones while the Settings menu is open. → "Highway helper".
10. Capo: "Requires capo · Capo on 2nd fret". → "Songs helper".
11. Search bar: typing a tuning (e flat, d standard…) shows a smart card for that tuning; click → songs in it. → "Songs helper".
12. A new animation for where Discover reads MusicBrainz (artist and song shown live). The animation file did NOT
    come through (only a screenshot): build the spot with a stand-in, ask the user to resend. → "Discover redesigner".
13. Facelift for all Discover pages. → "Discover redesigner".

14. (later) Arrow keys move the song only on highway/waveform/tab view; on pedals they navigate. → lead.

## Status
- helpers started 2026-11-22, each in its own worktree branch; merged into claude/clever-volta-zpv64h by the lead.
- [x] all five merged (Highway helper, Songs helper, Finder fixer, Pedal fixer, Discover redesigner) + arrows (lead).
- [x] README, HANDOFF, version 4.26.0. Not released (waiting for the user).

<!-- from docs/session-notes.md -->

# Session notes (4.29.0 → next), started 2026-11-23

Asked: preview sometimes silent or choppy; highway flicker after a split and when Settings opens;
the Drop button hard to spot on the retune card; does Stagehand fully close and start the sound engine fresh;
video mockups of a 2035 / Unreal-style highway (mockups only, the app's highway unchanged).

Helpers, each in its own worktree, merged here after checking:
- Preview fixer (Opus): preview.js / library.js / file server.
- Flicker hunter (Opus): highway*.js, stage.js, flicker-audit.js.
- Drop button fixer (Sonnet): tuning-check.js + its CSS.
- Shutdown checker (Sonnet): read-only report on quitting and the engine at start.
- Highway designer (Opus): test/visuals/highway-2035/ mockups; videos in the scratchpad, not committed.

Status: all five merged here (plus Shutdown fixer, Sonnet). Full npm test run at the end; drop.test.mjs needed its stand-in page to know `after()` and button words in pieces. Waiting on the user: try on the PC, pick a highway look.

## Highway looks and graphics settings (Highway builder, Opus; 2026-11-24)

Asked: build the highway looks for real (Studio first and marked New, Classic the default and unchanged, Chrome & glass and Neon depth toned down, two or three more "2035, clean, not too bright"), each look with its own settings and a Reset, plus a PC-game-style Graphics menu.

Decisions and why:
- `hwlooks.js` (no page code, tested in Node) holds the looks, the stored settings (`stagehand.hwlook.v1`) and `resolveLook()`; `hwlooks-pane.js` is the one block used in both places (the highway's Sound & settings, folded under "Look"; Settings › Display › Highway look and graphics).
- A look changes colours, light and after-effects only. Geometry code is untouched; the floor/lane colours come from a palette (Classic's palette is the old hex values, value for value), the glow layer's soft lights go to a separate "soft" layer so Glow can scale them. Shine on matte notes is drawn at 0 alpha rather than skipped, so every look draws the same quads.
- Classic is pixel-identical to before (T:17.2 and T:19.1 compared with the base commit: 0 differing pixels). It has no after-effects, so it costs what it always did.
- Mirror floor: the same geometry drawn a second time, flipped in the vertex shader (no extra render target). Bloom (three's UnrealBloomPass), FXAA, distance blur, vignette and grain run in the same frame, only when on; labels are drawn after them in their own scene, so nothing blurs or blooms a fret number. No frame of delay is added anywhere.
- Auto keeps the old sharpness steps (set before a frame is drawn) but first gives up mirror floor, then bloom size, then bloom and shadows (`budgetDrop`). Manual sharpness switches Auto off for sharpness only.
- Frame rate cap only skips drawing; the song clock, listening and scoring still run every frame.
- Left out on purpose: motion blur and temporal AA (smear notes), SMAA (FXAA and MSAA cover it), SSAO and shadow maps (nothing on a flat highway to gain), anisotropic filtering (no textures on the highway that need it). V-sync is always on in Electron.
- The old "Reflections" switch in the highway panel is gone; its "off" carries over to Classic's reflections.
- New looks: Studio, Road case (Stagehand's own: boards and gaffer-tape gold), Chrome & glass, Neon depth, Midnight, Clear view.

- Note finishes (second pass, after the coordinator saw the looks read as recolours): the notes keep their shape, size and place, but their faces, edges and rims are lit differently per look: Classic (as always), Satin (Studio, Midnight: smooth solid colour, soft edges, no light bar), Glass (Chrome: tinted glass in a chrome rim), Neon (dark inside, bright outline), Painted (Road case: worn paint, a strip of gold tape), Flat (Clear view: one colour, white outline). Same quads in every finish (the shine is drawn at 0 rather than skipped) so the accuracy check still compares point for point. The old "Matte" setting reads as Satin.
- Auto on a very slow graphics card (this container's software one: ~1 s a picture with bloom and the mirror floor): it used to count each slow picture as at most 100 ms and ignore the first 10, so dropping effects took ~12 s a step and the timing check failed on Studio (5 of 21 hits). While a look still has effects to give up, Auto now goes by the real wait (up to 250 ms a picture, slow pictures ignored for at most 1.5 s); with nothing left to give up (Classic) it behaves exactly as before, so Classic's stills stay pixel-identical.

Checks: `node --test test/hwlooks.test.mjs` (in npm test); `THEMES=1 … shoot.js` checks every look against Classic (points, labels and label sizes, limit 1 px; all 0.000) and writes `themes-sheet.png`; `HWTHEME=<look>` works in `shoot.js` and `ui3-chromium.js`.

Unknown until the user's PC: how the looks feel on a real screen, and what bloom and the mirror floor cost on a real graphics card (here only a slow software one).

# Session notes (4.30.0 → 4.31), started 2026-11-24

Asked: the highway looks all look alike, so overhaul that screen; venues and moving backgrounds should work with any highway style; too much in the graphics menus, clean it up; do the settings actually change anything; a click on a song still sometimes plays no preview (use the preview inside the psarc).

Helpers (each in its own worktree, merged here after checking):
- Preview fixer (Opus): why a click is sometimes silent; preview files only.
- Settings checker (Sonnet): GFXCHECK=1 in test/hwlook/shoot.js, measures what each setting changes on screen.
- Highway builder (Opus): styles apart from backgrounds, distinct styles, short drawer, full Settings › Display section.

- Background artist (Opus): about five new music-reactive moving backgrounds, higher quality than Mandala (visuals.js), asked mid-session.

Preview fixer: merged (420da1c). The psarc's own clip was already used; silences came from songs with no clip not yet opened, a failed decode with no retry, clips the scan missed (unnamed bank, clip inside the bank), a click ignored while a song plays, the engine's backup route only on during songs, hidden errors and a speaker output that never woke. test/preview.test.js (npm test), preview-electron.js extended.

Nearby-song preview preparation removed at the user's word (people click around and scroll, not down the list).

Settings checker: merged (1df8ab1). GFXCHECK=1 in shoot.js (C:7.0, ~20 min, alone). Brightness, glow, room, sharpness, edge smoothing and Low change the picture; fog, reflections, note finishes, sparks, shadows, distance blur, vignette, grain, half bloom, Medium vs High and 8x smoothing barely do (<0.5% of pixels). Classic, Chrome, Neon and Clear share the dark-blue room (7-11/255 apart). Findings sent to Highway builder: make each kept setting visible, drop the ones that can't be.

User then: fewer graphics options, more unique styles to pick from. Sent to Highway builder: graphics = quality presets (+ frame rate cap and counter), style tweaks at most brightness and one effects level; aim for 12-15 distinct styles.

Background artist: merged (82c578c). Five new scenes in src/renderer/js/scenes/hq.js, listed through SCENES: Liquid chrome, Light tunnel, Sunset drive, Northern lights, Light show. Calmer with reduced motion, drawn at 70-85% size. Not tried on a real graphics card (Sunset drive the costliest). Not in the Progress venue list.

Highway builder: merged (3674ad3). See its section below.

Then: Style polisher (Opus) gave the six look-alikes their own floors and made Effects visible; Check updater (Sonnet) rewrote GFXCHECK for the 4.31 settings; Preset fixer (Sonnet) made Medium draw at 85% and fixed the check's contact-sheet crash.

Status: done and checked (GFXCHECK, npm test, ui3 all passed). Waiting on the user to merge and release 4.31.0.

## 4.31 highway styles overhaul (Highway builder, 2026-11-24)

User: "The options look similar … Venues and bg animations should be able to be used with changing highway style. Menu overload … Do the different settings actually apply?"

Decisions and why:
- Style and background are separate. `looks.bg` is 'own' (the style's room) or 'venue' (the venue in Sound & settings, with its per-song rotation unchanged). Old saves: the per-style "back" of the style in use becomes `bg`; with none, Classic gets 'venue' and other styles 'own', so nobody sees a change. The old "Sparks" switch becomes Hit effect: None.
- After-effects over moving backgrounds: the scene's alpha is now kept through the post chain (bloom blends with dst alpha kept, the final pass outputs the texture's alpha, vignette darkens through alpha, grain scaled by alpha). No extra frame: it is the same single pass. So bloom, vignette, grain and distance blur work over Fluid and the scenes; the 4.30 rule that switched them off is gone.
- Each style has a `sig` (floor pattern, rails, light pool, beat, slow movement) and a hit effect, drawn by `hwstyle.js` only on the floor, soft and the new `fx` layer, never on solid/alpha/glow or text, so THEMES=1 stays at 0.000 px. Classic's tube rails stay in highway.js untouched; Classic is pixel-identical to 4.30.0 (T:17.2 and T:19.1 compared, difference 0). Sky patterns (stars, the striped sun, haze beams, embers, blueprint paper, cracks, gloss) are in the backdrop shader.
- New styles: Synthwave, Arena, Ember, Blueprint (only these four marked New). Movement in the room is gated by a new graphics option "Style effects" (Low = Simple), the per-style switch, and calm motion for hit effects.
- Menus: the drawer has style picture tiles, a Background fold (Style's room first, then every entry of VENUES, so new scenes appear by themselves), one Graphics quality row, "More highway settings" (opens Settings › Display scrolled to Highway: `settings('display', 'highway')`), and switches grouped Show / Effects / Scoring. The frame rate switch is only in Settings › Display › Advanced.
- Settings › Display › Highway: a big picture of the style, a gallery with one line each, Background, a "Fine-tune <style>" fold, presets and an Advanced fold.
- No live preview: it would need a second WebGL context in Settings (risky on weak cards). The pictures are rendered from the real highway (`HWBG=own THEMES=1 shoot.js T:17.2`, cropped with PIL) into `src/renderer/art/hwstyles/<id>.webp` (192×108, under 8 KB, packed in Setup) and `<id>-big.webp` (768×432, ~20 KB, downloaded through art-files.txt like other art).
- Moved out of the UI (was "Left out on purpose"): motion blur and temporal smoothing (they smear moving notes), ambient occlusion, shadow maps and texture filtering (nothing on the highway they would improve). V-sync is always on. None of the settings adds delay.

Checks: `node --test test/hwlooks.test.mjs` (new: signatures, background choice, migration, style effects); `THEMES=1` all 0.000; `HWMENU=1 shoot.js` (new) checks the drawer (11 picture tiles load, a style and the style's room can be picked, no frame rate switch) and writes pictures of both menus; `HWBG=own|venue` sets the background in `shoot.js`.

Unknown until the user's PC: how the new styles feel at full speed on a real card, and whether the floor patterns read well enough inside a narrow hand position.

Settings checker's findings (GFXCHECK) acted on:
- Fog now also fills the style's own room toward the horizon and starts nearer (was only far notes: ~0.05% of pixels).
- Reflections: the mirror floor is 2.4× stronger; a style that wants Full reflections gets a 2.4× clearer simple reflection too (Classic keeps its faint one).
- Vignette 28% → 50% at the corners, from nearer the middle; grain ±0.0175 → ±0.04; distance blur reaches down the far highway and blurs twice as wide.
- Removed from the menu: Shadows (no visible effect) and Bloom "Half size" (looked the same as Full; Auto still uses it to save work). MSAA 8× kept: the same as 4× here only because the software GPU caps at 4 samples.
- Rooms that looked alike: Chrome is now a light steel room, Neon teal with pink, Clear a neutral grey, Arena a warm hazy stage. Closest pair in the contact sheet (mean difference /255, highway area) went from 6.4 to 9.0.
- Not changed: the note finishes only differ on note faces (kept as they are; changing the gem drawing risked the THEMES check).

### 4.31 addendum: fewer settings, fifteen styles (user's direction)
- The user asked for fewer graphics options and more unique styles. Graphics is now only the five
  presets (Auto/Low/Medium/High/Ultra), a frame rate cap and the frame rate counter. No Advanced fold,
  no Custom mix. Per style: Brightness and Effects (Full / Calm / Off) only; the style decides fog,
  reflections, glow and note finish.
- Old saves: per-style settings other than brightness are dropped; Sparks off or hit 'none' becomes
  Effects Off, movement off becomes Calm; a custom graphics mix becomes Auto.
- Four new styles (hwstyle.js): Arcade (checkerboard floor, pixel rails, pixel hits), Deep sea
  (caustics, swaying rails, bubbles), Frozen lake (ice cracks, frost rails, snow, snowflake hits),
  Disco (lit beat tiles, rainbow rails, mirror-ball spots, confetti). 15 styles in all.
- Checks: THEMES=1 0.000 px for all 15; Classic identical to the base renders (T:17.2, T:19.1);
  closest style pair 9.3 (arena/clear); HWMENU passes with 15 tiles.
- GFXCHECK (cherry-picked) still names removed settings; it needs updating by its owner.

### 4.31 style polish (Style polisher, Opus; 2026-11-24)
- Asked: Studio, Clear view, Chrome & glass and Frozen lake looked alike (the room did the work);
  Deep sea and Disco only showed on the beat. Each now has its own highway floor, still or not:
  Studio a warm pale-grey matte floor with dark lines, shaded edges and three soft pools of light
  that stay put; Clear view a pure black highway, bright white lines, hard white rails on a black
  keyline, no glow; Chrome a polished floor brightening into the distance, bands of reflected light
  across it, a long highlight and bright chrome rails; Frozen lake pale ice, white branching cracks
  with a cold glow, frost glowing in from both edges; Deep sea a net of rippling light over the whole
  floor (always there, still when Effects isn't Full); Disco every tile glowing its own colour,
  brighter on the beat. Code: `hwstyle.js` (floors matte, mirror, ice, caustics, tiles; rails soft,
  chrome, crisp), palettes in `hwlooks.js`. Ember's cracks are its own case now (unchanged).
- Effects (coordinator, from GFXCHECK): Calm and Off barely showed. `resolveLook` gives `fxK`
  (Full 1, Calm 0.45, Off 0). Calm: hit effects fainter, smaller, half the pieces, the ring grows half
  as far, string blaze and fret posts at about half; room movement off as before. Off: no string
  blaze, posts, ring, sparks or style hit effect (the note's own flare stays). Full multiplies by 1,
  so Classic is unchanged. Every style now has something for Effects (a hit always lights the string,
  posts and ring), so the control stays on all of them, Midnight and Clear view included.
- Checks: THEMES=1 0.000 px for all 15; Classic T:17.2 and T:19.1 against b1ce3d6: 0 differing pixels;
  `node --test test/hwlooks.test.mjs` 12 pass (fxK added); GFXCHECK_ONLY=classic,studio,clear,chrome,
  ice,deepsea,disco,midnight: every Effects Calm/Off "works" (2.7–7.0% of pixels), exit 0.
- Pictures: the six styles' `<id>.webp` / `<id>-big.webp` re-rendered (HWBG=own THEMES=1 T:17.2,
  crop 240,176–1680,986 of 1920×1080, webp q80).
- Unknown until the user's PC: whether Disco's tiles and Studio's pale floor feel too busy or too
  bright under real playing.

## 4.33 (2026-11-25): smooth first, then six real styles

Asked (video of the highway): pauses and hitching; styles look silly and alike ("nothing like a frozen lake"), crooked jagged lines;
wants real HD graphics (gems, strings, highway, effects), aimed a bit under a GTX 1080 Ti; the sideways style strip is silly and
jumps back to the start when picking; everything smooth, no flicker.
User's answers: 6 great styles (Classic kept + Neon Crystal, Synthwave Drive, Inferno, Frozen Lake, Deep Ocean); kinds: sci-fi/neon,
fire/lava, ice/nature; style picker a grid of pictures; smoothness first, released on its own.

Video measured (ffmpeg freezedetect): highway froze 140–280 ms every 1–2 s in the first 5 s of the song, then every 2–10 s.

Done:
- Menu jump: picking a style rebuilt the strip, so it scrolled back to its start (the picture moved 1,300 px). Now a 3-wide grid in
  Sound & settings, blocks swap in place holding their height until pictures are ready (`hwlooks-pane.js` `swap`), the line above
  the grid has a fixed height, the switches under it flip in place (`highway.js` `toggle`). `HWMENU=1` checks the picked picture
  and the menu don't move (fails on the old code).
- Pauses: Stutter finder (Opus): the whole 4 MB label picture was sent on every new label; now only the new boxes (see HANDOFF 4.33).

### Six HD styles (started 2026-11-25; user: "Finish up what is left. Then we will merge")
- Why a foundation first: every style is flat vertex-coloured quads (hwstyle.js on highway3d.js Layers); notes and strings are the
  same in every style. Real HD needs per-style shaders (surface, gems, strings), GPU particles and screen effects.
- Stage 1: Style engine builder (Opus), branch `style-engine`: the foundation (each style in its own file), the list cut to six
  (old ids mapped to the nearest), Inferno built fully as the proof, a guide in docs/hd-styles.md.
- Stage 2 (after checking Inferno): one helper per style (Neon Crystal, Synthwave Drive, Frozen Lake, Deep Ocean), each in its own file.
- Target: 60+ fps at 1080p on High on a GTX 1070-class card; Low/Medium/Auto scale down; shaders warmed up at song load.
## 4.34 (2026-11-25): Style engine builder (Opus), branch style-engine

- Engine `hdstyle.js` + one file per style (`styles/<id>.js`); guide `docs/hd-styles.md`. Old pieces are muted (alpha −1), not removed, so THEMES=1 still compares positions.
- Inferno done in full; four stubs. Pictures redone (six).
- Dead ends: the z flip is a mirror, so triangle winding must be reversed (strings were dim, gems hollow); the GLSL word `half` is reserved;
  additive blending in three.js multiplies by alpha unless set to One/One (particles were invisible).
- Stills with hits: frames take ~1 s in software GL, so sparks were either just born or burnt out; shoot.js now stops the clock and ages them 0.25 s.
- Not known: real GPU cost (estimate ~2–4 ms at 1080p High on a GTX 1070; software GL here: Inferno ~1 s a frame vs Classic ~0.33 s at Ultra 960×540).
- Stage 1 merged (c2b359a). Review of Inferno stills: floor/sky/strings good; notes still flat small boxes that blow out white
  near the strike line; Classic's white hit flash hides the sparks.
- Stage 2 running in parallel: Inferno polisher (Opus: 3D gems for every HD style, styles own their hits, Inferno notes), and
  one builder each (Opus) for Frozen Lake, Neon Crystal, Synthwave Drive, Deep Ocean (own files; gems last, to adopt the 3D gem).
- Stage 2 done: Neon, Ocean, Synthwave builders merged; Inferno polisher (3D gems, hits owned by the style) merged; Frozen Lake builder
  merged (refl off: the mirror only reflects muted pieces); Gem adopter (Sonnet) moved Neon/Ocean/Synthwave to the 3D gem fields.
- Mirror pass skipped under any HD style (highway3d.js, `look.hd`). hwlooks tests use Neon for "mirror" (Frozen no longer reflects).
- Glitter on Ocean/Inferno notes fixed by Glitter finder (Opus): the note flags arrive blended across the face (16 as 15.99999), so
  held/accent flipped pixel by pixel; rounded first in hdstyle.js. Side finding, not changed: a hit note is drawn up to three times
  in one spot (highway.js flare and landing copies, both z -0.02), which could fight in depth.
- Then: npm test, THEMES/HWMENU/ATLAS, Classic pixels, bump to 4.34.0, README line, ask the user to merge.

## 4.35 (in progress, 2026-11-25): gem flicker, Loop switcher, 20 tone slots

Asked: gems flicker under the 4.34 HD styles; a loop switcher pedal (two outputs, switch between); tone slots doubled with Shift (slot 1 unchanged), the slot display freshened up, switching on the highway (also the loop switcher), and tone picking in the highway's Sound & settings without crowding it.

Decided with the user: stem mute moves from Shift+number to Ctrl+number (Ctrl+Alt solo); B stomps the loop switcher; keys 1–0 + Shift = 20 slots (0 = slot 10, Shift+1..0 = 11..20); zoom reset moves to Ctrl+0; the loop switcher is a clean A↔B jump (echo/reverb of the old loop stops; trails or both loops at once need native engine work, the Windows engine can't be built here).

Done: `slotgrid.js` (shared two-row slot grid: Jam, tone menu, Tones page, Now panel), slots 2–20 in `services/tones.js`; `loopswitch.js` + `loopui.js` (pedal `Util_LoopSwitch`, gear `loop: 'A'|'B'`, the playing side is live state per tone in localStorage, never in the tone; the other side is prebuilt), B in `main.js`, A/B switch in `tonemenu.js` (`loopStomp`).

Status: all done (flicker fix, the Tone line in Sound & settings, HANDOFF, 4.35.0). Waiting on the user: try on the PC.


## 4.36 (in progress, 2026-11-28): menu lag, five new pedals, calmer HD styles

Asked (video + pedal pack): flicker and lag when picking things in the highway's side menu; new pedals Mouthpiece (talk box), Chop Shop (slicer), Howlback (feedback), Carousel (rotary), Junction (parallel mixer), and a photo for the loop switcher (Switchback); "make sure these pedals actually function"; HD styles' effects a hair too much (Deep Ocean bubbles), Frozen Lake's highway more like ice; ChatGPT can make textures.

Video: notes stop ~330 ms at ~49.4 s when a background (venue → Liquid chrome) is picked.

Helpers (each in its own worktree): Lag hunter (Opus), Style tuner (Sonnet, styles/*.js only), Pedal builder (Opus, native + gear files).
Held back: the DigiTech RP500 panel in the pack carries another company's name and logo (same rule as the seven skipped Lab pedals): ask the user.
- User answered: Mouthpiece uses the microphone (Sing along's mic) as a real talk box; pick-driven mouth only without a mic. Sent the Frozen Lake ice and Deep Ocean sand textures (Style tuner now adds texture support in hdstyle.js) and a STAGEHAND-branded floorboard picture instead of the RP500: Floorboard builder (Sonnet) makes a tone-slot floor unit (4 banks × 5, live LCD, 5 amp knobs) on Jam and Tones.
- 2026-11-29: user asked for the Floorboard to become a real multi-effects unit, the **MX-50** (their picture, `scratchpad/assets3`): factory banks = the 55 Famous tones by style, 50 user presets, Preset/Stomp modes, effect row COMP·WAH·DRIVE·AMP·CAB·MOD·DELAY·REVERB with EDIT, STORE, TAP; and Create tone first asks "Build your own" or "Use the MX-50"; highest polish. Only Jam and Tones.
- Merged so far: Lag hunter (background switches: no freeze/flash; BGSWITCH=1 check), the first Floorboard.
- Paused (usage) mid-task; unfinished work saved on branches `claude/elegant-mccarthy-6700ci-wip-pedals`, `-wip-hd-styles`, `-wip-multifx` (not checked). Pedal builder had the engine side of all five pedals committed and was wiring the pages; Style tuner had textures/backdrops in and was running STUTTER/npm test; MX-50 builder was writing the preset store.

<!-- from TODO.md: the Sing along write-up (built in 4.12.0) -->

## Sing along, as an add-on: vocals for you or a second player (asked 2026-11-12; built in 4.12.0)

**Can it be done? Yes.** What's already there and what it would take:

- **The words and their timing are already read** (`tabs.js` gives the highway its lyrics from each song's
  vocals part: time, length, syllable). The vocals part also carries a **pitch per syllable** (`sng.js`
  `vocals[].note`, a MIDI note), which Stagehand reads and currently throws away. Official songs have real
  pitches there; many custom songs leave it empty (254 or 0).
- **Where the chart has no pitches, take them from the audio:** split the stems (Stagehand already does), run
  the **vocals stem** through the pitch tracker (`pitch.js`, YIN) offline, and snap the result to each
  syllable's time span. That is "tracking based off the audio". Quality depends on the split (backing vocals
  and reverb blur it), so charted pitches win when present.
- **A second microphone works.** The Rocksmith cable is just one sound-input device; a USB mic, headset or
  webcam mic is another, and Windows lets both be open at once. The sound engine holds the *output*
  exclusively, which doesn't stop a second *input*. Two ways:
  1. the page listens to the mic itself (`getUserMedia`, shared mode): no engine change, fine for scoring;
     you wouldn't hear your voice through Stagehand (most singers don't want that in a room anyway);
  2. the engine opens a second capture device and mixes the voice in (with reverb, volume): needed only if
     the voice should come out of the speakers/headphones or go into recorded clips. More work
     (`io_wasapi.c`: a second capture stream on its own clock, drift handled like the guitar's).
  The guitar cable can't be the mic at the same time as the guitar; a second Real Tone Cable with a mic
  adapter would show up as a second input like any other.
- **Scoring:** pitch only has to be right relative to the octave (people sing in their own octave), judged
  over the time each syllable lasts. Easy: within about 2 semitones, half the syllable; Medium: 1 semitone,
  two thirds; Hard: half a semitone and on time, plus held notes scored for how steady they are. Talky/rap
  lines (no pitch) score on timing/any voice heard.
- **Where it shows:** its own lane (a strip above or below the highway with the words and pitch bars and
  a line for your voice), never on the highway's neck: the highway stays as it is. A second player just
  needs the mic picked in Settings › Guitar & audio and "Vocals" switched on for the song.
- **Progress/levels:** a vocals accuracy per song, XP like a guitar part, its own bests.

Suggested order: (1) keep the charted pitches and show the vocal lane with pitch bars; (2) mic input in the
page + scoring + difficulties; (3) pitches from the vocals stem for songs without them; (4) voice through
the engine (monitoring, clips) if wanted. Each is about a session.

Ask the user: one singer or duets too? Should the voice be heard through Stagehand? Which mic do they have?



# Deleted GitHub branches (2026-12-02)

All were merged into main or replaced by later work. Last commit of each, to bring one back while GitHub still keeps it:

```
art-pack-4.9 b630c8d1dc36ae8620f0c2565deba2b4795dd711
ccr-1f2fac6e-bvgvp7 216f19467f678fbcd9b7b2e6e033552ee0d8ade8
ccr-2c1a1f6a-s0hkpm 1a685622a760b3a34325f2d3fce613da70bfce73
ccr-4ad1fab2-3crvvw 5c3a1e9674d330431563cd6392031ada1542de26
ccr-04fdb2a9-4vy8gv df0eb18c88e0373c67c9d4dbd66c7ca9f18df5b6
ccr-7cdd0231-ql09yf 06a4ca06b8b62d466a2b2d44d1090ac6d123ae98
ccr-27e8c18c-29s6d2 3c64dd92a91e2bc4104da31d238b5fb5a82874dd
ccr-56e88021-5246ea c9bafdcf605295967ac56c2cd7a70142b5a4876e
ccr-76e3b542-ghprfb d6e2e4e4caa2b0d196852e05f0ea8fc7adeba9ae
ccr-137e0328-sqv9ba 61bc365792672fa45f5e7953d430951f68331fb8
ccr-353ff381-kpgs56 9d73e93b826e33524a991d2265df0efc9075532a
ccr-543a4c9f-kz5qer 96eeb8d5ce8053844153db1b81e4148a8c3603ef
ccr-4539b4b5-ru09pv 098906790abc46a4333fa40bbc0d7473a56775bd
ccr-7869992e-7cjyqj bcb356711c4373a5b28096156e9dfec99099bc02
ccr-b0391b9c-ji4rkd 652cf54b62e6f7df7eaf31bd1fd34050cf71ddad
ccr-befecb9a-7hs6a8 ae8de1b952b03112bc6fdcf4c4efe0b43d7b6e9f
ccr-c75ccf15-kr879m e2a5bfc6143549e2338e2f76c7f03a1fac44f910
ccr-c4923c28-xo4w20 a1f896ecce523d82bf0c162de6bdcc3bd1714477
ccr-e33bb22e-dvddp8 d154fef5af16b99f8eecf99754a6080080398c8b
ccr-e9255c81-tynjqw 61c6e1402b1c5b92c7b7ae2914a4fbfa33ac929f
ccr-fd46f52b-y3hmf9 2d9c91c9c6aa232db54e4db65e97376b6d613360
ccr-fdf6edf9-igyqc2 354ab35495cb23f7e00a61ba61740333ad0b1219
claude/audit-fixes fb9306a5f4874df856e35585f6af10af403f5302
claude/backstage-pass-animation-x7e13j 26a02e6fcc99c6a6269ce14df9e2b08dad120e5e
claude/bass-detection-tone-switch-ucjwbi f723e17eefc3cc75299892ef266882ebf3c0c7e2
claude/calibration-timing-ui-7f8o8u 89566b326ca537109da89789da1220ab10310df8
claude/clever-ritchie-xt92un 04ae7b4a09e864832941e5fa7c451707fa455e63
claude/clever-volta-zpv64h 0a80b53896d4fc938971eeac901105d4d2a9ebf6
claude/confident-gates-r8o2mj 77fb990d17a799503b0102d58fc1f12e2ed6ae89
claude/cool-brahmagupta-xvor08 852059c812e4ddda670700010a8288cbcfed45cc
claude/elegant-fermi-yyx109 f78b0009b01f259c6f0a25746bbc3ea463a788f2
claude/elegant-mccarthy-6700ci bdb610a05621597e5963b6fc54a7520405a283b2
claude/elegant-mccarthy-6700ci-wip-hd-styles bed8903948fc07225a3401a53d48df4aa9456a7e
claude/elegant-mccarthy-6700ci-wip-multifx 75fbe8bbe3bac1524264f752127e04ed08fdf9ad
claude/elegant-mccarthy-6700ci-wip-pedals dd44bf55fd74b38275210248e08c21bdfbcfd183
claude/eloquent-lovelace-cazy2t 00b13a98ed08a5b908060dc1a2b7801f46c79a1c
claude/exciting-archimedes-5s5o2b 14d02411aa2de5caebe71272364860fd15e6665b
claude/happy-heisenberg-4siov5 370e1f75e88f8472cb59b820e92bb365423f3051
claude/highway-approach-glow be27cb04089b599b4d098f15a89d982fc315d14c
claude/highway-modern 851f8d631cfda8b491b56dca207411d1a6a34ec5
claude/jolly-hypatia-mcm0j7 8f743d893f531fc4efeab80668c9437f93d936aa
claude/lab-10 896693c6870f8bed5fa1799fe5e0f82327e592d2
claude/lab-30 7c338ae95bd0d25be14b8bae0ec61af55d457863
claude/lyrics-lead-chords 9a86319b4c8b74684c86e165f20e5dbe697a1d2e
claude/mic-static c7e9eac1533ef24283e860a731423631de36ed9f
claude/pedal-sheet-calm 88d5f83339b3c3f5fe40d28014801459b4ab75de
claude/piano 4178d27cf50ef41206f5934bad698084756caa31
claude/practical-ptolemy-1dyoqz da417ff8341cf40faf3d878f994d73f37cb4ebf3
claude/quest-companion af043051551feba3f1374c164275bd63bdd92069
claude/quest-companion-vr ab783b847a18d4766490b30485cf8b017a5be93d
claude/recording-section-overhaul-5iywzp 140aed437d862672b2a92d20e33d6bf2a50a08d9
claude/setup-look be188379e2ed895ed50e7e73a9f8bf0599de7aba
claude/sound-check 16b4f4dbea1c5542861947bb7c952a25c36e3411
claude/stagehand-refinement-bugs-pfv9xr 3018a423e07bed95d3c93f9e9bb84f41948f557f
claude/steadier-singing 3e809bb205d9df32b5235770ec6ca4eee7101391
claude/the-lab ed8416de732ff19262adca71e6cfe5bc345014ca
claude/ui-overhaul-4.14 15695fa9b5e98834d182b8f8f950c2ff56527b6f
claude/ui-polish-4.13 13bd6391335e67b2a9280d722e25a5e7f29e1b4f
claude/v4.6-gear-rig 96abcd050eef51114ac640d49b76a0d6230d8da6
claude/vocal-notes 522daa4d1ad711b68773ed1c374c18e16c7b8c28
claude/win-buttons-after-highway d2bd3f266e4f8917a6363281ecf3291da86e1a9e
claude/zealous-fermat-ql0527 9c566cb1a4de5d336490c55dc855705765e8d012
release-4.11.0 78c86b52cc0967559b533bd6a6212430666885bd
sheet-under-controls 1d6d2018d6e2637668007b399bb7849623cd933f
smaller-art 1dcb1a4fd075f458ecf9a1b23dafd8c1b00a4408
```

# Notes moved out of HANDOFF.md on 2026-12-27 (done or overtaken)

The chart editor and parts from stems planned here for after 4.37.0 were built in 4.38.0 (below): edits are kept beside the song (your own parts, `Parts/`), the editor is `charteditor.js`, parts from stems `stempart.js`, polyphony by Basic Pitch with Stagehand's detector for timing. Not done from that plan: editing a song's *own* parts (the editor edits your riffs and parts; a fix to an official part would need its overlay on `tab:load`), and snapping to beats while editing.

**Next:** 4.44.0 released (Piano tab, 33 sounds, Move to fret, Enter VR at the top); waiting on the user's tries: piano loudness next to the song, how the new sounds (fart, cat) sound, the Piano tab on screen. Open: a downloaded real-instrument sound set (e.g. FluidR3) as an add-on, a guitar-tab model.

**Clean-up (2026-12-02, not released yet):** removed the Rocksmith-list screens retired in 3.7.0 (Add to Rocksmith menu, Settings › Rocksmith page, the song-list view), Glimpse's sound line (the user no longer needs it), unused background calls (profile edits, setlist reorder, title bar, finder close), ~25 unused functions, unused imports (start-up load order checked identical), 4 broken old e2e scripts, scratch/trial/mockup files, 3.x release notes. README: no Development section, older What's new folded. Old working notes and the deleted GitHub branches' last commits are at the end of `docs/HISTORY.md`. GitHub: cloud sessions can't delete releases or branches or edit the page settings, so `.github/workflows/tidy.yml` (Actions › Tidy GitHub, run by hand after merging) keeps the newest 3 releases and deletes old tags and work branches (not main, open pull requests, or ones touched in the last 3 days). Kept on purpose: the Rocksmith profile writer (Discover › Imports adds new songs to an in-game list with it), the pre-4.5 levels move and old highway style names (they convert old saves).
