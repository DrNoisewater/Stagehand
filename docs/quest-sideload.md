# Could Stagehand be an app on the Quest 3?

Short answer: yes, but it wouldn’t fix anything we can measure today. Keep the page in the headset’s browser. First read two numbers in the headset (below), then decide.

## How it runs today

The headset is not showing a video from the PC. The PC sends it the song’s notes once, then small messages. The headset draws everything itself.

| Job | Where it runs now |
|---|---|
| Drawing the highway, the piano lanes and the menus | Headset (its web browser) |
| Finding your hands and holding the piano’s place | Headset |
| Writing the piano part, splitting stems, the song library | PC |
| Your keys (MIDI) and the guitar, amp and scoring | PC |
| Sound | PC, or sent to the headset’s speakers |

## The three costs, kept apart

| | What it is | How big | Measured? |
|---|---|---|---|
| Drawing | The headset’s picture rate | Aim: a steady 72 to 120 pictures a second | **Not yet**, needs your headset |
| Connection | Your key, through the PC, over Wi-Fi, to its light | About 35 to 65 ms in all (below) | Partly |
| PC work | Making the parts and stems, once a song | Seconds to minutes, before you play | Same in every version |

From your key to its light:

- Inside the PC, to the network: **0.15 ms, 99 in 100 under 0.9 ms** (measured on a test machine, without Wi-Fi).
- The keyboard’s USB and the app’s own steps: 1 to 10 ms (estimate).
- Wi-Fi: 2 to 8 ms on a good 5 GHz link, with odd spikes of 50 ms or more (estimate).
- Waiting for the next picture, then the headset’s own display: 30 to 45 ms (estimate). **No version can avoid this part, an app included.**

So the only part an app could save is the Wi-Fi: a few milliseconds, and the spikes.

## The choices

| | Today: page in the browser | A small Quest app joined to the PC | A full Quest app, no PC |
|---|---|---|---|
| Drawing | Headset | Headset | Headset |
| Making parts and stems | PC | PC | Headset: too slow for stems, so songs must be prepared on a PC first |
| Sound | PC or headset | PC or headset | Headset. No guitar amp: the Rocksmith cable’s sound engine is Windows only |
| Your keys | PC | PC, or a cable into the headset | A cable into the headset |
| Key to light | 35 to 65 ms | 35 to 65 ms (35 to 55 with the cable in the headset) | 35 to 55 ms |
| Work to build | None | Weeks: the VR side written again | Months, and two Stagehands to keep up |
| Updates | By themselves, with the PC | A new install each time | A new install each time |

Things that count against an app:

- **Wrapping today’s page as an app doesn’t work.** Meta’s tools can do that for a website, but the app won’t start unless the headset can check the site’s public web address. Stagehand’s page lives at a private address in your home. Even if it did start, it’s the same browser engine inside, so nothing would be faster.
- Sideloading needs a developer account, developer mode and a cable for the first install.
- A piano can plug straight into the headset (PianoVision does it), but players report it drains the battery, and other developers have had trouble getting it to work.

What an app could do better: hold its picture rate in heavy scenes, start without the certificate warning, and go on through a bad Wi-Fi moment.

## What I’d do

**The smallest change is already made in this version:** while you’re at the piano the headset keeps its Wi-Fi awake, a key’s light is decided in the headset the moment it arrives, and the delay is shown to you.

1. In the headset, open Menu, Place, Piano, and play a few notes. Read “ms from your key to its light” and how much of it is on the way.
2. If the way there is over 15 ms, it’s the Wi-Fi: use the 5 GHz or 6 GHz band, and join the PC to the router by cable. That costs nothing and helps more than an app.
3. If the way is short but the picture stutters, it’s drawing: lighten the scene first.
4. Only if both are fine and it still feels late is an app worth a trial: a tiny one that shows one lane and one key, with the piano plugged into the headset, to compare the two numbers. A few days, before promising more.

**Don’t port it now.**

## Sources

- [Meta: packaging a web app for Quest](https://developers.meta.com/horizon/documentation/web/pwa-packaging/) (the address check, installing by cable, same engine as the browser)
- [Meta: mixed reality in the browser](https://developers.meta.com/horizon/documentation/web/webxr-mixed-reality/) (spots in the room that are kept, eight for each site)
- Meta’s forums: [battery use with a piano plugged in](https://communityforums.atmeta.com/discussions/OtherTroubleshooting/usb-c-power-and-midi/1348824), [trouble getting a piano recognised](https://communityforums.atmeta.com/discussions/dev-quest/how-to-get-quest-to-recognise-midi-input/1070961)

Everything marked “estimate”, and the building times, are judgement, not tests. Nothing here was run on a real Quest.
