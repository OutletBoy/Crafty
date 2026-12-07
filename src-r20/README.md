# Crafty Remote source (r20 and later)

r20 is a clean restart with only the basics. The older parts in `src/` (r10 to r19) are kept as they were and are not used here.

The page people use is one file (`crafty-rN.html`), so it opens anywhere: the website, a downloaded copy or the phone's Files app. It is built from the parts in this folder. Edit the parts and rebuild. Never edit a built page by hand.

Only Node is needed. There are no packages to install.

## Build

    node src-r20/build.js          # writes crafty-rN.html next to this folder
    node src-r20/build.js --check  # fails if the built page doesn't match the parts

`N` comes from `VERSION` in `js/00-version.js`. The build refuses to overwrite an existing page unless you pass `--force`.

## What each part does

`page.html` is the outline. A line that reads exactly `@include <file>` is replaced by that file. `@include js/*.js` takes every `.js` file in `js/`, in name order.

- `styles.css`: all the look. Phone first, with large tap targets, a landscape layout, safe-area insets and reduced motion.
- `body.html`: all the markup: header and battery, connect card, ring, temperature controls, heater, Boost, and the Settings sheet.
- `js/`: one script cut into parts. They share one scope and run in name order.
  - `00-version.js`: `VERSION`. It must stay first.
  - `01-protocol.js`: the Crafty's Bluetooth addresses, bits, limits and timings. Only labeled values are listed.
  - `02-store.js`: saved choices (just °F/°C), safe when storage is off or full.
  - `03-state.js`: the live state object `S`.
  - `04-gatt.js`: one queue for all Bluetooth reads and writes, with timeouts, priority writes and an atomic read-modify-write.
  - `05-units.js`: °C/°F and the Crafty's value formats.
  - `06-dom.js`: `$`, `put`, `render`, toasts and buzz.
  - `07-draw.js`: `draw()`, the one place the screen is updated.
  - `08-actions.js`: temperature, heater, Boost, brightness, vibration, charging light and Find, each read back after it is written.
  - `09-connection.js`: connect, notifications, polling, reconnect, one tab in control at a time, and the screen wake lock.
  - `10-ui.js`: button wiring, hold-to-repeat, and the Settings sheet with the phone's Back button.
  - `11-start.js`: start-up. It must stay last.

## Tests

Tests are kept off GitHub. Run `node tests-r20/run-all.js crafty-r20.html`. They use a fake Crafty and a fake page, not a real browser, so the real check is on a phone.
