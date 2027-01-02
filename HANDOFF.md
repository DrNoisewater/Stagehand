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

**Open from 4.37.0 (the user hasn't tried any of it yet):** Encore and the lessons' backing sound.

## Latest releases

### 4.75.0 — New App tour, sound check, credits, hear it first, a smarter song finder (2027-01-01; not tried on Windows)

**Asked:** Getting started and App tour short and current, every feature driven home; cleaner credits with hours and lines of code; hear a song on Discover first, and it must be the right one; the song finder skips obvious songs; where's piano difficulty, also while watching; the Rock on button is small; on a streak the chord boxes look like the G string.
**Changed:**
- **App tour** (`tour.js`, `tourstops.js` the words and pictures, `css/tour.css`, `art/tour/`): six stops as a newspaper page with a big picture, features lighting up; Take me there opens the real page and earns the stop's stamp (`stagehand.tour`); the last page is a front page with every feature. *Decided by the user:* **the highway is the main feature**, Tab and Waveform are basics; **each instrument is shown off**; wind instruments aren't pushed for now (more are planned); **no Ghost Piano** anywhere (they may take it out of the app: not decided, don't remove it unasked).
- **Getting started** (`guide.js`, `css/soundcheck.css`): one screen, three lights: what you play, plugged in (really heard), a song. The old pages are gone but for “How to read the highway”.
- **Credits** (`credits.js`, `creditsbook.js` data, `css/credits.css`): numbers that count up, four groups, every name and licence. Before a release, after the version bump: `node tools/count-credits.js --history <full copy>` (a cloud clone is shallow: `git clone --bare --filter=blob:none` one).
- **Hear it first** (`core/hearmatch.js` the rules, `services/hearit.js`, `hearit.js`, `css/hearit.css`): Deezer's open search, no key, 30 s clips. Same artist, title and kind (live, cover, remix…), same album preferred, length within 6 s (3 s on another album); anything less is “not sure” and silent, with a YouTube search instead. Clips come through the main process, never kept.
- **Song finder** (`finder/results.js`, `services/finder.js`): the cause was spelling (curly apostrophes, special hyphens). `tidy()` types plain ones, `searchPlan()` tries up to four searches 1.8 s apart; whole words only (Queen isn't Queens of the Stone Age); `close` and `unsure` never go to Not available. More searches per missing song than before (4, was 2): see the CustomsForge note in HISTORY 4.47.
- **Piano difficulty** (`keys.js` `chip`): a button beside Piano in the top bar, playing or watching. “Difficulty” everywhere now.
- **Chord boxes** (`highway.js` `boxCol`, palette colour `box` in `hwlooks.js`): white-hot on a streak, never a string's colour; the old hot colour was the G string's own orange.
- **Level up:** big gold Rock on (`.lvup-go`). **Drums:** Classic left guitar strings across the drum road when you came from guitar; fixed.
**Checked:** in the pretend app: the tour (`test/e2e/tour-audit.js`, 28 steps, four window sizes), Getting started (`guide-audit.js`, 45), the previews with made-up answers, piano difficulty; `hearit`, `finder`, `hwlooks`, `settingsmap`. Previews for real: 12 songs asked of Deezer, 10 sure, 2 kept quiet, 0 wrong (by title, album and length, not by ear); saved answers 26 of 26 right, 0 wrong from 672 look-alikes.
**To do next (the user asked for this list, 2027-01-01):**
- *Previews:* fetching and hearing a real clip was never tried (the clip's address, `*.dzcdn.net`, is blocked from cloud sessions). If nothing plays on the PC, start in `services/hearit.js` `clip()`. Toasts can still cover the card's corner. The mockup's “Hear it anyway” and a YouTube video inside the app were left out (a button opens a YouTube search instead).
- *Getting started:* how loud counts as “I hear you” is a guess for the cable and the mic (`guide.js`, the `tick` timer: 0.012 and 0.02). The real-app checks (`guide-electron.js`, `finder-electron.js`) were updated and not run.
- *Not looked at on screen:* white chord boxes on a streak, the big Rock on button, Encore stepping out while a preview card is open.
- *Tour, small:* not seen by eye: the ring on Lab pedals, the note moving up on the MX-50, the folded tab over the highway and the Jam, real full screen. Drums, Piano, Progress, Backstage and Discover have no ring; the Go to box covers the way back until Esc.
- *Tour pictures:* capo, parts, speed, watch and riff had the song's top bar painted out for the mockup; retake them from the app when something changes.
- *Seen, not looked into:* `piano-audit` “access.addEventListener is not a function”; `mixer-audit` waits for `.hw-mixer-chip`; a warning at `drumgrab.js:42`.
- *Ideas offered, not chosen:* a gold ring round the song finder's best version; hearing a CustomsForge song before downloading it.
- *Waiting on the user:* whether the Ghost Piano goes. Licences that matter only if Stagehand is ever sold: DrumSep and MDB Drums are non-commercial, the Shift Line cabs personal use, viperx's singer model states none (all in `creditsbook.js`).
**Ask the user:** is the wrong clip ever played; does “I hear you” come on with the cable, piano, kit and mic; are chord boxes clear on a streak; does Get songs find ones it used to skip (Try all again).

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
