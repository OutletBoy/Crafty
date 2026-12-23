# Crafty Remote source (r27)

r27 is r26 (`src-r26/`) with small fixes after seeing it live. r26 is r25 (`src-r25/`) with four things added, each in a file of its own: ratings and the sweet spot, the ghost session, the Crafty checkup and the jar shelf (see What r26 adds). Everything r25 saved carries over as it is. r25 is r24 with updates that arrive by themselves (see Updates), the version number always on screen, and a second lock against pull-to-refresh (see Fingers). r24 was r23 with the dial fixed for fingers. r23 was a full overhaul of r22: a new layout and look, a sound set, and a batch of new features. The parts that talk to the Crafty (`01-protocol.js`, `04-gatt.js`, `08-actions.js`, `08a-keep.js`, `09-connection.js`) and the bowl gauge's math (`08c-bowl-model.js`) carry over from r22. `src-r26/`, `src-r25/`, `src-r24/`, `src-r23/`, `src-r22/`, `src-r21/`, `src-r20/` and the older `src/` (r10 to r19) are kept as they were and are not used here.

Rules the page keeps:

- It never changes the temperature by itself. Every temperature change comes from a tap or a turn of the dial.
- It never turns the heater on without a tap on Heat, on screen.
- Everything it saves stays on the phone. The page loads nothing and sends nothing.
- What is measured and what is an estimate are labeled as such on screen. Until there is enough to go on, it says so and claims nothing.
- Strain names stay on the phone: not in the page, the log's entries or the pictures it saves. A backup file does hold them, and the page says so.

The page is one file (`crafty-rN.html`), so it opens anywhere: the website, a downloaded copy or the phone's Files app. On the website it also has a few companions (in `web/`) that make it an app. It is built from the parts in this folder. Edit the parts and rebuild. Never edit a built page or the upload folder by hand.

Only Node is needed. There are no packages to install.

## Build

    node src-r27/build.js          # writes crafty-rN.html and upload-rN/ next to this folder
    node src-r27/build.js --check  # changes nothing; fails if either doesn't match the parts

`N` comes from `VERSION` in `js/00-version.js`. `--check` compares pictures by their picture data, because storage in between may add a stamp to a PNG. The build refuses to replace a page that is already listed on the site unless you pass `--force`.

`upload-rN/` is exactly the set of files that go in the top folder of the website for this build:

- `app.html`: the newest build under a fixed name. This is the address the installed app opens.
- `crafty-rN.html`: the same bytes, kept under its build number like every earlier build.
- `sw.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`: the app companions, from `web/`.
- `index.html`, `README.md`: the build list and the site's README, from `web/`.
- any earlier `crafty-rN.html` the build list links to that isn't on the website yet (it is missing from `site/`, the copy of what is live).

This folder (`src-r27/`) goes up next to them. Tests do not.

## The design

One idea runs through it: heat colors. Hot titanium takes on colors in a fixed order as it heats, so here every temperature has its own color and its own note, and both are the same wherever that temperature appears. `js/05a-color.js` holds the color ramps, one per look; `js/06a-sound.js` maps temperature to a note. `styles.css` holds everything else about a look (backgrounds, text) under `[data-look]`.

The main screen never scrolls on a phone. `--d` in `styles.css` is the size of the dial, worked out from the screen's height and width, and everything around it has a fixed place. If you add something to the main screen, something else has to move to a sheet.

Contrast: `--on` in each look is the text color used on top of a heat color. The tests check it against every whole degree of every ramp.

## Fingers

Chrome on Android takes a sliding finger for a scroll unless the page says otherwise. It then sends `pointercancel`, and a pull down at the top reloads the page, which also drops the Crafty. r23 had this wrong in two ways that a mouse and the older tests couldn't show. What holds now, and what to keep in mind when adding anything a finger drags:

- `touch-action` only counts on elements that have a box. Chrome skips it on inline elements, and the shapes inside an `<svg>` are inline. Put it on the `<svg>` itself or on an HTML element.
- `overscroll-behavior` must be on `html`. Chrome used to take it from `body`; the change to `html` only was announced for version 140.
- The dial also has a `touchmove` listener that isn't passive and calls `preventDefault` while a turn is going on.
- `js/09b-pull.js` listens to every finger on the page and answers a pull down that has nothing above to scroll to, so Chrome never gets it, whatever the styles say. Two independent locks for every spot: the styles, and this.
- In a page that scrolls, the hold-to-repeat buttons wait until you let go (or have held for a moment), so starting a scroll on one never changes a setting.

`tests-r27/touch.test.js` plays Chrome's rules back with a pretend finger. Only a phone can prove it.

## What r26 adds

- **Ratings and the sweet spot** (`08o-sweet.js`). After a session of a minute or more, the row under the dial asks Meh, Good or Wow. What counts is the time at each *setting* once the Crafty was hot, not the chamber's reading, which sags with every draw. Each rating is spread a few degrees either way, newer ones count a little more, and nothing is claimed before three rated sessions or when nothing beat Meh. The dial glows where the result is best. It only points.
- **Ghost session** (`08p-ghost.js`). The newest Wow (or Good, or one you pick) is replayed on a clock of heat time: it starts when the Crafty first reaches its temperature and stands still while the heater is off. A pale marker shows its setting now, and one button takes you there. It never moves yours. The score is the share of that time your setting was the same, which is measured.
- **Crafty checkup** (`08q-care.js`). One small row per session, kept apart from the log so it outlives the log's 300. Heat-up time counts only from a cold start seen from start to finish, off a battery that isn't nearly empty. Battery is percent used per minute, evened out for heat. It compares the first eight with the last eight sessions, and only when they are two weeks apart. The Crafty has no sensor for dirt, so the cleaning hint is a count of sessions and says so.
- **Jar shelf** (`08r-jars.js`). Each bowl heated for 30 seconds or more takes one bowl's worth (fill x full bowl) out of the jar in use. Undoing a new bowl, changing the fill or picking another jar puts it back first. Strains saved by r15 to r19 can be copied over with one tap; that old entry is only ever read.

The row under the dial has one place and three uses: the rating question, the ghost, or the steps, in that order.

A session in the log has three new fields, all optional: `r` (0 skipped, 1 Meh, 2 Good, 3 Wow), `j` (the jar's number) and `gh` (which ghost, and the score). r25 ignores them.

## Updates

Up to r24 a new version was downloaded and then waited for a tap on Update. A service worker that waits keeps answering with the old page on every refresh, so a phone could stay on an old build for good. Since r25:

- `sw.js` saves the new version, checks it, and only then takes over (`skipWaiting` after `save()`). A failed or half-finished download changes nothing. This also moves phones that are still on r21 to r24: the next refresh after they open the app is the new version.
- The page that's open is never touched by that. If nothing is going on it restarts itself (`free()` in `js/09a-app.js` says what counts as something), at most once in five minutes. Otherwise it shows Update, and in a session only Settings mentions it.
- `sw.js` refuses to replace a newer build with an older one. So never lower the number: to go back to an older page, give it a new, higher one. And never upload different pages under the same number.

## What each part does

`page.html` is the outline. A line that reads exactly `@include <file>` is replaced by that file. `@include js/*.js` takes every `.js` file in `js/`, in name order. `@@FONT@@` in the styles is replaced by `font/national-park-subset.woff2` as text.

- `styles.css`: all the look. Phone first, large tap targets, a sideways layout, safe-area insets, reduced motion.
- `body.html`: all the markup: the main screen, the big view, and the sheets (Steps, Bowl, one jar, Log, one session, sweet spot, ghost, checkup, Settings).
- `font/`: National Park, cut down to the characters used, with its licence.
- `js/`: one script cut into parts. They share one scope and run in name order.
  - `00-version.js`: `VERSION`. It must stay first.
  - `01-protocol.js`: the Crafty's Bluetooth addresses, bits, limits and timings. Only labeled values are listed.
  - `02-store.js`: saved choices, safe when storage is off or full. The keys r22 used are unchanged. During the demo everything is saved to a throwaway copy.
  - `03-state.js`: the live state object `S`.
  - `04-gatt.js`: one queue for all Bluetooth reads and writes, with timeouts, priority writes and an atomic read-modify-write.
  - `05-units.js`: °C/°F and the Crafty's value formats.
  - `05a-color.js`: the looks and the heat colors.
  - `05b-dial.js`: the dial's shape, drawing and turning. Turning is relative: where you put your finger doesn't matter, only how far it goes round.
  - `06-dom.js`: `$`, `put`, `render`, toasts and buzz. Watchers registered here run on every change, even when the screen isn't being drawn.
  - `06a-sound.js`: the sounds, worked out sample by sample in the page (no sound files), and the buzz that goes with each.
  - `07-draw.js`: `draw()`, the one place the main screen and Settings are updated.
  - `08-actions.js`: temperature, heater, Boost, brightness, vibration, charging light and Find, each read back after it is written.
  - `08a-keep.js`: Keep going. One tap restarts the Crafty's shut-off countdown once. Not yet confirmed on a real Crafty.
  - `08b-alert.js`: what the app tells you unasked: ready, about to shut off, shut off, bowl looks done, charged.
  - `08c-bowl-model.js`: the bowl gauge's math, and nothing else.
  - `08d-bowl.js`: the bowl gauge's bookkeeping and its card and sheet. It only reads from the Crafty.
  - `08e-shutoff.js`: the shut-off time setting. See below.
  - `08f-steps.js`: your ladder of temperatures. A step changes the temperature only when tapped; the app points at the next one when the bowl looks done, and that is all it does.
  - `08g-log.js`: the session log: one entry per time the heater was on, the day chart, one session's page, the ribbon under the bowl.
  - `08h-battery.js`: battery estimates, worked out from the log and from watching it charge.
  - `08i-glance.js`: the big view.
  - `08j-print.js`: a session drawn as a heat print, and saving it as a picture.
  - `08k-away.js`: pop-ups and lock-screen controls, both off until switched on. The lock-screen controls can never start the heater.
  - `08l-demo.js`: a pretend Crafty that talks to the rest of the app exactly like a real one, for trying the app without the device.
  - `08m-backup.js`: everything saved, to one file and back.
  - `08n-vapor.js`: the drifting vapor behind the dial. It stops when the heater is off, the page is hidden or motion is reduced.
  - `08o-sweet.js`, `08p-ghost.js`, `08q-care.js`, `08r-jars.js`: see What r26 adds.
  - `09-connection.js`: connect, notifications, polling, reconnect after a dropout, one tab in control at a time, and the screen wake lock.
  - `09a-app.js`: the app side: the Install button, starting `sw.js`, and what happens when a newer version arrives.
  - `09b-pull.js`: keeps Chrome's pull-to-refresh away.
  - `10-ui.js`: button wiring, hold-to-repeat, and the sheets with the phone's Back button.
  - `11-start.js`: start-up. It must stay last.

## Setting the shut-off time

The Crafty keeps its own shut-off time in seconds. Two open-source projects that talk to it write it like this: an unlock code (815) to one address, then straight away the new time to another. The page does exactly that and nothing more, only after a tap on Set, and then reads the time back and shows what the Crafty really says. It offers 1 to 5 minutes, which is the range Storz & Bickel's own app gives. It asks each time, and says it hasn't been tried on this Crafty until it has worked once. Not yet confirmed on a real Crafty.

## The app companions (`web/`)

- `manifest.webmanifest`: the name, colours and icons Chrome needs before it offers Install.
- `sw.js`: keeps `app.html`, the manifest and the icons on the phone so the app opens with no internet. It answers for those five files only; the older builds and the build list are untouched. The build writes the build number and the page's SHA-256 into it. It saves `app.html` only if it matches that SHA-256, so a website that serves the new `sw.js` a little before the new page can't get an old page stuck. A new version takes over by itself once it is saved: see Updates. A tap on a pop-up alert brings the app back.
- `icon-*.png`: drawn by `tools/make-icons.js` (`node src-r27/tools/make-icons.js`) from the Titanium look's own colors. No image editor or package needed.
- `index.html`, `README.md`: the site's build list and README. Add a line to the list for each new build.

For the next build: copy this folder to `src-rN/`, bump `VERSION`, and add the new build to `web/index.html` and `web/README.md`.

## Tests

Tests are kept off GitHub. Run `node tests-r27/run-all.js crafty-r27.html`. They use a fake Crafty and a fake page, not a real browser, so the real check is on a phone.
