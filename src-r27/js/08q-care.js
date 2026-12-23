// ---- Crafty checkup ----
// How your Crafty itself is doing, from what its sessions show: how long it takes to heat up from cold, how many minutes
// of heat a full charge gives, and how many sessions it has been since you cleaned it.
//
// Measured: heat-up seconds, battery percent, minutes of heat. Estimated: minutes per full charge (worked out from the
// percent a session used, and evened out for how hot it ran), and any talk of wear. The Crafty has no sensor for dirt,
// so the cleaning hint is a count of sessions and says so. A heat-up slows down with a low or worn battery; nothing I
// found says dirt does it, so the page doesn't claim that either.
//
// One small row per session is kept apart from the log ([start, seconds hot, heat-up seconds, battery at the start,
// minutes per charge]; 0 = not known), because wear shows over months and the log keeps only 300 sessions.
const CR = { KEEP: 1500, COLD: 100, CLIMB: 161, MIN_BATT: 30, MIN_USED: 3, MIN_ON: 180, FEW: 4, GROUP: 8, APART: 14 * 86400000, SLOW: 1.15, WORN: 0.9, VERY: 0.75, EVERY: 25, EVERY_LO: 5, EVERY_HI: 100, LATER: 7 };
const careBlank = () => ({ v: 1, rows: [], cleans: [], every: CR.EVERY, later: 0 });
let CARE = careBlank(), careSeen = "", careEdits = 0;

function careParse(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return null; }
  if (!o || o.v !== 1 || !Array.isArray(o.rows)) return null;
  const out = careBlank(), had = new Set();
  for (const r of o.rows) if (Array.isArray(r) && r.length === 5 && isNum(r[0], 1e11, 1e14) && isNum(r[1], 0, 86400) && isNum(r[2], 0, 3600) && isNum(r[3], 0, 100) && isNum(r[4], 0, 1000) && !had.has(r[0])) { had.add(r[0]); out.rows.push(r.slice()); }
  out.rows = out.rows.sort((a, b) => a[0] - b[0]).slice(-CR.KEEP);
  out.cleans = (Array.isArray(o.cleans) ? o.cleans : []).filter(x => isNum(x, 1e11, 1e14)).sort((a, b) => a - b).slice(-100);
  if (isNum(o.every, CR.EVERY_LO, CR.EVERY_HI)) out.every = Math.round(o.every);
  if (isNum(o.later, 0, 1e6)) out.later = Math.round(o.later);
  return out;
}
const careSave = () => { careEdits++; return store.set(KEY.care, JSON.stringify(CARE, round1)); };
function careLoad() { const t = store.get(KEY.care); CARE = (t && careParse(t)) || careBlank(); careSeen = ""; careEdits++; careSync(true); }

function careRow(s) {
  const cold = s.hu && s.hu[1] - s.hu[0] >= CR.COLD && !s.gap, hu = cold ? s.hu[2] * CR.CLIMB / (s.hu[1] - s.hu[0]) : 0; // as if every climb were 24 to 185 °C (75 to 365 °F)
  let full = 0;
  if (!s.ch && s.b0 != null && s.b1 != null && s.b0 - s.b1 >= CR.MIN_USED && s.on >= CR.MIN_ON) {
    const L = heatLine(s), hot = L.dur > 0 && L.st.length ? L.st.reduce((a, [t, c], i) => a + c * ((i + 1 < L.st.length ? L.st[i + 1][0] : L.dur) - t), 0) / L.dur : avgHot(s);
    full = Math.min(1000, s.on / 60 / (s.b0 - s.b1) * 100 * clamp((hot - 24) / CR.CLIMB, 0.6, 1.3)); // hotter runs use more; this puts them all at 185 °C
  }
  return [s.at, Math.round(s.on), Math.round(hu * 10) / 10, s.b0 == null ? 0 : s.b0, Math.round(full * 10) / 10];
}
// Takes in every finished session it hasn't seen yet, also those logged before this page existed. Opening the app only
// looks; it's saved with the next change.
function careSync(quiet) {
  const l = LOG.list, key = l.length + "|" + (l.length ? l[0].at + "|" + l[l.length - 1].at : ""); if (key === careSeen) return; careSeen = key;
  const had = new Set(CARE.rows.map(r => r[0])), add = l.filter(s => !had.has(s.at) && s.on >= LG.MIN && !s.sample === !S.demo).map(careRow);
  if (!add.length) return;
  CARE.rows = [...CARE.rows, ...add].sort((a, b) => a[0] - b[0]).slice(-CR.KEEP); if (quiet) careEdits++; else careSave();
}
function careDrop(at) { const n = CARE.rows.length; CARE.rows = CARE.rows.filter(r => r[0] !== at); careSeen = ""; if (CARE.rows.length !== n) careSave(); }
watchers.push(() => careSync());

// ---- Reading it ----
const middle = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// The usual value lately, and at the start once there are two separate groups at least two weeks apart
function careTrend(col) {
  const v = CARE.rows.filter(r => r[col] > 0 && (col !== 2 || r[3] >= CR.MIN_BATT)).map(r => [r[0], r[col]]), n = v.length; // a nearly empty battery heats slowly, which isn't wear
  if (n < CR.FEW) return { n, v, now: null, was: null, need: CR.FEW - n };
  const late = v.slice(-Math.min(CR.GROUP, n)), first = v.slice(0, CR.GROUP), out = { n, v, now: middle(late.map(x => x[1])), was: null, need: 0 };
  if (n >= CR.GROUP * 2 && late[0][0] - first[first.length - 1][0] >= CR.APART) out.was = middle(first.map(x => x[1]));
  return out;
}
const careLast = () => CARE.cleans.length ? CARE.cleans[CARE.cleans.length - 1] : null;
const careCount = () => { const t = careLast() || 0; return CARE.rows.filter(r => r[0] > t && r[1] >= 60).length; };
let careMemo = { key: null, v: null };
function careState() {
  if (careMemo.key === careEdits) return careMemo.v;
  const since = careCount(), heat = careTrend(2), batt = careTrend(4), due = since >= CARE.every + CARE.later;
  const slow = heat.was != null && heat.now >= heat.was * CR.SLOW, worn = batt.was != null && batt.now <= batt.was * CR.WORN;
  careMemo = { key: careEdits, v: { since, due, soon: !due && since >= CARE.every * 0.8, heat, batt, slow, worn, watch: slow || worn, learning: heat.now == null && batt.now == null } };
  return careMemo.v;
}

// ---- The page ----
function careClean() {
  const was = JSON.stringify(CARE);
  CARE.cleans = [...CARE.cleans, now()].slice(-100); CARE.later = 0; careSave(); sound("keep"); render();
  toast("Nice. Counting from now.", 7000, "", { label: "Undo", run: () => { const o = careParse(was); if (o) { o.rows = CARE.rows; CARE = o; careSave(); render(); } } });
}
function careLater() { CARE.later = careCount() - CARE.every + CR.LATER; careSave(); sound("tap"); render(); toast(`It asks again in ${CR.LATER} sessions.`, 3500); }
function careEvery(dir) { CARE.every = clamp((dir > 0 ? Math.floor(CARE.every / 5) : Math.ceil(CARE.every / 5)) * 5 + dir * 5, CR.EVERY_LO, CR.EVERY_HI); CARE.later = 0; careSave(); render(); }
const pctOff = (a, b) => `${Math.round(Math.abs(a / b - 1) * 100)}%`;
let careKey = "";
function drawCare() {
  const c = careState(), use = S.useH != null, key = [careEdits, S.unit, S.look, dayKey(now()), use ? S.useH + ":" + S.useM : ""].join("|"); if (key === careKey) return; careKey = key;
  const last = careLast();
  put($("careHead"), "text", c.due ? "Probably time to clean it" : c.worn ? "The battery holds less than it did" : c.slow ? "Heating up takes longer than it did" : c.learning ? "Still getting to know your Crafty" : "Your Crafty is doing fine");
  // Cleaning
  put($("careCount"), "text", `${c.since} session${c.since === 1 ? "" : "s"} ${last ? `since you cleaned it (${midDay(last)})` : "logged so far"}`);
  put($("careBar"), "width", Math.round(clamp(c.since / CARE.every, 0, 1) * 100) + "%"); put($("careBar"), "class", "care-fill" + (c.due ? " due" : ""));
  put($("careLater"), "hidden", !c.due); put($("careClean"), "class", "btn" + (c.due ? " primary" : ""));
  put($("careEvery"), "text", String(CARE.every)); put($("careMinus"), "disabled", CARE.every <= CR.EVERY_LO); put($("carePlus"), "disabled", CARE.every >= CR.EVERY_HI);
  // Heat-up and battery: the usual figure lately, what became of it, and every session as a dot
  const part = (id, t, big, unit, better) => {
    put($(id + "Big"), "text", t.now == null ? "--" : big(t.now)); put($(id + "Unit"), "text", t.now == null ? "" : unit);
    put($(id + "Line"), "text", t.now == null ? `${t.need} more ${id === "careHeat" ? "cold start" : "session"}${t.need === 1 ? "" : "s"} to go before it can say.` : t.was == null ? "It compares once there are a few weeks of sessions." : better(t));
    const svg = $(id + "Chart"); put(svg, "hidden", t.v.length < 2); if (t.v.length > 1) drawDots(svg, t.v, big, id === "careHeat" ? "Heat-up time" : "Minutes of heat per charge");
  };
  part("careHeat", c.heat, mmss, `from cold to ${fmt(185)}°`, t => t.now >= t.was * CR.SLOW ? `Slower than the ${mmss(t.was)} of your first sessions here. That can be a tired battery.` : t.now <= t.was / CR.SLOW ? `Faster than the ${mmss(t.was)} of your first sessions here.` : `Steady: it was ${mmss(t.was)} in your first sessions here.`);
  part("careBatt", c.batt, v => String(Math.round(v)), `min of heat on a full charge, roughly`, t => t.now <= t.was * CR.VERY ? `About ${pctOff(t.now, t.was)} less than at first. Storz & Bickel's service center can put in a new battery.` : t.now <= t.was * CR.WORN ? `About ${pctOff(t.now, t.was)} less than at first. Some of that is normal as a battery ages.` : t.now >= t.was / CR.WORN ? `About ${pctOff(t.now, t.was)} more than at first.` : t.now <= t.was * 0.95 ? `A little less than the ${Math.round(t.was)} at first. Too little to read much into.` : `About the same as at first: ${Math.round(t.was)}.`);
  put($("careUseRow"), "hidden", !use); if (use) put($("careUse"), "text", `${S.useH} h${S.useM == null ? "" : ` ${S.useM} min`}`);
}
// Each session is a dot in time; the line is the usual value of the eight around it. Small ticks: when you cleaned it.
function drawDots(svg, v, big, name) {
  const W = 340, H = 118, L = 40, R = W - 8, T = 10, Bm = 88; clear(svg); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const ys = v.map(p => p[1]), mid = middle(ys), hi = Math.max(mid * 1.2, ...ys), lo = Math.min(mid * 0.8, ...ys), a = v[0][0], b = v[v.length - 1][0];
  const X = t => b > a ? L + (R - L) * (t - a) / (b - a) : (L + R) / 2, Y = y => Bm - (Bm - T) * (y - lo) / (hi - lo);
  for (const y of [lo, (lo + hi) / 2, hi]) { svgEl("path", { class: "axis-line", d: `M${L} ${n1(Y(y))}H${R}`, opacity: 0.55 }, svg); svgEl("text", { class: "axis", x: L - 7, y: n1(Y(y) + 4), "text-anchor": "end" }, svg, big(y)); }
  for (const t of CARE.cleans) if (t >= a && t <= b) svgEl("path", { d: `M${n1(X(t))} ${Bm - 7}V${Bm + 5}`, stroke: "var(--ink)", "stroke-width": 2, "stroke-linecap": "round" }, svg);
  for (const [t, y] of v) svgEl("circle", { cx: n1(X(t)), cy: n1(Y(y)), r: 3, fill: "var(--dim)", opacity: 0.55 }, svg);
  if (v.length >= CR.FEW) { let d = ""; for (let i = 0; i < v.length; i++) { const from = clamp(i - 3, 0, Math.max(0, v.length - 8)), w = v.slice(from, from + 8); d += `${i ? "L" : "M"}${n1(X(v[i][0]))} ${n1(Y(middle(w.map(p => p[1]))))}`; } svgEl("path", { d, fill: "none", stroke: "var(--aim)", "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, svg); }
  svgEl("text", { class: "axis", x: L, y: H - 4 }, svg, shortDay(a)); if (dayKey(a) !== dayKey(b)) svgEl("text", { class: "axis", x: R, y: H - 4, "text-anchor": "end" }, svg, shortDay(b));
  svg.setAttribute("aria-label", `${name}, ${v.length} sessions from ${dayName(a)} to ${dayName(b)}. Lately ${big(middle(v.slice(-8).map(p => p[1])))}.`);
}
careLoad();
