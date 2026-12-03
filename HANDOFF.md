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

**Clean-up (2026-12-02, not released yet):** removed the Rocksmith-list screens retired in 3.7.0 (Add to Rocksmith menu, Settings › Rocksmith page, the song-list view), Glimpse's sound line (the user no longer needs it), unused background calls (profile edits, setlist reorder, title bar, finder close), ~25 unused functions, unused imports (start-up load order checked identical), 4 broken old e2e scripts, scratch/trial/mockup files, 3.x release notes. README: no Development section, older What's new folded. Old working notes and the deleted GitHub branches' last commits are at the end of `docs/HISTORY.md`. GitHub: cloud sessions can't delete releases or branches or edit the page settings, so `.github/workflows/tidy.yml` (Actions › Tidy GitHub, run by hand after merging) keeps the newest 3 releases and deletes old tags and work branches (not main, open pull requests, or ones touched in the last 3 days). Kept on purpose: the Rocksmith profile writer (Discover › Imports adds new songs to an in-game list with it), the pre-4.5 levels move and old highway style names (they convert old saves).

**Open from 4.37.0 (the user hasn't tried any of it yet):** how the bends look, the Coach, Encore, the App tour, Lessons (real scoring with a guitar, and how strictly bends are judged), and the lessons' backing sound.

## Latest releases

### 4.41.0 — Riff catcher: one press and play, it waits for you and stops when you stop; the Quest headset made modern (2026-12-03; not tried on the user's PC or Quest)

**Asked:** recording a riff and having it charted is a major feature: make it easy to reach, one click to start listening, redo the Jam page around it, and make it as seamless and smart as possible.

**Changed:**
- Jam page: the **Riff catcher** leads the page (`riffcatcher.js`, styles at the end of `takecard.css`): a big red button, what it's doing in words ("Listening…", "Got it. Keep going", "Done? Charting in 3…"), a live wave and the notes it hears as coloured chips, Free time / Over drums chip, a "Stop when I stop playing" box, and the 3 newest riffs under it (`riffList({ limit })` with "All N riffs"). The old Record riff button in the page head is gone (`jam.js` `riffButton`).
- Reach: **Record a riff** in the menu under Jam (`sidebar.js`, red and counting while it records), and **R from any page** opens Jam and starts (not over a song's highway, a dialog or a text box).
- Smarter recorder (`riffs.js`): learns the cable's hiss and knows when you're playing (`scanRec`); stops by itself after 3.5 s of quiet (two bars over the drums), on by default (`stagehand.riffAutoStop`); trims the quiet before your first note (whole bars only over the drums, so the beat stays put) and after the last (1 s ring kept) (`trimRiff`); nothing heard means nothing kept, with a toast; 10-minute cap.
- Encore: `4.41-catcher` replaces the 4.38/4.39 riff entries; guide tip updated.

**Checked:** syntax only. Not run: nothing here can play a guitar into it.

**Not done / open:** naming riffs from their chords or key; a pre-roll so a riff can start before the press. Quest: curved panels, a left-handed mirror, recording riffs from the headset.

**Quest overhaul (asked the same day: "a modern overhaul on the oculus side, with all the normal features of modern VR apps"):**
- Look (`src/companion/vr.js` `paintMenu`, `paintPill`): dark glass panel, lit pill for the page you're on, glow on what you point at, a flash on press; the start page in the Quest browser matches (`app.css`, end).
- Grab and move: a handle under the menu (pinch, trigger, or grip anywhere on the panel) carries it; Placement shows a "Grab to move" handle by the highway (height and distance, saved). Moving the menu yourself stops it following you until it's opened again.
- Feel: a buzz in the controller on point and press, a soft click from the headset (both can be turned off).
- Controllers: A/X play/pause, B/Y menu, stick left/right ±10 s (menu shut), stick up/down scrolls songs.
- Search: a Search button on Songs opens a keyboard (every word, title or artist: `menu.js` `filterSongs`).
- Comfort page (5th tab): Smoothness (Best or the headset's rates), Sharp edges (foveation), Menu follows you, Pause when it's off, Menu sounds, Controller buzz. Saved with the placement (`place.js`).
- Pauses the song when the headset comes off or the Quest menu opens, says so when you're back; recentres on the Quest button's recentre; messages float in front of you ("Paused", "Recentred", "Lost the PC", "Back with …", from `app.js`).
- **Window to your guitar** (asked next: "can it see the guitar so I can orient my hands?" It can't: the Quest browser gives pages no camera picture). With your room hidden, a bowl from the chest down (`vr.js` `hole`, 1.4 m, soft edge) wipes the venue so passthrough shows through: look down, real guitar and hands; look up, the stage. Highway stays (the bowl only wipes what's behind it). On by default in passthrough-capable sessions, View › Window to your guitar; the drawn outline hides while it's open. Next, if wanted: the outline following the fretting hand by itself.
- Checked: `node test/companion-vr.test.mjs` (10 pass, with the keyboard page and search added). Not run: the picture and audit scripts; nothing tried on a real Quest.

**Ask the user:** does it start and stop when they expect (is 3.5 s of quiet right, or too quick for slow riffs)? Is the first note ever cut off? On the Quest: is grabbing the menu natural, is the buzz or click too much, does it pause when the headset comes off?

### 4.40.0 — Recordings no longer choppy, tell the edit screen where your hand was, calmer Encore (2026-12-02; not tried on the user's PC)

**Asked:** a recorded riff came out choppy and bitty; it was played at frets 5–7 on the low strings but charted as open strings and 2nd frets one string over (same notes); Encore swaps animations too much.

**Changed:**
- Choppy: timing marks are stamped when each piece of sound arrives, which wobbles by milliseconds; the edit screen placed each piece by its own mark, leaving silent holes (1.3 s of holes in a 15 s riff, simulated). `transcribe.js` `steadyMarks` fits one straight line per steady stretch (used by `songTimeMap` and `takepart.js` `thinMarks`, so note timing steadies too); `charteditor.js` `placeByMarks` fills every sample (0 holes). Old riffs are fixed when opened.
- Fingering: pitch alone can't tell open A from low E fret 5. `tabfit.js` takes `hand` (a fret; open strings and notes outside the four-fret box cost more); the edit screen's **Neck** button (Auto, Open, around fret 3/5/7/9/12), saved as `part.hand` and remembered per instrument (`neckHabit`, localStorage) so new takes start there. Encore entry `4.40-neck`. Next: hear open vs fretted from the recording (open strings ring steadier and longer); waiting for the user's riff recording to tune it.
- `encore.js`: idle moves every 60–120 s (was 9–21 s), only nod/wink/think/wave; whole-body poses only for real moments.

**Checked:** the amp render gives the same sound at any chunk size (not the cause); simulated jittery marks: 64k silent samples before, 0 after; the riff 45,47,50,52… fits E5/E7/A5/A7 with Neck at 5 (Auto unchanged). Modules parse.

**Ask the user:** does the riff sound smooth in the edit screen now? Does Neck › Around fret 5 chart it right? Is Encore calm enough?
