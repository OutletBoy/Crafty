# Crafty Remote source (r22)

r22 is r21 plus one thing: a gauge that estimates how much THC is left in the bowl and when the bowl is done. r21 (in `src-r21/`) is r20, the basics, plus a countdown to the Crafty's own shut-off with a Keep going button, an alert when it reaches temperature, and installing to the home screen with no-internet use. `src-r21/`, `src-r20/` and the older `src/` (r10 to r19) are kept as they were and are not used here.

## The bowl gauge in one paragraph

The Crafty reports its chamber temperature and whether the heater is on. It does not report draws. So the gauge adds up how long the bowl has spent at each temperature and turns that into "share of THC left" with a model from published lab work: hotter is faster (about 1.26x per 5 °F), and each minute takes a share of what is left. One number is personal, the pace, and it is learned from the Bowl's done tap. THC % and fill only convert the share into milligrams. The gauge never writes to the Crafty and never changes the temperature. `docs/bowl-meter-design.md` (not on GitHub) has the research and its limits. What is an estimate is labeled as one on the page. A Bowl's done tap is judged against the temperature the bowl was really taken to (the hottest level it spent at least 15% of its heated time at), not the setting at the moment of the tap. Below 150 °C (302 °F) nothing is counted and the gauge never calls a bowl done. After a done tap the gauge drops to the done line, or stays where it was if it already read lower.

The page is still one file (`crafty-rN.html`), so it opens anywhere: the website, a downloaded copy or the phone's Files app. On the website it also has a few companions (in `web/`) that make it an app. It is built from the parts in this folder. Edit the parts and rebuild. Never edit a built page or the upload folder by hand.

Only Node is needed. There are no packages to install.

## Build

    node src-r22/build.js          # writes crafty-rN.html and upload-rN/ next to this folder
    node src-r22/build.js --check  # changes nothing; fails if either doesn't match the parts

`N` comes from `VERSION` in `js/00-version.js`. The build refuses to replace a page that is already listed on the site unless you pass `--force`.

`upload-rN/` is exactly the set of files that go in the top folder of the website for this build:

- `app.html`: the newest build under a fixed name. This is the address the installed app opens.
- `crafty-rN.html`: the same bytes, kept under its build number like every earlier build.
- `sw.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`: the app companions, from `web/`.
- `index.html`, `README.md`: the build list and the site's README, from `web/`.
- any earlier `crafty-rN.html` the build list links to that isn't on the website yet (it is missing from `site/`, the copy of what is live). On Dec 15, 2026 that is `crafty-r21.html`.

This folder (`src-r22/`) goes up next to them, and so does `src-r21/` if it isn't up yet. Tests do not.

## What each part does

`page.html` is the outline. A line that reads exactly `@include <file>` is replaced by that file. `@include js/*.js` takes every `.js` file in `js/`, in name order.

- `styles.css`: all the look. Phone first, with large tap targets, a landscape layout, safe-area insets and reduced motion.
- `body.html`: all the markup: header and battery, connect card, the two rings (temperature inside, shut-off countdown outside), Keep going, the Bowl card, temperature controls, heater, Boost, and the Settings and Bowl sheets.
- `js/`: one script cut into parts. They share one scope and run in name order.
  - `00-version.js`: `VERSION`. It must stay first.
  - `01-protocol.js`: the Crafty's Bluetooth addresses, bits, limits and timings. Only labeled values are listed.
  - `02-store.js`: saved choices (°F/°C, ready alert, alert sound, which Crafty was used last, the bowl gauge's notes), safe when storage is off or full.
  - `03-state.js`: the live state object `S`.
  - `04-gatt.js`: one queue for all Bluetooth reads and writes, with timeouts, priority writes and an atomic read-modify-write.
  - `05-units.js`: °C/°F and the Crafty's value formats.
  - `06-dom.js`: `$`, `put`, `render`, toasts (one may carry a button) and buzz. Watchers registered here run on every change, even when the screen isn't being drawn.
  - `07-draw.js`: `draw()`, the one place the screen is updated.
  - `08-actions.js`: temperature, heater, Boost, brightness, vibration, charging light and Find, each read back after it is written.
  - `08a-keep.js`: Keep going. One tap restarts the Crafty's shut-off countdown once: the same temperature is sent again, the countdown is watched, and if it didn't move the setting goes one degree down and straight back. Nothing repeats by itself. Not yet confirmed on a real Crafty.
  - `08b-alert.js`: the ready alert: buzz, a chime made in the page (no sound file) and a green pulse, once per temperature.
  - `08c-bowl-model.js`: the bowl gauge's math, and nothing else: rate by temperature, the done line, pace learned from a list of taps, the estimate. It reads no state and touches no page, so it can be tested as plain numbers.
  - `08d-bowl.js`: the bowl gauge's bookkeeping: adds up heat from what the Crafty reports (and fills in time it didn't see from the shut-off countdown, marked as unseen), decides same bowl or new bowl, the Bowl's done, Still going, New bowl, Undo and Reset buttons, saving, and drawing the card and the Bowl sheet. It only reads from the Crafty.
  - `09-connection.js`: connect, notifications, polling, reconnect after a dropout, one tab in control at a time, and the screen wake lock. Where the browser can hand back a Crafty it already knows (`getDevices`, off by default in Chrome on Android as of December 2026), opening the app connects by itself; everywhere else it waits for Connect.
  - `09a-app.js`: the app side: the Install button, starting `sw.js`, and offering an update that is applied only on a tap.
  - `10-ui.js`: button wiring, hold-to-repeat, and the sheets (Settings, Bowl) with the phone's Back button.
  - `11-start.js`: start-up. It must stay last.

## The app companions (`web/`)

- `manifest.webmanifest`: the name, colours and icons Chrome needs before it offers Install.
- `sw.js`: keeps `app.html`, the manifest and the icons on the phone so the app opens with no internet. It answers for those five files only; the older builds and the build list are untouched. The build writes the build number and the page's SHA-256 into it. It saves `app.html` only if it matches that SHA-256, so a website that serves the new `sw.js` a little before the new page can't get an old page stuck. A new version waits until the page sends `skip-waiting` (the Update button).
- `icon-*.png`: drawn by `tools/make-icons.js` (`node src-r22/tools/make-icons.js`). No image editor or package needed.
- `index.html`, `README.md`: the site's build list and README. Add a line to the list for each new build.

For the next build: copy this folder to `src-rN/`, bump `VERSION`, and add the new build to `web/index.html` and `web/README.md`.

## Tests

Tests are kept off GitHub. Run `node tests-r22/run-all.js crafty-r22.html`. They use a fake Crafty, a fake page and a fake browser cache, not a real browser, so the real check is on a phone.
