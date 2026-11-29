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

## How to add an entry

Put the new release at the top of "Latest releases": a heading line, then **Asked**, **Changed** (a few bullets, the
files touched), **Checked**, **Not done / open**, **Ask the user**. Aim for 10–15 lines, not a page. Keep only the two
newest releases here: move the older one to the top of `docs/HISTORY.md` (under its header) in the same commit.

## Latest releases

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

### 4.35.0 — Twenty tone slots, a Loop switcher pedal, steady HD notes (2026-11-25; nothing tried on the user's PC)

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

