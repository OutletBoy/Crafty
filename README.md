# Crafty Remote

A phone controller page for the Storz & Bickel Crafty+, using Web Bluetooth. Open it in Chrome on Android: https://outletboy.github.io/Crafty/

`app.html` is always the newest build. It installs to the home screen (Chrome's ⋮ menu, Add to Home screen) and opens with no internet after the first visit. `sw.js`, `manifest.webmanifest` and the three `icon-*.png` files are what make that work; they are built from `src-r22/web/`.

r22 adds a THC-left gauge under the temperature ring: an estimate of how much of the bowl's THC is still in it, and how long until the bowl is done at the temperature you're on. It is worked out from the chamber temperature and the time the heater has been on, which is all the Crafty reports; it cannot see draws. One tap on Bowl's done when a bowl is spent teaches it your pace. THC % and how full the bowl is only set the milligrams shown. It never changes the temperature, and what it learns stays on the phone. Its source is in `src-r22/`.

r21 adds three things to the basics: a ring that counts down to the Crafty's own shut-off with a Keep going button that restarts it, an alert (buzz, chime and a green flash) when it reaches temperature, and the app install. Its source is in `src-r21/`.

r20 is a clean restart with just the basics: connect, temperature, heater, Boost amount, battery, °F/°C, brightness, vibration, charging light, Find my Crafty and device info. Its source is in `src-r20/`. Older builds (r8 to r19) are still here, with their source in `src/`.

## Strain list credits

The built-in strain list in r17 to r19 is made from:

- [Cannabis Intelligence Database](https://github.com/Shannon-Goddard/ci-strains-pro) by Shannon Goddard, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: cut down to name, effects, flavors and terpenes, free text reduced to a fixed word list, and listings of the same strain merged.
- [Kushy Cannabis Dataset](https://github.com/kushyapp/cannabis-dataset), MIT License, Copyright (c) 2016-present, Kushy. The full licence notice is in the page source.
