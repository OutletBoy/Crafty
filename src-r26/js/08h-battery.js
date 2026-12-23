// ---- Battery smarts ----
// How many sessions are left, and how long until it's charged. Both come only from what your own Crafty has done:
// sessions left from the battery your logged sessions used, charging time from how fast the percentage climbed before.
// Until there's enough to go on, nothing is claimed.
let BT = { v: 1, lo: null, hi: null }; // seconds per percent while charging: under 80%, and from 80% (batteries slow down near the top)
const CH_SEEN = { pct: null, at: 0, seen: 0, first: true };
function battLoad() {
  BT = { v: 1, lo: null, hi: null };
  try { const o = JSON.parse(store.get(KEY.batt)); if (o && o.v === 1) { if (isNum(o.lo, 3, 1200)) BT.lo = o.lo; if (isNum(o.hi, 3, 2400)) BT.hi = o.hi; } } catch (e) {}
}
battLoad();
function battWatch() {
  if (!liveNow() || S.battery == null) return;
  const t = now(), C = CH_SEEN;
  if (!charger() || full()) { C.pct = null; return; }
  if (C.pct == null || t - C.seen > 60000 || t < C.seen || S.battery < C.pct) { C.pct = S.battery; C.at = t; C.first = true; } // just plugged in, or a stretch wasn't seen
  else if (S.battery > C.pct) {
    // The first change after plugging in started partway through a percent, so it isn't timed
    if (!C.first) {
      const each = (t - C.at) / 1000 / (S.battery - C.pct), band = C.pct < 80 ? "lo" : "hi";
      if (isNum(each, 3, 2400)) { BT[band] = BT[band] == null ? each : BT[band] * 0.7 + each * 0.3; store.set(KEY.batt, JSON.stringify(BT, round1)); }
    }
    C.pct = S.battery; C.at = t; C.first = false;
  }
  C.seen = t;
}
watchers.push(battWatch);
const to5 = m => Math.max(5, Math.round(m / 5) * 5);
function chargeLine() {
  const b = S.battery; if (b == null) return "";
  const lo = Math.max(0, 80 - b), hi = Math.min(20, 100 - b);
  if (lo && BT.lo == null) return "";
  if (BT.hi != null) return `Full in about ${to5((lo * (BT.lo || 0) + hi * BT.hi) / 60)} min`;
  return lo ? `80% in about ${to5(lo * BT.lo / 60)} min` : "";
}
// Battery percent used per minute of heat, over your recent sessions off the charger. null until two sessions and 5% say so.
function battUse() {
  const s = logAll().filter(x => !x.ch && !x.sample === !S.demo && x.b0 != null && x.b1 != null && x.b0 > x.b1 && x.on >= 60).slice(0, 12);
  const used = s.reduce((a, x) => a + x.b0 - x.b1, 0), min = s.reduce((a, x) => a + x.on, 0) / 60;
  if (s.length < 2 || used < 5) return null;
  const ons = s.map(x => x.on / 60).sort((a, b) => a - b);
  return { perMin: used / min, usual: ons[Math.floor(ons.length / 2)], n: s.length };
}
function sessionsLeft() { const u = battUse(); return u == null || S.battery == null ? null : Math.floor(S.battery / (u.perMin * u.usual)); }
function sessionsLeftLine() {
  const n = sessionsLeft(); if (n == null) return "";
  return n < 1 ? "Less than one usual session left" : `About ${n} session${n === 1 ? "" : "s"} left`;
}
function battTap() {
  if (S.battery == null) return;
  const u = battUse(), n = sessionsLeft();
  let m = `${S.battery}%${charger() ? full() ? ", fully charged" : ", charging" : ""}. `;
  if (charger() && !full()) m += (chargeLine() || "It's timing this charge, so next time it can say how long") + ".";
  else if (n != null) m += `${sessionsLeftLine()}. Your usual ${Math.round(u.usual)} minutes takes about ${Math.max(1, Math.round(u.perMin * u.usual))}%.`;
  else m += "After two sessions in the log it can tell you how many are left.";
  toast(m, 6000);
}
// How long until it's ready, from how fast yours heated up in recent sessions
function heatUpLine() {
  const v = logAll().filter(s => s.hu && s.hu[1] - s.hu[0] >= 40).slice(0, 5).map(s => (s.hu[1] - s.hu[0]) / s.hu[2]).sort((a, b) => a - b);
  const aim = aimC(); if (!v.length || S.current == null || aim == null) return "";
  const sec = (aim - S.current) / v[Math.floor(v.length / 2)];
  return sec < 5 ? "Almost there" : `About ${Math.round(sec / 5) * 5} s to go`;
}
