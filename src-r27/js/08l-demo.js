// ---- Try it without a Crafty ----
// A pretend Crafty that lives in the page and answers the same Bluetooth questions as the real one, so every screen,
// sound and alert can be tried with nothing connected. The rest of the app can't tell the difference, which also makes
// it a fair way to look at the app in any browser. It heats faster than a real one. What happens in the demo stays in
// it: your log, bowl learning and battery figures are set aside while it runs and come back untouched (see store).
function demoCrafty() {
  const v = { 11: 240, 21: 1850, 31: 150, 41: 82, 51: 70, 61: 240, 71: 0, 23: 42, "1e3": 17, 63: 0, 73: 0, 83: 0x2404, 93: 0, "1c3": 0x80, "1b3": 0 }, txt = { 32: "V04.26", 52: "DEMO0000" };
  const chars = {}, handlers = []; let c = 24, tick = null, n = 0, used = 0;
  const id = u => u.slice(0, 8).replace(/^0+/, ""), view = h => txt[h] != null ? new DataView(new TextEncoder().encode(txt[h]).buffer) : h === "72" ? new DataView(new Uint8Array([1, 2, 7]).buffer) : new DataView(enc16(v[h] || 0));
  const char = h => chars[h] || (chars[h] = {
    value: null, on: [], live: false,
    readValue: async () => view(h),
    writeValueWithResponse: async b => {
      const x = new DataView(b).getUint16(0, true);
      if (h === "81") { v[93] |= BIT.HEATER; v[71] = v[61]; push("93"); push("71"); }
      else if (h === "91") { v[93] &= ~(BIT.HEATER | BIT.READY); v[71] = 0; push("93"); push("71"); }
      else if (h === "61") { if (v["1b3"] === OFF.CODE) v[61] = x; v["1b3"] = 0; }
      else { v[h] = x; if (h === "21" && v[93] & BIT.HEATER) { v[71] = v[61]; push("71"); } }
    },
    startNotifications: async () => { char(h).live = true; }, addEventListener: (t, f) => char(h).on.push(f)
  });
  const push = h => { const q = chars[h]; if (q && q.live) { q.value = view(h); for (const f of q.on) f({ target: q }); } };
  // One second in the pretend chamber: quick heating, a small wobble, and a dip every so often as if someone drew on it
  const second = () => {
    n++; const hot = !!(v[93] & BIT.HEATER), aim = v[21] / 10;
    if (hot) {
      const draw = n % 26 < 4 && c > aim - 6 ? 3.2 : 0;
      c += clamp((aim + 0.4 - c) * 0.22, -3, 7) - draw + Math.sin(n * 1.7) * 0.25;
      const was = v[93]; if (c >= aim - 1) v[93] |= BIT.READY; else if (c < aim - 9) v[93] &= ~BIT.READY;
      if (was !== v[93]) push("93");
      v[71] = Math.max(0, v[71] - 1); if (n % 2 === 0 || v[71] <= 20) push("71");
      if (!v[71]) { v[93] &= ~(BIT.HEATER | BIT.READY); push("93"); }
      if (++used % 40 === 0) { v[41] = Math.max(1, v[41] - 1); push("41"); }
    } else c += (24 - c) * 0.02;
    v[11] = Math.round(clamp(c, 20, 212) * 10); push("11");
  };
  const gatt = {
    connected: false,
    connect: async () => { await pause(500); gatt.connected = true; clearInterval(tick); tick = setInterval(second, 1000); return { getPrimaryService: async s => ({ getCharacteristic: async u => char(id(u)) }) }; },
    disconnect: () => { if (!gatt.connected) return; gatt.connected = false; clearInterval(tick); for (const f of handlers.slice()) f(); }
  };
  return { id: "demo", name: "Demo Crafty", gatt, v, addEventListener: (t, f) => handlers.push(f), removeEventListener: (t, f) => { const i = handlers.indexOf(f); if (i >= 0) handlers.splice(i, 1); } };
}
// A few sessions for the demo's log, each marked Sample
function demoLog() {
  const L = logBlank(), day = 86400000, t = new Date(now()); t.setHours(0, 0, 0, 0);
  // [days ago, hour, settings, minutes, battery used, rating, jar]. The 4-minute one is the ghost: its steps come quickly enough to watch
  const plan = [[0, 9.4, [185, 193], 8, 11, 2, 1], [1, 21.1, [182, 193, 204], 4, 6, 3, 1], [1, 18.6, [185], 6, 8, null, 2], [3, 20.7, [171, 185, 196], 11, 15, 2, 1], [4, 22.2, [193], 7, 10, 3, 3], [6, 19.9, [185, 204], 9, 12, 1, 2], [8, 21.5, [177, 190, 202], 13, 18, 2, 1], [9, 17.8, [205], 5, 7, 1, 2], [11, 20.3, [182, 192], 10, 13, 3, 1]];
  plan.reverse().forEach(([d, h, st, mins, used, r, j], i) => {
    const p = samplePrint(st, mins, i + 3), at = t.getTime() - d * day + h * 3600000; if (at > now() - 3600000) return;
    L.seq++; L.list.push({ id: L.seq, at, end: at + mins * 60000, on: mins * 60, tr: p.tr.filter((x, j) => j % 2 === 0), st: st.map((c, j) => [Math.round(mins * 60 * j / st.length), c]), hu: [24, st[0], 58 + i], b0: 90 - i, b1: 90 - i - used, ch: false, gap: false, bowls: 1, how: i % 3 === 1 ? "timer" : "you", sample: true, r, j, gh: null });
  });
  return L;
}
// Made-up jars, and ten weeks of made-up sessions for the checkup: a battery slowly tiring, and a cleaning that's due
function demoJars() {
  return { v: 1, seq: 4, cur: 1, old: true, list: [["Velvet Moose", 21, 2.4, 3.5, 5], ["Porch Light", 17.5, 0.9, 7, 24], ["Sunday Nap", 26, 13.1, 14, 4], ["Grandpa's Slippers", null, null, null, 2]].map(([name, thc, left, full, n], i) => ({ id: i + 1, name, thc, left, full, n })) };
}
function demoCare() {
  const day = 86400000, rows = [], end = now() - 12 * day; let r = 5; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i < 44; i++) { const k = i / 43; rows.push([Math.round(end - (58 - 58 * k) * day + rnd() * day / 3), 480, Math.round(58 + 5 * k + rnd() * 9), 85, Math.round(84 - 5 * k + rnd() * 11)]); }
  return { v: 1, rows, cleans: [Math.round(end - 38 * day), Math.round(end - 20 * day)], every: 25, later: 0 };
}
function wipeLive() { // nothing read from one Crafty may be shown for the other
  Object.assign(S, { current: null, target: null, boost: null, battery: null, led: null, project: 0, status2: null, power: 0, battReg: null, battReg2: 0, seen: {}, everConnected: false, offWant: null });
}
function reloadLearned() { jarLoad(); bowlLoad(); logLoad(); battLoad(); careLoad(); ghostLoad(); logEdits++; logKey = ""; hubKey = ""; oldMemo = null; }
async function startDemo() {
  if (S.connected || S.connecting || S.demo) return;
  stopReconnect(); hideToast();
  if (bowlDirty) bowlSave(true);
  forgetQuietly(); wipeLive(); scratch = {}; S.demo = true;
  store.set(KEY.jars, JSON.stringify(demoJars())); store.set(KEY.bowl, JSON.stringify({ ...bowlBlank(), prefs: { thc: 21, fill: 1, fullG: BM.FULL_G } }));
  store.set(KEY.log, JSON.stringify(demoLog())); store.set(KEY.care, JSON.stringify(demoCare())); reloadLearned();
  unlockSound(); adopt(demoCrafty());
  if (await connect()) { sound("hello"); toast("This is a pretend Crafty. Tap Heat to try a session.", 5000); } else leaveDemo();
}
function leaveDemo() {
  if (!S.demo) return;
  disconnect(); forgetQuietly(); wipeLive(); S.demo = false; scratch = null; reloadLearned();
  if (!restartIfFree(true)) render(); // back at the start screen: a good moment for a newer version
}
