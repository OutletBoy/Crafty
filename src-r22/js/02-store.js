// ---- Saved choices ----
// A few choices are saved, on this phone only: °F/°C (the same key older builds used, so it carries over), the ready
// alert switches, the browser's own name for your Crafty so the app can ask for it again, and the bowl gauge's
// notes (your THC %, fill, the bowl in progress and what it has learned; see 08d-bowl.js).
// Blocked or full storage never stops the page: it just doesn't remember.
const KEY = { unit: "crafty-unit", alert: "crafty-alert", sound: "crafty-alert-sound", device: "crafty-device", bowl: "crafty-bowl" };
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  // A switch: on unless it was saved as off (or off unless saved as on)
  flag(k, dflt) { const v = this.get(k); return v === "1" ? true : v === "0" ? false : dflt; }
};
