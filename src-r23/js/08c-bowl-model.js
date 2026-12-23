// ---- The bowl gauge: the math ----
// What the app can MEASURE: the chamber temperature and how long the heater has been on. That is all.
// Everything else here is an ESTIMATE built on published lab work (docs/bowl-meter-design.md has the sources):
//   - THC leaves a hot bowl faster the hotter it is: about 1.26x faster for every 5 °F (SLOPE, from THC's vapour
//     pressure, Lovestead & Bruno 2017). That number is extrapolated to vaping temperatures, so the gauge re-fits it
//     from your own bowls once they cover a wide enough range of temperatures.
//   - Each minute of heat takes a share of what is LEFT, so the gauge falls quickly at first and slowly at the end.
//   - A bowl is called done at a temperature when about a tenth is left at 370 °F (LINE); hotter gets a bit more
//     out, cooler gives up sooner. The tenth is an assumption, not a measurement.
//   - The Crafty does not tell the app when you draw. The gauge assumes you draw at your usual pace, and that pace
//     (K, a share per minute at 370 °F) is the one thing it learns, from your Bowl's done taps.
// THC % and how full the bowl is only turn the share that's left into milligrams. Neither changes the timing: a 23%
// bowl and a 25% bowl are spent at the same moment. How full the bowl is may change your pace, so pace is also learned
// per fill level once there are taps at that level.
// Nothing in this file touches the Crafty or the page. It only turns numbers into numbers.
const BM = {
  REF: 187.8,                       // 370 °F in °C: the temperature all paces are quoted at
  SLOPE: 0.0833, SLOPE_LO: 0.035, SLOPE_HI: 0.12, // per °C. 0.0833 = 1.26x per 5 °F; the fit may move it between 1.10x and 1.40x
  K0: 0.38, K_LO: 0.05, K_HI: 3,    // pace before anything is learned: a fresh bowl reads done about 6 min in at 370 °F
  LINE: 2.30, LINE_LO: 0.2,         // "done" at 370 °F = e^-2.30 = 10% left
  COOL: 150, HOT: 215,              // below 150 °C (302 °F) THC barely moves, so that time isn't counted
  STEP: 4,                          // one tap can't move the pace by more than 4x
  MORE: 0.15,                       // a Still going tap counts for this much
  KEEP: 30,                         // how many taps are kept
  FIT_TAPS: 8, FIT_SPREAD: 6,       // the temperature slope is re-fitted only from 8+ done taps spread over 6+ °C
  FILLS: [0.25, 0.5, 0.75, 1],
  FULL_G: 0.25, G_LO: 0.1, G_HI: 0.4, // a full Crafty bowl: about a quarter gram at a medium grind
  MIN_E: 0.5, MAX_EST: 0.25         // a bowl teaches only with 30 s+ of counted heat, at most a quarter of it unseen
};
// How fast THC leaves at chamber temperature c, compared with 370 °F
const bmRate = (c, s = BM.SLOPE) => c < BM.COOL ? 0 : Math.exp(s * (Math.min(c, BM.HOT) - BM.REF));
// How far a bowl has to be drained before it's called done at temperature c
const bmLine = (c, s = BM.SLOPE) => Math.max(BM.LINE_LO, BM.LINE + s * (clamp(c, BM.COOL, BM.HOT) - BM.REF));
// A bowl's heat so far, as "minutes at 370 °F". h maps a whole °C to the seconds spent there.
function bmExposure(h, s = BM.SLOPE) { let e = 0; for (const b in h) e += h[b] / 60 * bmRate(+b, s); return e; }
// The pace one tap points to: the bowl was at its done line after this much heat. null if the bowl saw no heat.
function bmSeen(tap, s) { const e = bmExposure(tap.h, s); return e > 0 ? bmLine(tap.c, s) / e : null; }

// Pace from a list of taps, oldest first. The first guess counts as one bowl; after that each done tap moves the
// pace 30% of the way (in ratio terms). A Still going tap only says "slower than this" and counts for less.
function bmFold(taps, s) {
  let k = BM.K0, n = 0;
  for (const t of taps) {
    const seen = bmSeen(t, s); if (!seen) continue;
    if (t.k === "done") {
      const w = Math.max(0.3, 1 / (n + 2));
      k = Math.exp((1 - w) * Math.log(k) + w * Math.log(clamp(seen, k / BM.STEP, k * BM.STEP)));
      n++;
    } else if (seen < k) k = Math.exp((1 - BM.MORE) * Math.log(k) + BM.MORE * Math.log(Math.max(seen, k / BM.STEP)));
    k = clamp(k, BM.K_LO, BM.K_HI);
  }
  return { k, n };
}

// The temperature slope that makes your done taps agree best with each other, pulled toward the published number in
// proportion to how little they have to say. Taps all at one temperature say nothing about it, so nothing changes.
function bmSlope(taps) {
  const d = taps.filter(t => t.k === "done" && bmExposure(t.h) > 0);
  if (d.length < BM.FIT_TAPS) return BM.SLOPE;
  const mean = d.reduce((a, t) => a + t.c, 0) / d.length;
  const spread = d.reduce((a, t) => a + (t.c - mean) * (t.c - mean), 0) / d.length;
  if (Math.sqrt(spread) < BM.FIT_SPREAD) return BM.SLOPE;
  let best = BM.SLOPE, bestV = Infinity;
  for (let i = Math.round(BM.SLOPE_LO / 0.0025); i <= Math.round(BM.SLOPE_HI / 0.0025); i++) {
    const s = i * 0.0025, ln = d.map(t => Math.log(bmSeen(t, s)));
    const m = ln.reduce((a, x) => a + x, 0) / ln.length;
    const v = ln.reduce((a, x) => a + (x - m) * (x - m), 0);
    if (v < bestV) { bestV = v; best = s; }
  }
  const p = d.length * spread / (0.35 * 0.35), p0 = 1 / (0.025 * 0.025);
  return clamp((p * best + p0 * BM.SLOPE) / (p + p0), BM.SLOPE_LO, BM.SLOPE_HI);
}

// Everything learned, worked out fresh from the tap list every time. So undoing a tap or clearing the list leaves
// nothing behind, and a bad number can't hide anywhere.
function bmLearn(taps) {
  const s = bmSlope(taps), all = bmFold(taps, s), fills = {};
  for (const f of BM.FILLS) {
    const own = bmFold(taps.filter(t => t.f === f), s), w = own.n / (own.n + 3);
    fills[f] = { k: Math.exp(w * Math.log(own.k) + (1 - w) * Math.log(all.k)), n: own.n };
  }
  return { s, k: all.k, n: all.n, fills };
}
const bmPace = (L, fill) => (L.fills[fill] || L).k;

// Where a bowl stands. bowl: { h, m } or null; aim: the temperature it is (or will be) heated to, in °C.
// left = share of the THC still in the bowl; secs = seconds of heat at aim until it reads done (Infinity if too cool).
function bmNow(bowl, L, fill, aim) {
  const k = bmPace(L, fill) * (bowl && bowl.m > 0 ? bowl.m : 1);
  const d = k * (bowl ? bmExposure(bowl.h, L.s) : 0), line = bmLine(aim, L.s), r = bmRate(aim, L.s);
  // Too cool to move (below 150 °C): never "done" there, and no time to done
  const done = r > 0 && d >= line;
  return { d, k, line, left: Math.exp(-d), lineLeft: Math.exp(-line), done, secs: done ? 0 : r > 0 ? (line - d) / (k * r) * 60 : Infinity };
}
// The temperature a bowl was really taken to: the hottest whole °C with at least 15% of its heated seconds at or
// above it. A Bowl's done tap is judged against this, not against the setting at the moment of the tap, so turning
// the temperature up or down just before tapping doesn't teach the wrong thing. null for a bowl with no heat.
function bmHot(h) {
  const ks = Object.keys(h).map(Number).sort((a, b) => b - a), total = ks.reduce((a, k) => a + h[k], 0);
  let run = 0;
  for (const k of ks) { run += h[k]; if (run >= 0.15 * total) return k; }
  return null;
}
// How long a fresh bowl takes to read done at 370 °F with what's learned, in seconds
const bmFresh = (L, fill) => bmLine(BM.REF, L.s) / bmPace(L, fill) * 60;
// Milligrams of THC for a share of a bowl; null without a THC %
const bmMg = (share, prefs) => prefs.thc == null ? null : prefs.fullG * prefs.fill * prefs.thc / 100 * 1000 * share;
