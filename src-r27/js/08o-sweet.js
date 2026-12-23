// ---- Ratings and the sweet spot ----
// One tap after a session says how it was: Meh, Good or Wow. From those taps the app works out which temperatures you
// like best, and the dial glows there. It only ever points; the temperature changes on a tap like everywhere else.
//
// How it's worked out, all of it an estimate from your own taps:
//   - What counts is the time at each SETTING once the Crafty was hot, not the chamber's reading, which sags with
//     every draw and would put the spot a few degrees too low.
//   - A session's rating is shared out over its settings by time, and spreads a few degrees either way (SPREAD).
//   - Newer sessions count a little more (AGE), and few ratings are held back toward "don't know" (HOLD).
//   - Nothing is claimed before NEED rated sessions.
const SW = { LO: 150, HI: 210, SPREAD: 2.6, AGE: 0.97, HOLD: 0.6, NEED: 3, SURE: 10, KEEP: 80, EDGE: 0.8, LEAST: 0.12, ASK_FOR: 1800000, ASK_MIN: 60, WORTH: [0, -1, 0.6, 1] };
const RATE_NAME = { 1: "Meh", 2: "Good", 3: "Wow" };

// A session as heat time: pauses cut out, second 0 is when it first reached its temperature (or `from`, in seconds of
// heat). st: which setting from when on. tr: what the chamber did. dur: how long it stayed hot after second 0.
function heatLine(s, from = null) {
  const tr = s.tr, end = Math.max(tr.length ? tr[tr.length - 1][0] : 0, (s.end - s.at) / 1000), cuts = [];
  // The heater was off for (end - on) seconds in all. Those are the longest silences in the readings.
  let off = Math.max(0, end - s.on);
  if (off > 15) for (const [at, len] of tr.slice(1).map((p, i) => [tr[i][0], p[0] - tr[i][0]]).sort((a, b) => b[1] - a[1])) { if (off < 5 || len < 10) break; cuts.push([at, Math.min(off, len)]); off -= Math.min(off, len); }
  const on = t => t - cuts.reduce((a, [at, len]) => a + clamp(t - at, 0, len), 0);
  let t0 = from;
  if (t0 == null) { const hot = s.st.length ? tr.find(p => p[1] >= s.st[0][1] - 2) : null; t0 = on(s.hu ? s.hu[2] : hot ? hot[0] : 0); }
  const dur = Math.max(0, on(end) - t0), st = [];
  for (const [t, c] of s.st) { const x = Math.max(0, on(t) - t0), last = st[st.length - 1]; if (last && x <= last[0]) last[1] = c; else if (!last || !same(last[1], c)) st.push([last ? x : 0, c]); }
  while (st.length > 1 && st[st.length - 1][0] >= dur) st.pop();
  return { dur, st, tr: tr.map(p => [on(p[0]) - t0, p[1]]).filter(p => p[0] >= 0) };
}
const settingAt = (line, p) => { let c = line.st.length ? line.st[0][1] : null; for (const [t, x] of line.st) if (t <= p) c = x; return c; };

// ---- The map ----
const rated = (all = logAll()) => all.filter(s => s.r > 0);
// like[i] is how much you like SW.LO + i °C, from -1 to 1. Newest session first in, so AGE counts back from it.
function sweetMap(list) {
  const N = SW.HI - SW.LO + 1, num = new Array(N).fill(0), den = new Array(N).fill(0); let n = 0;
  for (const s of list) {
    if (!(s.r > 0) || n >= SW.KEEP) continue;
    const L = heatLine(s), w = Math.pow(SW.AGE, n); if (L.dur < 20 || !L.st.length) continue;
    n++;
    L.st.forEach(([t, c], i) => {
      if (c < SW.LO - 5) return;
      const share = ((i + 1 < L.st.length ? L.st[i + 1][0] : L.dur) - t) / L.dur;
      for (let k = 0; k < N; k++) { const d = (SW.LO + k - c) / SW.SPREAD, m = w * share * Math.exp(-d * d / 2); num[k] += m * SW.WORTH[s.r]; den[k] += m; }
    });
  }
  const like = num.map((x, k) => x / (den[k] + SW.HOLD)), top = Math.max(...like), at = like.indexOf(top);
  const out = { n, like, top, peak: null, lo: null, hi: null };
  if (n < SW.NEED || top < SW.LEAST) return out;
  let a = at, b = at; while (a > 0 && like[a - 1] >= SW.EDGE * top) a--; while (b < N - 1 && like[b + 1] >= SW.EDGE * top) b++;
  // Between whole °C, so a favorite like 365 °F isn't rounded away: the balance point of the top of the hill
  let sum = 0, mid = 0; for (let k = a; k <= b; k++) { const w = like[k] - SW.EDGE * top * 0.98; sum += w; mid += w * (SW.LO + k); }
  return { ...out, peak: snapC(mid / sum), lo: SW.LO + a, hi: SW.LO + b };
}
let sweetMemo = { key: null, map: null };
function sweet() {
  const all = logAll(), key = S.unit + logEdits + "|" + all.length + "|" + (all[0] ? all[0].at : 0) + (LOG.cur && LOG.cur.r ? "|" + Math.floor(LOG.cur.on / 30) : "");
  if (sweetMemo.key !== key) sweetMemo = { key, map: sweetMap(all) };
  return sweetMemo.map;
}
const inSweet = c => { const m = sweet(); return m.peak != null && c != null && Math.round(toU(c)) >= Math.round(toU(m.lo)) && Math.round(toU(c)) <= Math.round(toU(m.hi)); };
const spotName = c => inSweet(c) ? "Sweet spot" : zoneOf(c);
const rangeText = m => { const a = fmt(m.lo), b = fmt(m.hi); return a === b ? `${a}°` : `${a}° to ${b}°`; };

// ---- Rating ----
// The session the main screen asks about: the last one, once the heater is off, for half an hour, until you answer,
// tap the X or heat up again.
function askFor() {
  if (!S.askOn || !liveNow() || heaterOn() || S.heaterBusy) return null;
  const s = LOG.cur || LOG.list[LOG.list.length - 1];
  return s && s.r == null && s.on >= SW.ASK_MIN && now() - s.end < SW.ASK_FOR && now() >= s.end && topHot(s) >= SW.LO ? s : null;
}
const needText = n => `${n} more session${n === 1 ? "" : "s"}`;
function rate(s, r) {
  const was = s.r, before = sweet();
  s.r = was === r ? 0 : r; logEdits++; logSave(true);
  const m = sweet(), n = m.n, back = { label: "Undo", run: () => { s.r = was; logEdits++; logSave(true); render(); } };
  sound(s.r ? "rate" + s.r : "tap");
  render();
  if (!s.r) return;
  const ghost = s.r === 3 && !G.pick && ghostOk(s) && !logAll().some(x => x !== s && x.r === 3 && x.at > s.at); // see ghostSession()
  let msg;
  if (n < SW.NEED) msg = `Saved. Rate ${needText(SW.NEED - n)} and your dial starts to glow.`;
  else if (before.peak == null && m.peak != null) msg = `Your dial glows now: ${rangeText(m)} is your sweet spot so far.`;
  else if (m.peak == null) msg = "Saved. No sweet spot yet: nothing has come out better than Meh.";
  else if (!same(before.peak, m.peak)) msg = `Your sweet spot moved to ${fmt(m.peak)}°.`;
  else msg = `Saved. Your sweet spot stays at ${fmt(m.peak)}°.`;
  toast(msg + (ghost ? " It's the ghost for your next session." : ""), 6000, "", back);
}
function rateSkip() { const s = askFor(); if (!s) return; s.r = 0; logSave(true); sound("tap"); render(); }
// Three buttons, the same everywhere a session can be rated
function rateButtons(box, get) {
  for (const r of [1, 2, 3]) make("button", { class: "seg-btn", "data-r": r }, RATE_NAME[r], box).addEventListener("click", () => { const s = get(); if (s) rate(s, r); });
}
function drawRateSeg(box, s) {
  if (!box.firstChild) rateButtons(box, () => logFind(logOpenId));
  for (const b of box.children) { const on = s.r === +b.getAttribute("data-r"); put(b, "@class", "seg-btn" + (on ? " on" : "")); put(b, "@aria-pressed", String(on)); }
}

// ---- The glow on the dial ----
// The metal of the ring takes on its heat color where you like it, the way real heat leaves color on titanium. A small
// pip marks the best spot. Drawn once per change, never while the dial turns.
let glowKey = "";
function drawGlow() {
  const m = sweet(), key = m.peak == null ? "" : S.look + S.unit + m.like.map(x => Math.round(x * 50)).join();
  if (key === glowKey) return; glowKey = key;
  const g = $("dialGlow"); clear(g); if (m.peak == null) return;
  for (const [w, k] of [[27, 0.2], [12.5, 0.95]]) for (let i = 0; i < m.like.length; i++) {
    const x = clamp(m.like[i] / m.top, 0, 1), c = SW.LO + i, a = x < 0.3 ? 0 : Math.pow((x - 0.3) / 0.7, 1.2) * k; if (a < 0.02) continue;
    svgEl("path", { d: arcPath(dialAngle(Math.max(c - 0.5, LIM.MIN)), dialAngle(Math.min(c + 0.5, LIM.MAX)) + 0.12, 169), stroke: heatColor(c), "stroke-width": w, opacity: Math.round(a * 100) / 100, fill: "none" }, g);
  }
  const [x, y] = polar(dialAngle(m.peak), 169); svgEl("circle", { cx: n1(x), cy: n1(y), r: 3.4, class: "glow-pip" }, g);
}

// ---- The rating row, in the place of the steps ----
function drawRate(s) {
  put($("rateRow"), "hidden", !s); if (!s) return;
  const box = $("rateBtns"); if (!box.firstChild) rateButtons(box, askFor);
}

// ---- The page ----
function goSweet() { const m = sweet(); if (m.peak == null || !canTurn()) return; closeSheet("sweetSheet"); sound("sweet", m.peak); setTarget(m.peak, 0); }
let sweetKey = "";
function drawSweet() {
  const all = logAll(), m = sweet(), live = canTurn(), here = live && m.peak != null && same(S.target, m.peak);
  const list = all.filter(s => !(s.r > 0) && s.on >= SW.ASK_MIN && !(s === LOG.cur && s.lastOn)).slice(0, 5);
  put($("sweetGo"), "hidden", m.peak == null || !live); put($("sweetGo"), "disabled", here);
  put($("sweetGo"), "text", here ? "You're set to it" : m.peak != null ? `Set it to ${fmt(m.peak)}°` : "--");
  put($("askSwitch"), "checked", S.askOn);
  const key = [S.unit, S.look, logEdits, m.n, list.map(s => s.at).join(), dayKey(now()), Math.round(m.top * 100)].join("|"); if (key === sweetKey) return; sweetKey = key;
  const left = SW.NEED - m.n;
  put($("sweetHead"), "text", m.peak != null ? `You like ${fmt(m.peak)}° best` : left > 0 ? `Rate ${left === SW.NEED ? "3 sessions" : needText(left)} to find it` : "Nothing stands out yet");
  put($("sweetSub"), "text", m.peak != null ? `Your sweet spot runs from ${rangeText(m)}, and the dial glows there. ${m.n < SW.SURE ? `An early estimate, from ${m.n} rated sessions.` : `An estimate from your last ${m.n} rated sessions.`}`
    : left > 0 ? "After a session, tap Meh, Good or Wow under the dial. Then the dial starts to glow where you like it best." : "So far no temperature has come out better than Meh. Try one you haven't used and rate it.");
  put($("sweetChart"), "hidden", !m.n); if (m.n) drawSweetChart($("sweetChart"), m);
  put($("sweetTodo"), "hidden", !list.length);
  const box = $("sweetList"); clear(box);
  for (const s of list) {
    const row = make("div", { class: "row rate-item" }, null, box), txt = make("div", { class: "row-text" }, null, row);
    make("span", { class: "row-title" }, `${dayName(s.at)}, ${clockText(s.at)}`, txt); make("span", { class: "row-sub" }, [minsText(s.on), tempsText(s)].filter(Boolean).join(" · "), txt);
    rateButtons(make("div", { class: "seg", role: "group", "aria-label": "How was it?" }, null, row), () => s);
  }
}
// One bar per °C: up in heat colors for what you like, down in grey for what you don't
function drawSweetChart(svg, m) {
  const W = 340, H = 150, L = 6, R = W - 6, top = 26, base = 104, lo = 160, hi = SW.HI, big = Math.max(m.top, 0.25); clear(svg); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const X = c => L + (R - L) * (c - lo) / (hi - lo), w = (R - L) / (hi - lo);
  for (let c = lo; c <= hi; c++) {
    const v = m.like[c - SW.LO], h = v > 0 ? (base - top) * clamp(v / big, 0, 1) : 24 * clamp(-v / 0.6, 0, 1); if (h < 1) continue;
    svgEl("rect", { x: n1(X(c) - w / 2 + 0.8), y: n1(v > 0 ? base - h : base + 1.5), width: n1(w - 1.6), height: n1(h), rx: 2, fill: v > 0 ? heatColor(c) : "var(--line)" }, svg);
  }
  svgEl("path", { class: "axis-line", d: `M0 ${base}H${W}` }, svg);
  const F = S.unit === "F"; for (let u = F ? 330 : 165; u <= (F ? 410 : 205); u += F ? 20 : 10) svgEl("text", { class: "axis", x: n1(clamp(X(fromU(u)), 14, W - 14)), y: H - 4, "text-anchor": "middle" }, svg, `${u}°`);
  if (m.peak != null) svgEl("text", { class: "axis now-day", x: n1(clamp(X(m.peak), 18, W - 18)), y: top - 9, "text-anchor": "middle" }, svg, `${fmt(m.peak)}°`);
  svg.setAttribute("aria-label", m.peak != null ? `How much you like each temperature. Best at ${fmt(m.peak)} degrees, good from ${fmt(m.lo)} to ${fmt(m.hi)}.` : "How much you like each temperature so far. Nothing stands out yet.");
}
// The three doors at the top of the log
function drawTiles() {
  const m = sweet(), g = ghostSession(), c = careState();
  put($("sweetTileVal"), "text", m.peak != null ? fmt(m.peak) + "°" : m.n < SW.NEED ? `${m.n} of ${SW.NEED}` : "Not yet");
  put($("sweetTileSub"), "text", m.peak == null && m.n < SW.NEED ? "rated for your sweet spot" : "your sweet spot");
  put($("ghostTileVal"), "text", g ? shortDay(g.at) : "None yet"); put($("ghostTileSub"), "text", g ? "is your ghost" : "your ghost");
  put($("careTileVal"), "text", c.due ? "Clean it?" : c.watch ? "Look" : c.learning ? "Learning" : "Good"); put($("careTileSub"), "text", "Crafty checkup");
  put($("careTile"), "class", "tile" + (c.due || c.watch ? " note" : ""));
}
const shortDay = ms => { const d = dayName(ms); return /,/.test(d) ? d.split(", ")[1] : d; };
const midDay = ms => shortDay(ms).replace(/^(Today|Yesterday)$/, d => d.toLowerCase()); // in the middle of a sentence
