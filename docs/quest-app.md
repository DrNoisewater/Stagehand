# The Quest app

What it is, why it's built this way, and what to know before changing it. (It replaces an older note that advised against an app: that note looked at speed only. What the user wanted is not walking to the computer, and an app does that.)

## What it does

Opens straight into VR, finds Stagehand on the computer by itself over Wi-Fi, and shows one card, “Open Stagehand on your computer”, until it's there. If Stagehand closes, the card comes back, and so does the song when it opens again. The computer still does the songs, the parts, the guitar, the scoring and (if you like) the sound. The headset draws.

## How it's made

- **The same VR code as the browser page** (`src/companion/`), so there is one of everything. `quest.js` takes the place of `app.js`, the page.
- **webxr-to-native** (MIT, github.com/Srile/webxr-to-native, one exact commit in `quest/build.sh`) runs it without a browser. It is young and made by others: a newer commit is a change to test on a headset.
- **`quest/www/boot.js`** picks the newest copy of the code: the packed one, or one the computer sent. It stays as installed, so what it hands to `quest.js` must never change shape.

Not chosen: Meta's packaged web pages (they need a public website and can't reach a computer at home), and writing it all again as a native program (two of everything).

## What the app doesn't have

| Missing | What we do |
|---|---|
| Web pages: nothing in HTML or CSS shows | Everything is drawn in the scene (`menu.js`, `vr.js`) |
| Audio worklets | `Ahead` in `headaudio.js` lays the song out 0.1 s ahead |
| Lettering that comes in every weight in one file | Three plain files in `quest/fonts/` (500, 700, 800), made from the app's own Archivo |
| Scripts with an address of their own (when the computer sent them) | No `import.meta.url` in code the app runs |
| Plain web requests to the computer | Everything goes over the one link; long messages in pieces (`link.js`) |

## The link

`ws://<computer>:7787/app`, from the home network or the cable only. It isn't encrypted, so the key is never sent after the first time: each side proves it has it (`handshake.js`, `_appHello` in `companion.js`). VR code from the computer is signed with it too.

The first time: by the cable, the app is let in without a code for ten minutes after Stagehand has put it on. Any other way it shows a keypad for the code in Settings.

## Coming along with a newer Stagehand

The app is put on once; after that the computer hands it the newer VR code (`_sendCode` in `companion.js`, `newer` in `quest.js`), and never without a word when it doesn't work out.

| When it comes | What happens |
|---|---|
| At the start, before a picture | It's waited for (8 s at most, once the computer has answered) and run straight away |
| Later (Stagehand opened or updated after the app) | In place: “Getting the newest Stagehand”, the session ends, `stage.dispose()`, the new copy starts on the same canvas. Only when nothing has played for 15 s |
| It gets no picture out for 5 s (3 s if it never drew one and it is known why), or never starts | `start()` fails, so `boot.js` goes back to the packed copy, in place. The reason goes to Stagehand's log |
| It drew once and later stops | The same |

- **`pictures.js`** keeps the watch. Time only counts while a VR session shows: a slow start, a headset asleep or no VR at all is nobody's fault. `boot.fine()` is called for those too, so three such starts don't count against a good copy.
- **In place is sound**: the engine ends a session by dropping its swapchain and keeps the OpenXR session; the next one makes a new swapchain, on the same GL context. three.js expects the context as new, so `dispose()` puts it back (its own `resetState`, and the two `UNPACK_` switches that leaves out). Nothing frees textures by itself there: `dispose()` has to.
- **`start()` stays pending** as long as a copy from the computer runs. That's how it can still fail later on.
- **Settings › Quest headset** says how each headset's app stands, or stood when it was last there (`_copyOf` in `companion.js`). The app says which copy it runs when it says hello. Copies from 4.64 to 4.66.1 don't: they ask for the newer files at every connection, unless those are the ones that failed there. Those old copies can't go over in place either: the app has to be opened again.
- **Try it again** sends the same files under a new name, as `boot.js` never takes a name that failed.
- Check it with an old app: `test/e2e/quest-update.js`.

**When you change what's packed in the app** (`quest/www`, `quest/host.json`, `quest/build.sh`, or the fonts, sounds and
pictures it carries), raise `SHELL` in `services/vrcode.js`; raise `NEEDS_SHELL` too if the old app can't do without it.
Only then does Settings ask for the app to be installed again.

## Building and putting it on

- GitHub builds it: `quest.yml` on a pull request that touches `quest/`, by hand, and for every release. It can't be built in a cloud session without letting `dl.google.com` in.
- Settings › Quest headset › Put it on my Quest downloads `Stagehand-Quest.apk` of this very version from the release, so a release needs its quarter of an hour before that works.
- It needs a cable once, and developer mode (a free Meta developer account).
- Each build is signed with a key of its own. Putting on a newer one takes the old one off first; what the headset kept (the piano's place, your layout) goes with it.
