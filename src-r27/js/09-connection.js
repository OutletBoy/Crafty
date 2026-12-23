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
  else if (k === "autoOffLeft") { v = u16(dv); if (sane(k, v)) { S.autoOffLeft = v; S.autoOffAt = now(); if (v > S.autoOffTop) S.autoOffTop = v; } }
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
// The countdown is asked for too when the Crafty has gone quiet about it, so it can't drift far while heating
const POLLED = ["project", "status2", "battery", "power", "battReg", "battReg2", "current", "autoOffLeft"];
async function refresh(all) {
  const t = now();
  for (const k of all ? ALL : POLLED) {
    if (!has(k)) continue;
    if (!all && t - (S.seen[k] || 0) < CFG.poll - 500) continue; // the Crafty told us recently, no need to ask
    try { apply(k, await read(k)); } catch (e) { if (!S.connected && !S.connecting) return; }
  }
}
let pollT = null, tickT = null;
function startPolling() {
  stopPolling();
  pollT = setInterval(async () => { if (!S.connected) return; await refresh(false); render(); }, CFG.poll);
  tickT = setInterval(() => { if (S.connected && heaterOn()) render(); }, 1000); // the countdown moves every second
}
function stopPolling() { clearInterval(pollT); clearInterval(tickT); pollT = tickT = null; }

// connect() is the Connect button; connect({auto: true}) gets the Crafty back after a dropout, quietly.
async function connect(opts = {}) {
  const auto = !!opts.auto;
  if (S.connecting || S.connected) return S.connected;
  if (!auto) { hideToast(); stopReconnect(); }
  if (!navigator.bluetooth && !S.demo) { fail(noBluetoothReason()); return false; }
  S.connecting = true; S.userDisc = false; render();
  try {
    if (!S.demo && !(await takeControl())) throw ERR("Busy");
    if (!S.device) {
      adopt(await navigator.bluetooth.requestDevice({
        // Named filters catch Crafties by their usual names; the service filter catches any device that offers the
        // Crafty's control service, whatever it's called.
        filters: [{ namePrefix: "STORZ&BICKEL" }, { namePrefix: "Storz&Bickel" }, { namePrefix: "S&B" }, { namePrefix: "CRAFTY" }, { services: [SVC.control] }],
        optionalServices: [SVC.control, SVC.info, SVC.status]
      }));
    }
    if (S.remembered) await nearby(S.device, CFG.seekWait);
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
    try { await keepRepay(); } catch (e) {} // a setting left one degree down by a dropout during Keep going goes back
    for (const k of NOTIFY) {
      const c = S.chars[k]; if (!c || c._crafty) continue;
      c._crafty = true; // one listener per characteristic, even after a reconnect hands back the same object
      c.addEventListener("characteristicvaluechanged", ev => { apply(k, ev.target.value); render(); });
      try { await gatt(() => c.startNotifications()); } catch (e) { /* the regular reads cover it */ }
    }
    S.connected = true; S.everConnected = true; S.reconnecting = false; S.seeking = false; S.remembered = false;
    if (S.device.id) store.set(KEY.device, S.device.id); // the browser's own name for it, for seekRemembered()
    startPolling(); keepAwake();
    S.connecting = false; S.offWant = null; render();
    if (!auto && !S.demo) sound("hello");
    return true;
  } catch (e) {
    // So the next tap offers the device list again: not a Crafty, or a remembered one that a tap couldn't reach
    if ((e && e.name === "WrongDevice") || (S.remembered && !auto)) forgetQuietly();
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
  S.connected = false; stopPolling(); flushOps();
  clearTimeout(tTimer); tTimer = null; clearTimeout(bTimer); bTimer = null; clearTimeout(lTimer); lTimer = null; // unsent changes are dropped; the Crafty's values are read again on reconnect
  S.heaterBusy = false; S.flagBusy = false; S.keepBusy = false; S.offBusy = false; S.offWant = null;
  if (!was) return;
  if (S.userDisc) { giveBackControl(); releaseWake(); }
  else { sound("bye"); startReconnect(); }
  render();
}
// seek: the quiet version used when the app opens with a remembered Crafty. A few quick tries, no error if it isn't
// around; the Connect button is there the whole time.
function startReconnect(o = {}) {
  stopReconnect(); S.reconnecting = true; S.seeking = !!o.seek;
  const waits = o.seek ? CFG.seek : CFG.retry;
  let i = 0;
  const attempt = async () => {
    S.retryT = null;
    if (!S.reconnecting) return;
    if (await connect({ auto: true })) { if (!o.seek) toast("Reconnected.", 2500); return; }
    if (!S.reconnecting) return;
    if (i < waits.length) { S.retryT = setTimeout(attempt, waits[i++]); render(); return; }
    S.reconnecting = false; S.seeking = false; giveBackControl(); releaseWake();
    if (!o.seek) fail("Lost the Crafty and couldn't get it back. Make sure it's on and close by, then tap Reconnect.");
    render();
  };
  S.retryT = setTimeout(attempt, waits[i++]);
  render();
}
function stopReconnect() { clearTimeout(S.retryT); S.retryT = null; S.reconnecting = false; S.seeking = false; }

function adopt(dev) { S.device = dev; dev.addEventListener("gattserverdisconnected", onDisconnect); }
// Opening the app: Chrome normally wants a tap on Connect and a pick from its list every time a page is opened. Where
// the browser can hand back a Crafty you've already allowed (getDevices, still an optional Chrome feature in late
// 2026), the app asks for it and connects by itself. Where it can't, nothing happens here and Connect works as usual.
async function seekRemembered() {
  const bt = navigator.bluetooth;
  if (!bt || typeof bt.getDevices !== "function" || S.device) return false;
  let list = [];
  try { list = await bt.getDevices(); } catch (e) { return false; }
  if (S.device || S.connected || S.connecting || !list || !list.length) return false; // Connect was tapped meanwhile, or nothing is remembered
  const id = store.get(KEY.device);
  const dev = (id && list.find(d => d.id === id)) || (list.length === 1 ? list[0] : null);
  if (!dev) return false;
  adopt(dev); S.remembered = true;
  startReconnect({ seek: true });
  return true;
}
// A remembered Crafty may have to be heard nearby before the phone will connect to it. Where the browser can listen,
// wait for that, briefly; the connect is tried either way.
function nearby(dev, ms) {
  if (typeof dev.watchAdvertisements !== "function" || typeof AbortController !== "function") return Promise.resolve();
  return new Promise(res => {
    const ac = new AbortController(); let t = null, over = false;
    const done = () => { if (over) return; over = true; clearTimeout(t); dev.removeEventListener("advertisementreceived", done); try { ac.abort(); } catch (e) {} res(); };
    dev.addEventListener("advertisementreceived", done);
    t = setTimeout(done, ms);
    try { Promise.resolve(dev.watchAdvertisements({ signal: ac.signal })).catch(() => {}); } catch (e) { done(); }
  });
}
function disconnect() {
  S.userDisc = true; stopReconnect();
  if (S.connected) { try { S.device && S.device.gatt.disconnect(); } catch (e) {} onDisconnect(); }
  giveBackControl(); releaseWake(); render();
}
function forgetQuietly() {
  if (S.device) S.device.removeEventListener("gattserverdisconnected", onDisconnect);
  S.device = null; S.remembered = false; S.keepOwed = null; S.fw = ""; S.serial = ""; S.bleFw = ""; S.useH = S.useM = null;
  S.autoOffLeft = S.autoOffSet = null; S.autoOffTop = 0;
}
// "Use a different Crafty": let go of this one for good, so Connect shows the device list again
function forgetDevice() {
  const dev = S.device;
  disconnect(); forgetQuietly(); S.everConnected = false; store.del(KEY.device);
  try { if (dev && typeof dev.forget === "function") Promise.resolve(dev.forget()).catch(() => {}); } catch (e) {} // where the browser remembers it, un-remember it
  closeSettings(); render();
}

// Keep the screen on while connected, the way you'd expect a remote to behave
let wake = null;
async function keepAwake() { try { if (navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch (e) {} }
function releaseWake() { try { wake && wake.release(); } catch (e) {} wake = null; }
// Coming back to the page: keep the screen awake again, and if the phone dropped the Crafty while asleep, get it back.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (restartIfFree()) return;
  checkForUpdate();
  if (S.connected) keepAwake();
  else if (S.device && !S.userDisc && !S.connecting && !S.reconnecting) {
    if (S.everConnected) startReconnect();
    else if (S.remembered) startReconnect({ seek: true });
  }
  render();
});
