// ---- Alerts ----
// What the app tells you without being asked: it's ready, it's about to shut itself off, it did, the bowl looks done,
// it's charged. Each has its own sound and buzz (06a-sound.js), and a pop-up when another app is on screen (08k-away.js).
//
// Ready fires at the moment the screen flips to Ready, once per temperature:
//   - only after the page has seen it not ready at that temperature, so connecting to a Crafty that's already hot,
//     or turning the temperature down, stays quiet;
//   - a draw that cools the chamber for a moment doesn't set it off again;
//   - a new temperature, Boost or Superboost, or switching the heater off and on, arms it again.
const AL = { key: null, phase: "idle", lastAt: 0, on: false, left: null, warned: 0, armed: null, spent: null, full: null };
function flash() { S.flashUntil = now() + CFG.flash; setTimeout(render, CFG.flash + 50); } // the second render ends it
function readyAlert(test = false) {
  const t = now();
  if (!test) { if (!S.alertOn || t - AL.lastAt < CFG.alertGap) return; AL.lastAt = t; }
  const c = aimC() != null ? aimC() : BM.REF;
  sound("ready", c, test); flash();
  if (!test) popUp(`Ready at ${fmt(c)}°`, "Your Crafty is up to temperature.");
}
// What the Crafty is heating to. A new key means a new thing to wait for.
const alertKey = () => heaterOn() && aimC() != null ? Math.round(aimC() * 10) + (superOn() ? "s" : "") : null;
// Each alert has its own switch in Settings; none of them depends on another's. Charged has none: it can only happen once
// per charge. These run on every change (watchers), so they work with the page in the background too.
function watchReady() {
  if (!S.connected) { if (!S.reconnecting) { AL.key = null; AL.phase = "idle"; } return; } // a short dropout keeps its place
  const key = alertKey();
  if (key !== AL.key) { AL.key = key; AL.phase = key ? "wait" : "idle"; if (key && wantSound()) audio(); }
  if (!key) return;
  const rdy = readyNow();
  if (AL.phase === "wait" && !rdy) AL.phase = "armed";
  else if (AL.phase === "armed" && rdy) { AL.phase = "done"; readyAlert(); }
}
// The shut-off: a heads-up at a minute, a firmer one at 20 seconds, and a last word if it really happens. Each comes
// once per countdown; Keep going, a draw the Crafty notices or a new temperature starts the countdown over and re-arms them.
let endedBy = null; // how the heater last went off: "you" (from the app), "timer" or "button"; the log uses it
function watchShutoff() {
  if (!S.connected) { if (!S.reconnecting) { AL.on = false; AL.left = null; AL.warned = 0; } return; }
  if (S.connecting || !S.seen.project) return;
  const on = heaterOn();
  if (!on) {
    if (AL.on) {
      endedBy = S.heaterBusy === "off" ? "you" : AL.left != null && AL.left <= 5 ? "timer" : "button";
      if (endedBy === "timer" && S.warnOn) { sound("off"); popUp("Your Crafty shut itself off", "Nobody used it for a while. Open the app to heat it again."); }
    }
    AL.on = false; AL.left = null; AL.warned = 0;
    return;
  }
  AL.on = true;
  const left = leftNow(), total = totalOff();
  if (left == null || !total) return;
  if (AL.left == null || left > AL.left + 8) AL.warned = 0;
  AL.left = left;
  if (!S.warnOn || left <= 0) return;
  if (left <= CFG.last && AL.warned < 2) { AL.warned = 2; sound("last"); popUp("20 seconds to shut-off", "Tap to open the app and keep it going."); }
  else if (left <= CFG.soon && AL.warned < 1 && total > CFG.soon + 15) { AL.warned = 1; sound("warn"); popUp("1 minute to shut-off", "Tap to open the app and keep it going."); }
}
// The gauge crossing its done line at this temperature: once per bowl and temperature, and only while it's heating
function watchBowl() {
  if (!liveNow() || !heaterOn() || !B.bowl || B.bowl.done) { return; }
  const aim = bowlAimC(), done = bmNow(B.bowl, BL, B.prefs.fill, aim).done, key = B.bowl.id + ":" + Math.round(aim);
  if (!done) { if (AL.spent !== key) AL.armed = key; return; }
  if (AL.armed !== key || AL.spent === key) return; // never seen un-done at this temperature: no news
  AL.spent = key;
  if (S.tellOn) { sound("bowl"); const up = nextRung(); popUp("The bowl looks done", up != null ? `Done at ${fmt(aim)}°, going by the gauge. Your next step is ${fmt(up)}°.` : "Going by the gauge. Tap to open the app."); }
}
function watchCharge() {
  if (!liveNow() || S.battReg == null) return;
  const f = full(), was = AL.full;
  AL.full = charger() ? f : null;
  if (f && was === false) { sound("full"); popUp("Your Crafty is charged", "The battery is full."); }
}

const flip = (key, field) => on => { S[field] = !!on; store.set(KEY[key], on ? "1" : "0"); if (on) unlockSound(); render(); };
const setAlert = flip("alert", "alertOn"), setSound = flip("sound", "alertSound"), setWarn = flip("warn", "warnOn"), setTell = flip("tell", "tellOn"), setAsk = flip("ask", "askOn");
const setTouch = flip("touch", "touchSound"), setMotion = flip("motion", "motion");
const setHaptic = on => { S.haptic = !!on; store.set(KEY.haptic, on ? "1" : "0"); if (on) buzz(20); render(); };
watchers.push(watchReady, watchShutoff, watchBowl, watchCharge);
