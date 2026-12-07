// ---- Connecting ----
// Turns a browser or Bluetooth error into a plain reason and what to do. Returns null for "you cancelled".
function explain(e) {
  const n = e && e.name, m = (e && e.message) || "";
  if (n === "NotFoundError" && /cancel/i.test(m)) return null;
  if (n === "WrongDevice") return "That isn't a Crafty. Tap Connect and pick the one named STORZ&BICKEL or Crafty.";
  if (n === "Busy") return "Your Crafty is already being controlled from another tab of this page. Use that tab, or close it and tap Connect here.";
  if (n === "TimeoutError") return "The Crafty didn't answer in time. Press its button once to wake it, keep it close, and tap Connect again.";
  if (n === "NotFoundError" && /adapter|off|not available|unavailable/i.test(m)) return "Bluetooth looks switched off on this phone. Turn it on, then tap Connect.";
  if (n === "NotFoundError") return "No Crafty showed up. Press its button once to wake it, keep it close, and make sure no other phone or app is connected to it.";
  if (n === "SecurityError" || n === "NotAllowedError") return "Bluetooth isn't allowed for this page. In Chrome, tap the icon left of the address, allow Bluetooth (and Nearby devices if your phone asks), then try again.";
  if (n === "NetworkError" || /gatt|connection|disconnected/i.test(m)) return "The Crafty stopped answering. Keep it close and switched on, make sure nothing else is connected to it, then tap Connect.";
  return "Couldn't connect" + (m ? ": " + m.replace(/\.$/, "") : "") + ". Turn the Crafty off and on, then try again.";
}
// Why this browser can't use Bluetooth at all. Shown under the Connect button straight away.
function noBluetoothReason() {
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/.test(ua)) return "iPhones and iPads don't allow Bluetooth in web pages. A browser app made for it, such as Bluefy, can open this page.";
  if (/Firefox|FxiOS/.test(ua)) return "Firefox can't use Bluetooth. Open this page in Chrome instead.";
  if (!window.isSecureContext || /^(file|content):$/.test(location.protocol)) return "Chrome only allows Bluetooth on pages opened from an https:// web address. Open the page from your site instead of a saved file.";
  return "This browser can't use Bluetooth. Open the page in Chrome on Android (not Firefox, and not a viewer inside another app).";
}

// Only one tab may drive the Crafty, so two tabs can't fight over it. Uses the browser's lock service where there is one.
let releaseControl = null;
function takeControl() {
  if (releaseControl) return Promise.resolve(true);
  if (!navigator.locks || !navigator.locks.request) return Promise.resolve(true);
  return new Promise(res => {
    navigator.locks.request("crafty-control", { ifAvailable: true }, lock => {
      if (!lock) { res(false); return; }
      res(true);
      return new Promise(r => { releaseControl = () => { releaseControl = null; r(); }; });
    }).catch(() => res(true));
  });
}
const giveBackControl = () => { if (releaseControl) releaseControl(); };

// Readings outside what a Crafty can report (a glitch, a half-received value) are ignored, so one bad packet can't
// fake a battery drop or a target change.
const SANE = { current: [0, 260], target: [LIM.MIN - 1, LIM.MAX + 1], boost: [0, LIM.BOOST_MAX + 1], battery: [0, 100], led: [0, 100], autoOffSet: [10, 3600], autoOffLeft: [0, 3600] };
const sane = (k, v) => !SANE[k] || (isFinite(v) && v >= SANE[k][0] && v <= SANE[k][1]);
function apply(k, dv) {
  if (!dv || !dv.byteLength) return;
  S.seen[k] = now();
  let v;
  if (k === "current") { v = readCurrent(dv); if (sane(k, v)) S.current = v; }
  else if (k === "target") { v = readTarget(dv); if (sane(k, v) && !tTimer && !dragging) S.target = v; } // never jump under your finger
  else if (k === "boost") { v = readBoost(dv); if (sane(k, v) && !bTimer) S.boost = v; }
  else if (k === "battery") { v = u16(dv); if (sane(k, v)) S.battery = v; }
  else if (k === "led") { v = u16(dv); if (sane(k, v) && !lTimer) S.led = v; }
  else if (k === "autoOffSet") { v = u16(dv); if (sane(k, v)) S.autoOffSet = v; }
  else if (k === "autoOffLeft") { v = u16(dv); if (sane(k, v)) S.autoOffLeft = v; }
  else if (k === "project") S.project = u16(dv);
  else if (k === "status2") S.status2 = u16(dv);
  else if (k === "power") S.power = u16(dv);
  else if (k === "battReg") S.battReg = u16(dv);
  else if (k === "battReg2") S.battReg2 = u16(dv);
  else if (k === "useHours") S.useH = u16(dv);
  else if (k === "useMins") S.useM = u16(dv);
}
// Target first, so the Crafty's °F/°C setting is known before the chamber temperature is read.
const ALL = ["target", "current", "boost", "battery", "led", "project", "status2", "power", "battReg", "battReg2", "useHours", "useMins", "autoOffSet", "autoOffLeft"];
const POLLED = ["project", "status2", "battery", "power", "battReg", "battReg2", "current"];
async function refresh(all) {
  const t = now();
  for (const k of all ? ALL : POLLED) {
    if (!has(k)) continue;
    if (!all && t - (S.seen[k] || 0) < CFG.poll - 500) continue; // the Crafty told us recently, no need to ask
    try { apply(k, await read(k)); } catch (e) { if (!S.connected && !S.connecting) return; }
  }
}
let pollT = null;
function startPolling() {
  clearInterval(pollT);
  pollT = setInterval(async () => { if (!S.connected) return; await refresh(false); render(); }, CFG.poll);
}

// connect() is the Connect button; connect({auto: true}) gets the Crafty back after a dropout, quietly.
async function connect(opts = {}) {
  const auto = !!opts.auto;
  if (S.connecting || S.connected) return S.connected;
  if (!auto) { hideToast(); stopReconnect(); }
  if (!navigator.bluetooth) { fail(noBluetoothReason()); return false; }
  S.connecting = true; S.userDisc = false; render();
  try {
    if (!(await takeControl())) throw ERR("Busy");
    if (!S.device) {
      S.device = await navigator.bluetooth.requestDevice({
        // Named filters catch Crafties by their usual names; the service filter catches any device that offers the
        // Crafty's control service, whatever it's called.
        filters: [{ namePrefix: "STORZ&BICKEL" }, { namePrefix: "Storz&Bickel" }, { namePrefix: "S&B" }, { namePrefix: "CRAFTY" }, { services: [SVC.control] }],
        optionalServices: [SVC.control, SVC.info, SVC.status]
      });
      S.device.addEventListener("gattserverdisconnected", onDisconnect);
    }
    const server = await withTimeout(S.device.gatt.connect(), CFG.connectTimeout);
    // Features come from what this Crafty actually offers, not from its model name. Anything missing is left out
    // and its control is hidden or explained, so an older firmware still gets everything it can do.
    const svcs = {};
    for (const k of Object.keys(SVC)) { try { svcs[k] = await gatt(() => server.getPrimaryService(SVC[k])); } catch (e) {} }
    if (!svcs.control) throw ERR("WrongDevice");
    S.chars = {}; S.seen = {};
    for (const [k, [sv, uuid]] of Object.entries(CH)) {
      if (!svcs[sv]) continue;
      try { S.chars[k] = await gatt(() => svcs[sv].getCharacteristic(uuid)); } catch (e) {}
    }
    if (!has("current") && !has("target")) throw ERR("WrongDevice");
    try { const v = await read("firmware"); if (v) S.fw = text(v); } catch (e) {}
    try { const v = await read("serial"); if (v) S.serial = text(v).slice(0, 8); } catch (e) {}
    try { const v = await read("bleFw"); if (v && v.byteLength) S.bleFw = bleVersion(v); } catch (e) {}
    await refresh(true);
    for (const k of NOTIFY) {
      const c = S.chars[k]; if (!c || c._crafty) continue;
      c._crafty = true; // one listener per characteristic, even after a reconnect hands back the same object
      c.addEventListener("characteristicvaluechanged", ev => { apply(k, ev.target.value); render(); });
      try { await gatt(() => c.startNotifications()); } catch (e) { /* the regular reads cover it */ }
    }
    S.connected = true; S.everConnected = true; S.reconnecting = false;
    startPolling(); keepAwake();
    S.connecting = false; render();
    return true;
  } catch (e) {
    if (e && e.name === "WrongDevice") forgetQuietly(); // so the next tap offers the device list again
    try { S.device && S.device.gatt.connected && S.device.gatt.disconnect(); } catch (x) {}
    S.connecting = false;
    if (!auto) {
      if (!(e && e.name === "Busy")) giveBackControl();
      const w = explain(e); if (w) fail(w);
    }
    render();
    return false;
  }
}
// A dropout you didn't ask for (out of range, phone slept, Crafty switched off) starts a quiet reconnect loop.
function onDisconnect() {
  const was = S.connected;
  S.connected = false; clearInterval(pollT); flushOps();
  clearTimeout(tTimer); tTimer = null; clearTimeout(bTimer); bTimer = null; clearTimeout(lTimer); lTimer = null; // unsent changes are dropped; the Crafty's values are read again on reconnect
  S.heaterBusy = false; S.flagBusy = false;
  if (!was) return;
  if (S.userDisc) { giveBackControl(); releaseWake(); }
  else startReconnect();
  render();
}
function startReconnect() {
  stopReconnect(); S.reconnecting = true;
  let i = 0;
  const attempt = async () => {
    S.retryT = null;
    if (!S.reconnecting) return;
    if (await connect({ auto: true })) { toast("Reconnected.", 2500); return; }
    if (!S.reconnecting) return;
    if (i < CFG.retry.length) { S.retryT = setTimeout(attempt, CFG.retry[i++]); render(); return; }
    S.reconnecting = false; giveBackControl(); releaseWake();
    fail("Lost the Crafty and couldn't get it back. Make sure it's on and close by, then tap Reconnect.");
    render();
  };
  S.retryT = setTimeout(attempt, CFG.retry[i++]);
  render();
}
function stopReconnect() { clearTimeout(S.retryT); S.retryT = null; S.reconnecting = false; }
function disconnect() {
  S.userDisc = true; stopReconnect();
  if (S.connected) { try { S.device && S.device.gatt.disconnect(); } catch (e) {} onDisconnect(); }
  giveBackControl(); releaseWake(); render();
}
function forgetQuietly() {
  if (S.device) S.device.removeEventListener("gattserverdisconnected", onDisconnect);
  S.device = null; S.fw = ""; S.serial = ""; S.bleFw = ""; S.useH = S.useM = null;
}
// "Use a different Crafty": let go of this one, so Connect shows the device list again
function forgetDevice() { disconnect(); forgetQuietly(); S.everConnected = false; closeSettings(); render(); }

// Keep the screen on while connected, the way you'd expect a remote to behave
let wake = null;
async function keepAwake() { try { if (navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch (e) {} }
function releaseWake() { try { wake && wake.release(); } catch (e) {} wake = null; }
// Coming back to the page: keep the screen awake again, and if the phone dropped the Crafty while asleep, get it back.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (S.connected) keepAwake();
  else if (S.device && S.everConnected && !S.userDisc && !S.connecting && !S.reconnecting) startReconnect();
  render();
});
