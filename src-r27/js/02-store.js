// ---- Saved choices ----
// Everything is saved on this phone only. The keys r22 used are unchanged, so units, alert switches, what the bowl
// gauge has learned and the last Crafty all carry over. Blocked or full storage never stops the page: it just doesn't
// remember.
const KEY = {
  unit: "crafty-unit", alert: "crafty-alert", sound: "crafty-alert-sound", device: "crafty-device", bowl: "crafty-bowl", // since r22 or before
  look: "crafty-look", motion: "crafty-motion", mute: "crafty-mute", vol: "crafty-volume", voice: "crafty-voice",
  touch: "crafty-touch-sound", haptic: "crafty-haptics", warn: "crafty-warn", tell: "crafty-bowl-tell", popup: "crafty-popups", lock: "crafty-lock-screen",
  plans: "crafty-plans", log: "crafty-log", batt: "crafty-battery", offOk: "crafty-off-ok",
  ask: "crafty-ask-rating", ghost: "crafty-ghost", care: "crafty-care", jars: "crafty-jars" // since r26
};
// While the demo runs, anything it would teach the app goes to a scratch copy that is thrown away afterwards, so a
// pretend session can't end up in your log, your battery figures or the bowl gauge.
const DEMO_KEYS = [KEY.bowl, KEY.log, KEY.batt, KEY.device, KEY.offOk, KEY.ghost, KEY.care, KEY.jars];
let scratch = null;
const store = {
  get(k) { if (scratch && DEMO_KEYS.includes(k)) return k in scratch ? scratch[k] : null; try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { if (scratch && DEMO_KEYS.includes(k)) { scratch[k] = String(v); return true; } try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { if (scratch && DEMO_KEYS.includes(k)) { delete scratch[k]; return; } try { localStorage.removeItem(k); } catch (e) {} },
  // A switch: on unless it was saved as off (or off unless saved as on)
  flag(k, dflt) { const v = this.get(k); return v === "1" ? true : v === "0" ? false : dflt; }
};
