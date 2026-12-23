// ---- When the app isn't on screen ----
// Chrome on Android pauses a page about a minute after you leave it or the screen goes off (Chrome 139 and newer), and
// a paused page can't chime. Two ways around that, both off until you switch them on:
//
// 1. Pop-up alerts: the phone's own notifications, shown only while another app is on screen.
// 2. Lock-screen controls (experimental): while it heats, the page plays a track too quiet to hear, which makes Android
//    treat it like a music player. That keeps the page awake and puts it where music controls go: the title is the
//    temperature, the progress bar is the shut-off countdown, Previous starts the countdown over (like starting a song
//    over), Next is your next step up, and Pause stops heating. It can never start the heater. The cost: Android gives
//    sound to one app at a time, so other music pauses.
// Not yet seen working on a real phone. The app measures it: after the screen has been off it says how long readings
// kept coming (watchAway), so one try gives the answer.
const canPop = () => typeof Notification === "function" && !!navigator.serviceWorker;
function popUp(title, body) {
  if (!S.popup || !canPop() || Notification.permission !== "granted" || document.visibilityState === "visible" || !APP.reg || !APP.reg.showNotification) return;
  try { Promise.resolve(APP.reg.showNotification(title, { body, tag: "crafty", renotify: true, icon: "icon-192.png" })).catch(() => {}); } catch (e) {}
}
async function setPopup(on) {
  if (!on) { S.popup = false; store.set(KEY.popup, "0"); render(); return; }
  let ok = canPop() ? Notification.permission : "denied";
  if (ok === "default") { try { ok = await Notification.requestPermission(); } catch (e) { ok = "denied"; } }
  S.popup = ok === "granted"; store.set(KEY.popup, S.popup ? "1" : "0"); render();
  if (!S.popup) toast(canPop() ? "Notifications are blocked for this site. Allow them in Chrome's site settings, then switch this on again." : "Pop-ups need the app opened from your site in Chrome.", 7000);
}
function popClear() { try { if (APP.reg && APP.reg.getNotifications) Promise.resolve(APP.reg.getNotifications({ tag: "crafty" })).then(l => l.forEach(n => n.close()), () => {}); } catch (e) {} }

const LK = { el: null, want: false, meta: "", metaAt: 0, hid: null, last: null };
const canLock = () => "mediaSession" in navigator && typeof Audio === "function" && typeof URL.createObjectURL === "function";
// A 12-second loop: a 40 Hz tone at about -58 dB. True silence could be treated as "not playing"; this can't be heard on a phone.
function lockTrack() {
  const rate = 8000, n = rate * 12, b = new ArrayBuffer(44 + n * 2), d = new DataView(b), str = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); d.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, rate, true); d.setUint32(28, rate * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, "data"); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.round(41 * Math.sin(2 * Math.PI * 40 * i / rate)), true);
  return new Blob([b], { type: "audio/wav" });
}
const LOCK_ACTIONS = {
  previoustrack: () => keepGoing(),
  nexttrack: () => { const up = ghostAsks() ?? nextRung(); if (up != null) stepTo(up); }, // to the ghost first, if one is waiting for you
  pause: () => { if (heaterOn()) toggleHeater(); },
  stop: () => { if (heaterOn()) toggleHeater(); },
  play: () => { lockStart(); if (heaterOn()) keepGoing(); } // after a call or a headset paused the track. Never starts the heater
};
function lockStart() {
  if (!S.lock || !canLock() || !liveNow() || !heaterOn()) return;
  try {
    if (!LK.el) { LK.el = new Audio(URL.createObjectURL(lockTrack())); LK.el.loop = true; }
    if (!LK.want) for (const k in LOCK_ACTIONS) { try { navigator.mediaSession.setActionHandler(k, LOCK_ACTIONS[k]); } catch (e) {} }
    LK.want = true; LK.meta = "";
    if (LK.el.paused !== false) Promise.resolve(LK.el.play()).then(render, () => {}); // needs a tap; the tap that starts the heater is one
  } catch (e) {}
}
function lockStop() {
  if (!LK.want) return;
  LK.want = false; LK.meta = "";
  try { LK.el.pause(); navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = "none"; for (const k in LOCK_ACTIONS) { try { navigator.mediaSession.setActionHandler(k, null); } catch (e) {} } } catch (e) {}
}
function lockWatch() {
  if (!LK.want) return;
  if (!S.lock || !liveNow() || !heaterOn()) { if (!S.reconnecting) lockStop(); return; }
  const t = now(); if (t - LK.metaAt < 4000 && LK.meta) return; // the phone redraws its card each time, so not on every reading
  const st = stateNow(), left = leftNow(), total = totalOff(), b = B.bowl && !B.bowl.done && B.bowl.secs ? bmNow(B.bowl, BL, B.prefs.fill, bowlAimC()) : null;
  const title = `${fmt(S.current)}° · ${st.text}`, artist = [left != null && total ? `${mmss(Math.ceil(left))} to shut-off` : "", b ? `${Math.round(b.left * 100)}% THC left` : ""].filter(Boolean).join(" · ");
  try {
    const m = title + artist;
    if (m !== LK.meta) { LK.meta = m; LK.metaAt = t; navigator.mediaSession.metadata = new MediaMetadata({ title, artist, album: "Crafty Remote", artwork: [{ src: "icon-512.png", sizes: "512x512", type: "image/png" }] }); }
    navigator.mediaSession.playbackState = "playing";
    if (left != null && total && navigator.mediaSession.setPositionState) navigator.mediaSession.setPositionState({ duration: total, playbackRate: 1, position: clamp(total - left, 0, total) });
  } catch (e) {}
}
watchers.push(lockWatch);
function setLock(on) { S.lock = !!on; store.set(KEY.lock, on ? "1" : "0"); if (on) lockStart(); else lockStop(); render(); }

// Did it keep watching while the screen was off? Compares the time away with the longest silence between readings.
function awayChange() {
  const t = now();
  if (document.visibilityState !== "visible") { if (S.connected) LK.hid = { at: t, last: t, worst: 0 }; return; }
  popClear();
  const h = LK.hid; LK.hid = null;
  if (!h || t - h.at < 45000) return;
  const worst = Math.max(h.worst, t - h.last), away = Math.round((t - h.at) / 1000);
  LK.last = worst < 20000 ? `Last time you left the app for ${mmss(away)}, it kept watching the whole time.` : `Last time you left the app for ${mmss(away)}, it stopped hearing from the Crafty for ${mmss(Math.round(worst / 1000))} of it.`;
}
function awayWatch() { const h = LK.hid; if (!h || document.visibilityState === "visible") return; const s = Math.max(S.seen.current || 0, S.autoOffAt || 0); if (s > h.last) { h.worst = Math.max(h.worst, s - h.last); h.last = s; } }
watchers.push(awayWatch);
document.addEventListener("visibilitychange", awayChange);

function drawAway() {
  put($("popSwitch"), "checked", S.popup && canPop() && Notification.permission === "granted"); put($("popSwitch"), "disabled", !canPop());
  put($("popSub"), "text", canPop() ? "Shows alerts over other apps" : "Needs the app opened from your site in Chrome");
  put($("lockSwitch"), "checked", S.lock && canLock()); put($("lockSwitch"), "disabled", !canLock());
  put($("lockSub"), "text", canLock() ? "Temperature, Keep going, step up and stop, where music controls go. Headset buttons work it too. Pauses other music while it heats" : "This browser doesn't offer it");
  put($("lockLast"), "hidden", !LK.last); if (LK.last) put($("lockLast"), "text", LK.last);
}
