// ---- State ----
// What the page knows. Device values stay null until the Crafty reports them, so nothing made-up is ever shown.
const S = {
  device: null, chars: {}, connected: false, connecting: false, reconnecting: false, userDisc: false, everConnected: false, retryT: null,
  current: null, target: null, boost: null, battery: null, led: null, project: 0, status2: null, power: 0, battReg: null, battReg2: 0,
  autoOffSet: null, autoOffLeft: null, useH: null, useM: null, fw: "", serial: "", bleFw: "", devF: false,
  unit: "F", heaterBusy: false, flagBusy: false, seen: {},
  autoOffAt: 0, autoOffTop: 0,          // when the countdown was last reported, and the highest it's been seen
  keepBusy: false, keepOwed: null,      // Keep going in progress; a setting still to be put back after a dropout
  seeking: false, remembered: false,    // getting a remembered Crafty back as the app opens
  demo: false,                          // connected to the pretend Crafty (08l-demo.js)
  offWant: null, offBusy: false,        // a new shut-off time you're choosing, and one being sent
  flashUntil: 0,
  // Your choices, filled in by loadChoices()
  look: "titanium", motion: true, alertOn: true, alertSound: true, warnOn: true, tellOn: true, askOn: true, mute: false, touchSound: true, haptic: true, popup: false, lock: false, vol: 70, voice: "titanium"
};
function loadChoices() {
  const u = store.get(KEY.unit), v = store.get(KEY.vol), voice = store.get(KEY.voice), quiet = !store.flag(KEY.sound, true); // whoever switched r22's chime off starts out quiet
  S.unit = u === "C" ? "C" : "F";
  S.look = store.get(KEY.look) || "titanium"; S.motion = store.flag(KEY.motion, true);
  S.alertOn = store.flag(KEY.alert, true); S.alertSound = !quiet; S.warnOn = store.flag(KEY.warn, true); S.tellOn = store.flag(KEY.tell, true); S.askOn = store.flag(KEY.ask, true);
  S.mute = store.flag(KEY.mute, false); S.touchSound = store.flag(KEY.touch, !quiet); S.haptic = store.flag(KEY.haptic, true);
  S.popup = store.flag(KEY.popup, false); S.lock = store.flag(KEY.lock, false);
  S.vol = v !== null && v !== "" && isFinite(+v) ? clamp(Math.round(+v), 0, 100) : 70; S.voice = voice || "titanium";
}
loadChoices();
let dragging = false; // true while a finger is turning the dial or on the hidden slider
