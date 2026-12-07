// ---- State ----
// What the page knows. Device values stay null until the Crafty reports them, so nothing made-up is ever shown.
const S = {
  device: null, chars: {}, connected: false, connecting: false, reconnecting: false, userDisc: false, everConnected: false, retryT: null,
  current: null, target: null, boost: null, battery: null, led: null, project: 0, status2: null, power: 0, battReg: null, battReg2: 0,
  autoOffSet: null, autoOffLeft: null, useH: null, useM: null, fw: "", serial: "", bleFw: "", devF: false,
  unit: "F", heaterBusy: false, flagBusy: false, seen: {}
};
{ const u = store.get(KEY.unit); if (u === "C" || u === "F") S.unit = u; }
let dragging = false; // true while a finger is on the temperature slider
