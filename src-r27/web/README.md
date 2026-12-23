# Crafty Remote

A phone controller page for the Storz & Bickel Crafty+, using Web Bluetooth. Open it in Chrome on Android: https://outletboy.github.io/Crafty/

`app.html` is always the newest build. It installs to the home screen (Chrome's ⋮ menu, Add to Home screen) and opens with no internet after the first visit. `sw.js`, `manifest.webmanifest` and the three `icon-*.png` files are what make that work; they are built from `src-r27/web/`. New versions arrive by themselves: the app fetches one in the background and shows it the next time it opens or is refreshed.

r27 is r26 with small fixes after seeing it live: a new jar no longer starts with the last jar's name, moving a bowl to another jar moves its session along, and the marks on the dial stay on the ring while they move. Its source is in `src-r27/`.

r26 adds four things. One tap after a session (Meh, Good or Wow) teaches it which temperatures you like, and the dial glows there. A ghost of your best session runs along on the dial so you can follow it. A checkup shows heat-up time, battery wear and when it is probably time to clean, once there are enough sessions to say. And a jar shelf fills in the THC % and counts about how many bowls are left. It never changes the temperature by itself: the ghost and the glow only point. Its source is in `src-r26/`.

r25 makes new versions arrive without a tap (r21 to r24 kept showing the old one until you tapped Update, however often you refreshed), shows its version number beside the dial at all times, and keeps Chrome's pull-to-refresh away from the whole page. Its source is in `src-r25/`.

r24 is r23 with one thing fixed: on an Android phone, turning the dial with a finger made Chrome reload the page. Its source is in `src-r24/`.

r23 is an overhaul of the whole page. The main screen fits a phone without scrolling: a dial you can turn, your own ladder of temperature steps, the bowl gauge, Heat or Stop, and Keep going. Every temperature has its own color and its own note, in five looks and four sound styles made in the page. New: a session log with a chart per day and a printable heat print of each session, battery estimates (sessions left, time to full), setting the Crafty's shut-off time (1 to 5 minutes), a full-screen big view, optional pop-ups and lock-screen controls, a demo with a pretend Crafty, and backup to a file. It never changes the temperature by itself, and everything it saves stays on the phone. Its source is in `src-r23/`.

r22 adds a THC-left gauge under the temperature ring: an estimate of how much of the bowl's THC is still in it, and how long until the bowl is done at the temperature you're on. It is worked out from the chamber temperature and the time the heater has been on, which is all the Crafty reports; it cannot see draws. One tap on Bowl's done when a bowl is spent teaches it your pace. THC % and how full the bowl is only set the milligrams shown. It never changes the temperature, and what it learns stays on the phone. Its source is in `src-r22/`.

r21 adds three things to the basics: a ring that counts down to the Crafty's own shut-off with a Keep going button that restarts it, an alert (buzz, chime and a green flash) when it reaches temperature, and the app install. Its source is in `src-r21/`.

r20 is a clean restart with just the basics: connect, temperature, heater, Boost amount, battery, °F/°C, brightness, vibration, charging light, Find my Crafty and device info. Its source is in `src-r20/`. Older builds (r8 to r19) are still here, with their source in `src/`.

## Font credit

r23 to r27 use [National Park](https://github.com/benhoepner/National-Park), licensed under the SIL Open Font License 1.1, cut down to the characters the page needs. The licence is in `src-r27/font/OFL.txt`.

## Strain list credits

The built-in strain list in r17 to r19 is made from:

- [Cannabis Intelligence Database](https://github.com/Shannon-Goddard/ci-strains-pro) by Shannon Goddard, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: cut down to name, effects, flavors and terpenes, free text reduced to a fixed word list, and listings of the same strain merged.
- [Kushy Cannabis Dataset](https://github.com/kushyapp/cannabis-dataset), MIT License, Copyright (c) 2016-present, Kushy. The full licence notice is in the page source.
