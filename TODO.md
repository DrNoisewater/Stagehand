# Stagehand TODO

Ideas and requests not built yet. Newest first.

## REMOVE LATER: the Glimpse sound line (added in 4.32.0, temporary; the user asked to be reminded)

When the user no longer needs Glimpse to record Stagehand's sound, remind them and remove:
`src/main/services/glimpse-line.js`, its lines in `src/main/main.js` (marked TEMPORARY), `setGlimpseMonitor` / `glimpseMonitor` /
the `mix` event in `src/main/services/rigaudio.js` (keep `pageMonitor` gating or put back the old forwarding),
`test/glimpse-line.test.js` and its entry in `package.json`. In Glimpse: `src/stagehand_feed.hpp`, the StagehandLine
part of `src/audio.cpp`, the line in `startRecording` (`src/app.cpp`) and its tests.

## Sing along: what's left (the first version shipped in 4.12.0, see docs/HISTORY.md)

- The lane on the Tab view and Now playing (it is on the highway only).
- Karaoke (also 4.12.0, its own page on the left): a party list of songs to sing in a row, taking turns: only if asked.
- Tune it after the user has sung: the levels, the microphone's delay, notes read off real vocals stems.
- The voice through Stagehand (hearing yourself, the voice in clips), duets: only if asked.

## Guitar riff sounds for events (asked 2026-11-11, with the 4.9 art)

Short guitar riffs (about 1–3 s) that play at the moments the 4.9 cameos mark, in the Guitar Hero spirit:

- Level up (a rising lick), milestone levels (a bigger power-chord hit), level 100 (a full flourish)
- Achievement / trophy unlocked
- End of a song: new best (a victory riff), good run, okay run, rough run (a sad trombone on guitar, a dive bomb)
- Tuning check: every string in tune (a big open chord in the new tuning)
- Timing check result
- A tone saved in Create a Tone (the inspection sticker)
- Stems ready, update ready

Notes for whoever builds it:
- Play them through `engine.extraOut()` (the bus that reaches the native engine, like the drums and demos),
  never while a song is playing or the guitar is mid-take, and never over the highway during a song.
- Nice touch: render the riff through the tone you have on (`render.js` already plays demo riffs through
  a tone with the Karplus-Strong guitar), so the level-up riff sounds like your rig.
- A Settings › Appearance switch "Riffs for big moments" (on by default?) and a volume; off with Calmer interface?
  Ask the user.
- Keep them short and few: the same riff every time gets old; 2–3 variations per event.
