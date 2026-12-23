// ---- State ----
// What the page knows. Device values stay null until the Crafty reports them, so nothing made-up is ever shown.
const S = {
  device: null, chars: {}, connected: false, connecting: false, reconnecting: false, userDisc: false, everConnected: false, retryT: null,
  current: null, target: null, boost: null, battery: null, led: null, project: 0, status2: null, power: 0, battReg: null, battReg2: 0,
  autoOffSet: null, autoOffLeft: null, useH: null, useM: null, fw: "", serial: "", bleFw: "", devF: false,
  unit: "F", heaterBusy: false, flagBusy: false, seen: {},
  // r21: the shut-off countdown, Keep going, the ready alert and the app shell
  autoOffAt: 0, autoOffTop: 0,          // when the countdown was last reported, and the highest it's been seen
  keepBusy: false, keepOwed: null,      // Keep going in progress; a setting still to be put back after a dropout
  seeking: false, remembered: false,    // getting a remembered Crafty back as the app opens
  alertOn: store.flag(KEY.alert, true), alertSound: store.flag(KEY.sound, true), flashUntil: 0
};
{ const u = store.get(KEY.unit); if (u === "C" || u === "F") S.unit = u; }
let dragging = false; // true while a finger is on the temperature slider
