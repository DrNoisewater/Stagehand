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

The chart editor and parts from stems planned here for after 4.37.0 were built in 4.38.0 (below): edits are kept beside the song (your own parts, `Parts/`), the editor is `charteditor.js`, parts from stems `stempart.js`, polyphony by Basic Pitch with Stagehand's detector for timing. Not done from that plan: editing a song's *own* parts (the editor edits your riffs and parts; a fix to an official part would need its overlay on `tab:load`), and snapping to beats while editing.

**Next:** 4.44.0 released (Piano tab, 33 sounds, Move to fret, Enter VR at the top); waiting on the user's tries: piano loudness next to the song, how the new sounds (fart, cat) sound, the Piano tab on screen. Open: a downloaded real-instrument sound set (e.g. FluidR3) as an add-on, a guitar-tab model.

**Agreed plan (2026-12-05), in this order:** (1) **Sounds:** a 128-instrument recorded set (GeneralUser GS, check licence) as an add-on for every voice in the picker, plus better dedicated sets where they exist (Salamander grand for Grand piano (done in 4.58), real Rhodes/Wurlitzer, maybe VSCO 2 CE orchestra, all CC0/CC-BY: verify, credit makers); electric piano/synths stay electric because they're recorded from the real ones; fun sounds are real recordings since 4.58 (the user asked for realistic). Needs a soundfont reader and player in plain JS (no npm). (2) **MIDI import:** drop a MIDI file, name auto-filled and editable, saved in a **My songs** section of the songs list (apart from PSARCs; MIDI has no recording, so it isn't forced into PSARC), played with those sounds; piano tracks as falling notes, guitar/bass on the highway later. (3) **Piano screen complete rework** (the user: "it is trash, not easy to navigate in any way"): preview page first. One screen: find a song, pick level, hands, sound, play: everything one click away, no menus. Starting a song from the songs list must stay. Then carry that layout to the rest of the app for cohesion.

**Pop2Piano:** removed in 4.67 at the user's word (Stagehand's own part is better). Don't bring it back.

**Planned next (asked 2026-12-03, nothing built yet):** (1) Record/transcribe and the edit screen: make them look professional, modern and clean; show a preview page first (as with the 4.41 backgrounds). (2) Much smarter fret placement for recorded riffs: plan the whole phrase at once (hand stays in a position, shifts only where a player would), tell open from fretted by how the note rings, know common chord shapes; maybe a guitar-tab model on the vendored onnxruntime (e.g. TabCNN; test on the user's recordings first, check licence). (3) Piano: the user wants any song turned into a piano part that's as accurate as possible and fun to play, like a top-difficulty song in PianoVision (falling notes, both hands busy); print-quality notation is NOT the goal. Falling notes, levels (`KEYS_LEVELS`) and the arranger (`piano-arrange.js`, from tabs/lyrics/vocal line) already exist: make the arrangement richer and truer to the recording. Candidates: Tonal (small MIT music-theory library: chord reading, voicings; the user said yes), MMA (backing band from chords, GPL, runs beside the app) explained to the user, no decision. (4) Quest headset piano: the companion has no piano mode yet (`src/companion/app.js` only says "The PC is playing piano"). The user wants a glow-up like PianoVision: easy to pick your piano and start, falling notes onto the keyboard in the headset. (5) Play your piano through Stagehand: the user's piano is a Williams Allegro IV (USB-MIDI). `midi.js` only listens today ("the piano plays its own sound"). Wanted: Stagehand makes the sound, with a sound picker (piano, trumpet and other instruments, fun ones like fart noises). Ideas: a free General MIDI sound set (e.g. FluidR3, MIT) plus CC0 fun samples; play through the low-delay sound path the guitar rig uses; the user turns the piano's own speakers off.

**Clean-up (2026-12-02, not released yet):** removed the Rocksmith-list screens retired in 3.7.0 (Add to Rocksmith menu, Settings › Rocksmith page, the song-list view), Glimpse's sound line (the user no longer needs it), unused background calls (profile edits, setlist reorder, title bar, finder close), ~25 unused functions, unused imports (start-up load order checked identical), 4 broken old e2e scripts, scratch/trial/mockup files, 3.x release notes. README: no Development section, older What's new folded. Old working notes and the deleted GitHub branches' last commits are at the end of `docs/HISTORY.md`. GitHub: cloud sessions can't delete releases or branches or edit the page settings, so `.github/workflows/tidy.yml` (Actions › Tidy GitHub, run by hand after merging) keeps the newest 3 releases and deletes old tags and work branches (not main, open pull requests, or ones touched in the last 3 days). Kept on purpose: the Rocksmith profile writer (Discover › Imports adds new songs to an in-game list with it), the pre-4.5 levels move and old highway style names (they convert old saves).

**Open from 4.37.0 (the user hasn't tried any of it yet):** Encore, the App tour, and the lessons' backing sound.

## Latest releases

### 4.67.0 — Singing for everybody (2026-12-27; not released, not tried with a real voice or a real headset)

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

### 4.66.2 — The Quest app draws again, and says so when an update doesn't work (2026-12-26; tried only in a pretend Quest 3)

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
