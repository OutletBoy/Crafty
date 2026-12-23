// ---- Ready alert ----
// When the Crafty reaches the temperature it's heating to, the phone buzzes, plays a short chime and the ring pulses
// green. It fires at the moment the screen flips to Ready, once per temperature:
//   - only after the page has seen it not ready at that temperature, so connecting to a Crafty that's already hot,
//     or turning the temperature down, stays quiet;
//   - a draw that cools the chamber for a moment doesn't set it off again;
//   - a new temperature, Boost or Superboost, or switching the heater off and on, arms it again.
// The chime is made here (no sound file) and plays at the phone's media volume, so a muted phone still gets the buzz
// and the flash. Browsers only let a page make sound after a tap; any tap on the page does it.
const A = { key: null, phase: "idle", lastAt: 0, ctx: null };
const AudioCtor = () => typeof AudioContext === "function" ? AudioContext : typeof webkitAudioContext === "function" ? webkitAudioContext : null;
const canChime = () => !!AudioCtor();
function audio() {
  if (A.ctx || !canChime()) return A.ctx;
  try { A.ctx = new (AudioCtor())(); if (A.ctx.addEventListener) A.ctx.addEventListener("statechange", render); } catch (e) { A.ctx = null; }
  return A.ctx;
}
const wantSound = () => S.alertOn && S.alertSound;
// Called on every tap: the browser allows sound from then on. Also wakes the sound back up after the phone slept.
function unlockSound() {
  if (!wantSound()) return;
  const c = audio();
  if (c && c.state !== "running") { try { Promise.resolve(c.resume()).then(render, () => {}); } catch (e) {} }
}
// The chime is wanted but the browser is still waiting for a tap
const soundLocked = () => wantSound() && !!A.ctx && A.ctx.state !== "running";

function chime() {
  const c = audio(); if (!c) return;
  const asked = now();
  const play = () => {
    // Late is worse than never: if the browser only lets the sound through on a tap much later, skip it
    if (c.state !== "running" || now() - asked > 1500) return;
    try {
      const t0 = c.currentTime + 0.02;
      for (const [hz, at] of [[784, 0], [1175, 0.16], [1568, 0.32]]) { // G, D, G: three rising notes
        const o = c.createOscillator(), g = c.createGain();
        o.type = "sine"; o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, t0 + at);
        g.gain.exponentialRampToValueAtTime(0.4, t0 + at + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.6);
        o.connect(g); g.connect(c.destination);
        o.start(t0 + at); o.stop(t0 + at + 0.65);
      }
    } catch (e) {}
  };
  if (c.state === "running") play();
  else { try { Promise.resolve(c.resume()).then(play, () => {}); } catch (e) {} }
}

function readyAlert(test = false) {
  const t = now();
  if (!test) { if (!S.alertOn || t - A.lastAt < CFG.alertGap) return; A.lastAt = t; }
  buzz([180, 90, 180]);
  if (S.alertSound) chime();
  S.flashUntil = t + CFG.flash;
  setTimeout(render, CFG.flash + 50); // ends the flash
}

// What the Crafty is heating to. A new key means a new thing to wait for.
const alertKey = () => heaterOn() && aimC() != null ? Math.round(aimC() * 10) + (superOn() ? "s" : "") : null;
// Runs on every change (a watcher), so it works with the page in the background too.
function watchReady() {
  if (!S.connected) { if (!S.reconnecting) { A.key = null; A.phase = "idle"; } return; } // a short dropout keeps its place
  const key = alertKey();
  if (key !== A.key) { A.key = key; A.phase = key ? "wait" : "idle"; if (key && wantSound()) audio(); }
  if (!key) return;
  const rdy = readyNow();
  if (A.phase === "wait" && !rdy) A.phase = "armed";
  else if (A.phase === "armed" && rdy) { A.phase = "done"; readyAlert(); }
}
watchers.push(watchReady);

function setAlert(on) { S.alertOn = !!on; store.set(KEY.alert, on ? "1" : "0"); if (on) unlockSound(); render(); }
function setSound(on) { S.alertSound = !!on; store.set(KEY.sound, on ? "1" : "0"); if (on) unlockSound(); render(); }
