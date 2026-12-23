// ---- The session log ----
// Every session is written down by itself: when, how long it was hot, the temperature along the way, the settings you
// used, the battery it took and how it ended. Watching only; nothing here writes to the Crafty. Saved on this phone.
// Since r26 an entry can also carry your rating (r: 1 Meh, 2 Good, 3 Wow, 0 asked and skipped), the number of the jar it
// came from (j; names live in 08r-jars.js only) and how a race against a ghost went (gh, see 08p-ghost.js).
//
// A session starts when the heater comes on. Heating again within 5 minutes carries the same session on (the Crafty
// shutting itself off halfway through a bowl shouldn't cut it in two). Under 30 seconds of heat isn't kept.
const LG = { AGAIN: 300000, MIN: 30, KEEP: 300, POINTS: 140, SAMPLE: 4000, WATCHED: 15000, GAP_MAX: 300, SAVE: 6000, PAGE: 20 };
const logBlank = () => ({ v: 1, seq: 0, list: [], cur: null });
let LOG = logBlank(), logSavedAt = 0, logShown = LG.PAGE, logOpenId = null, logKey = "";

function okSession(s) {
  if (!s || typeof s !== "object" || !isNum(s.id, 1, 1e9) || !isNum(s.at, 1e11, 1e14) || !isNum(s.end, s.at, 1e14) || !isNum(s.on, 0, 86400) || !Array.isArray(s.tr)) return null;
  const pairs = (a, lo, hi) => (Array.isArray(a) ? a : []).filter(p => Array.isArray(p) && isNum(p[0], 0, 1e6) && isNum(p[1], lo, hi)).map(p => [p[0], p[1]]);
  const n = (x, a, b) => isNum(x, a, b) ? x : null;
  return { id: s.id, at: s.at, end: s.end, on: s.on, tr: pairs(s.tr, 0, 260).slice(0, LG.POINTS), st: pairs(s.st, LIM.MIN - 1, LIM.MAX + 5).slice(0, 60), hu: Array.isArray(s.hu) && s.hu.length === 3 && s.hu.every(x => isNum(x, 0, 3600)) ? s.hu.slice() : null,
    b0: n(s.b0, 0, 100), b1: n(s.b1, 0, 100), ch: s.ch === true, gap: s.gap === true, bowls: n(s.bowls, 0, 99) || 0, how: ["you", "timer", "button", "lost"].includes(s.how) ? s.how : null, sample: s.sample === true, r: [0, 1, 2, 3].includes(s.r) ? s.r : null, j: n(s.j, 1, 1e9), gh: okRace(s.gh) };
}
// A race: which session was the ghost (its start time), when it began, seconds matched and seconds run, and whether the ghost finished
function okRace(g) { return g && typeof g === "object" && isNum(g.at, 1e11, 1e14) && isNum(g.m, 0, 86400) && isNum(g.n, g.m, 86400) ? { at: g.at, t0: isNum(g.t0, 0, 86400) ? g.t0 : null, m: g.m, n: g.n, over: g.over === true } : null; }
function logParse(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return null; }
  if (!o || o.v !== 1 || !Array.isArray(o.list)) return null;
  const out = logBlank(), ids = new Set();
  for (const s of o.list) { const k = okSession(s); if (k && !ids.has(k.id)) { ids.add(k.id); out.list.push(k); } }
  out.list = out.list.sort((a, b) => a.at - b.at).slice(-LG.KEEP);
  const c = o.cur ? okSession(o.cur) : null;
  if (c && c.at <= now() + 60000) out.cur = { ...c, step: isNum(o.cur.step, LG.SAMPLE, 1e7) ? o.cur.step : LG.SAMPLE, lastAt: c.end, lastOn: false, offAt: c.end }; // the app was closed mid-session
  out.seq = Math.max(0, ...ids, isNum(o.seq, 0, 1e9) ? Math.floor(o.seq) : 0, out.cur ? out.cur.id : 0);
  return out;
}
function logLoad() { const t = store.get(KEY.log); LOG = (t && logParse(t)) || logBlank(); logTidy(); }
const round1 = (k, v) => typeof v === "number" && v % 1 ? Math.round(v * 10) / 10 : v;
function logSave(force) {
  const t = now(); if (!force && t >= logSavedAt && t - logSavedAt < LG.SAVE) return;
  logSavedAt = t;
  // Out of room: leave out the oldest quarter and try again, rather than losing the newest. If not even an empty log fits
  // (the browser isn't letting pages save at all), nothing is thrown away and the log lasts until the app is closed.
  for (let list = LOG.list; ; list = list.slice(Math.ceil(list.length / 4))) {
    if (store.set(KEY.log, JSON.stringify({ ...LOG, list }, round1))) { LOG.list = list; return; }
    if (!list.length) return;
  }
}
// A finished session moves into the list once it can't be carried on any more
function logTidy(force) {
  const c = LOG.cur; if (!c || c.lastOn) return;
  if (!force && now() - c.offAt < LG.AGAIN && now() >= c.offAt) return;
  if (c.on >= LG.MIN) { const { step, lastAt, lastOn, offAt, ...s } = c; LOG.list.push(s); LOG.list = LOG.list.slice(-LG.KEEP); }
  LOG.cur = null; logSave(true);
}
function logSample(s, t, force) {
  const sec = (t - s.at) / 1000, last = s.tr[s.tr.length - 1];
  if (S.current == null || (last && !force && t - s.at - last[0] * 1000 < s.step)) return;
  s.tr.push([Math.round(sec), Math.round(S.current * 2) / 2]);
  if (s.tr.length > LG.POINTS) { s.tr = s.tr.filter((p, i) => i % 2 === 0 || i === s.tr.length - 1); s.step *= 2; } // long sessions keep their shape with fewer points
}
function logWatch() {
  if (!liveNow() || !S.seen.project) { if (LOG.cur && LOG.cur.lastOn && !S.connected && !S.reconnecting && !S.connecting) { const c = LOG.cur; c.lastOn = false; c.offAt = c.end; c.how = "lost"; logSave(true); } return; }
  const t = now(), on = heaterOn();
  if (!on && !(LOG.cur && LOG.cur.lastOn)) { logTidy(); return; }
  if (on && LOG.cur && !LOG.cur.lastOn) logTidy();
  let s = LOG.cur;
  if (on && !s) {
    LOG.seq++;
    s = LOG.cur = { id: LOG.seq, at: t, end: t, on: 0, tr: [], st: [], hu: null, b0: S.battery, b1: S.battery, ch: false, gap: false, bowls: 0, how: null, sample: false, r: null, j: null, gh: null, step: LG.SAMPLE, lastAt: t, lastOn: false, offAt: t };
    logSample(s, t, true);
  }
  // Time since the last look counts as heat if it was on. A long gap (screen off) counts too, up to a limit, and is marked.
  const dt = t - s.lastAt;
  if (s.lastOn && dt > 0) { if (dt > LG.WATCHED) s.gap = true; s.on += Math.min(dt / 1000, LG.GAP_MAX); }
  if (on) {
    const aim = aimC(), last = s.st[s.st.length - 1];
    if (aim != null && !dragging && !tTimer && (!last || !same(last[1], aim))) { s.st.push([Math.round((t - s.at) / 1000), aim]); if (s.st.length > 60) s.st.splice(1, 1); }
    if (!s.hu && s.tr.length && readyNow() && !s.gap) s.hu = [s.tr[0][1], S.current != null ? S.current : aim, Math.max(1, Math.round((t - s.at) / 1000))];
    s.how = null;
  }
  logSample(s, t, s.lastOn !== on);
  if (S.battery != null) { if (s.b0 == null) s.b0 = S.battery; s.b1 = S.battery; }
  if (charger()) s.ch = true;
  if (s.lastOn && !on) { s.offAt = t; s.how = endedBy || "button"; }
  s.end = t; s.lastAt = t; s.lastOn = on;
  logSave(!on);
}
const logBowl = d => { if (LOG.cur) { LOG.cur.bowls = Math.max(0, LOG.cur.bowls + d); logSave(true); } };
// Newest first, with the one still open on top once it has enough heat to count
const logAll = () => [...LOG.list, ...(LOG.cur && LOG.cur.on >= LG.MIN ? [LOG.cur] : [])].reverse();
const logFind = id => logAll().find(s => s.id === id) || null;

// ---- Reading a session ----
const avgHot = s => { const h = s.tr.filter(p => p[1] >= BM.COOL); return h.length ? h.reduce((a, p) => a + p[1], 0) / h.length : s.st.length ? s.st[0][1] : 180; };
const topHot = s => s.tr.reduce((a, p) => Math.max(a, p[1]), 0);
const minsText = sec => sec < 60 ? `${Math.round(sec)} s` : `${Math.round(sec / 60)} min`;
function tempsText(s) {
  const v = []; for (const [, c] of s.st) if (!v.length || !same(v[v.length - 1], c)) v.push(c);
  return !v.length ? "" : v.length <= 3 ? v.map(c => fmt(c) + "°").join(", ") : `${fmt(Math.min(...v))}° to ${fmt(Math.max(...v))}°, ${v.length} settings`;
}
const HOW = { you: "You stopped it here", timer: "It shut itself off", button: "Stopped on the Crafty", lost: "The connection was lost" };
const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function dayName(ms) { const d = new Date(ms), t = now(); return dayKey(ms) === dayKey(t) ? "Today" : dayKey(ms) === dayKey(t - 86400000) ? "Yesterday" : `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`; }
function clockText(ms) { const d = new Date(ms); let h24 = false; try { h24 = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 === false; } catch (e) {} const h = d.getHours(), m = String(d.getMinutes()).padStart(2, "0"); return h24 ? `${h}:${m}` : `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`; }

// ---- The log page ----
const rowTitle = s => `${clockText(s.at)}, ${minsText(s.on)}`;
let logTop = null; // the newest row's title
let logEdits = 0;  // goes up when a rating or a jar name changes, so the rows are written again
function drawLog() {
  // Rebuilt only when what's on it changes shape. A session still running ticks along in its own line, so the row under
  // your finger is never swapped out mid-tap.
  drawTiles();
  const all = logAll(), key = [all.length, all[0] && all[0].id, logShown, S.unit, S.look, dayKey(now()), logEdits].join("|");
  if (key === logKey) { if (LOG.cur && all[0] === LOG.cur && logTop) put(logTop, "text", rowTitle(all[0])); return; }
  logKey = key;
  put($("logEmpty"), "hidden", !!all.length); put($("logFull"), "hidden", !all.length);
  if (!all.length) { drawPrint($("emptyPrint"), samplePrint(), 120); return; }
  const week = all.filter(s => now() - s.at < 7 * 86400000), mins = week.reduce((a, s) => a + s.on, 0) / 60;
  put($("logHeadline"), "text", week.length ? `${week.length} session${week.length === 1 ? "" : "s"} in the last 7 days, ${Math.round(mins)} minutes of heat` : "Nothing in the last 7 days");
  drawDays(all);
  // Three figures, each left out until there's enough to say it honestly
  const box = $("logStats"); clear(box);
  const stat = (v, label) => { const d = make("div", { class: "stat" }, null, box); make("b", {}, v, d); make("span", {}, label, d); };
  const recent = all.slice(0, 30), ons = recent.map(s => s.on).sort((a, b) => a - b);
  stat(minsText(ons[Math.floor(ons.length / 2)]), "usual session");
  const usual = usualTemp(recent); if (usual != null) stat(fmt(usual) + "°", "your most used");
  const hu = recent.filter(s => s.hu && s.hu[1] - s.hu[0] > 60).map(s => s.hu[2]); if (hu.length) stat(mmss(hu.reduce((a, b) => a + b, 0) / hu.length), "to heat up from cold");
  const list = $("logList"); clear(list);
  let day = "";
  for (const s of all.slice(0, logShown)) {
    const d = dayName(s.at); if (d !== day) { day = d; make("div", { class: "log-day" }, d, list); }
    const b = make("button", { class: "log-item" }, null, list);
    drawPrint(svgEl("svg", { class: "print", viewBox: "0 0 200 200", "aria-hidden": "true" }, b), s, 44);
    const txt = make("div", { class: "row-text" }, null, b), temps = tempsText(s);
    const title = make("b", {}, rowTitle(s), txt); if (s === all[0]) logTop = title;
    make("span", {}, [s.sample ? "Sample" : "", RATE_NAME[s.r] || "", temps, s.bowls ? `${s.bowls} bowl${s.bowls === 1 ? "" : "s"}` : "", jarName(s.j)].filter(Boolean).join(" · "), txt);
    svgEl("use", { href: "#i-next" }, svgEl("svg", { class: "ico" }, b));
    b.addEventListener("click", () => openSession(s.id));
  }
  put($("logMore"), "hidden", all.length <= logShown);
}
// The whole degree (5 °F or 3 °C wide) the chamber has spent the most readings at, above the point where vapor starts
function usualTemp(list) {
  const w = S.unit === "F" ? 5 : 3, n = {}; let best = null;
  for (const s of list) for (const p of s.tr) if (p[1] >= 160) { const k = Math.round(toU(p[1]) / w) * w; n[k] = (n[k] || 0) + s.on / s.tr.length; if (best == null || n[k] > n[best]) best = k; }
  return best == null ? null : fromU(+best);
}
// Minutes of heat a day for two weeks. A bar's color is that day's average temperature.
function drawDays(all) {
  const svg = $("logChart"), W = 340, H = 126, base = 104, top = 18, n = 14, gap = W / n; clear(svg);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const days = []; for (let i = n - 1; i >= 0; i--) { const d = new Date(now()); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); days.push({ k: dayKey(d.getTime()), d, on: 0, w: 0 }); }
  for (const s of all) { const x = days.find(q => q.k === dayKey(s.at)); if (x) { x.on += s.on; x.w += avgHot(s) * s.on; } }
  const max = Math.max(...days.map(x => x.on), 60);
  svgEl("path", { class: "axis-line", d: `M0 ${base}H${W}` }, svg);
  days.forEach((x, i) => {
    const cx = gap * (i + 0.5), h = x.on ? Math.max(4, (base - top) * x.on / max) : 0, bw = 15;
    if (h) svgEl("path", { d: `M${n1(cx - bw / 2)} ${base}V${n1(base - h + 4)}q0-4 4-4h${bw - 8}q4 0 4 4V${base}Z`, fill: heatColor(x.w / x.on) }, svg);
    if (x.on === max && x.on) svgEl("text", { class: "axis", x: n1(clamp(cx, 18, W - 18)), y: n1(base - h - 6), "text-anchor": "middle" }, svg, minsText(x.on));
    svgEl("text", { class: "axis" + (i === n - 1 ? " now-day" : ""), x: n1(cx), y: base + 18, "text-anchor": "middle" }, svg, DAYS[x.d.getDay()][0]);
  });
}
function logClear() {
  const was = JSON.stringify(LOG); LOG.list = []; if (LOG.cur && !LOG.cur.lastOn) LOG.cur = null;
  logSave(true); logKey = ""; render();
  toast("Cleared the log. The checkup keeps its own numbers.", 10000, "", { label: "Undo", run: () => { const o = logParse(was); if (o) { LOG.list = o.list; if (!LOG.cur) LOG.cur = o.cur; } logSave(true); logKey = ""; render(); } });
}

// ---- One session ----
function openSession(id) { logOpenId = id; openSheet("sessionSheet"); }
function drawSession() {
  const s = logFind(logOpenId); if (!s) return;
  const key = [s.id, Math.floor(s.on / 5), S.unit, S.look, logEdits, G.on, G.pick].join("|"); if (drawSession.key === key) return; drawSession.key = key;
  put($("sessionTitle"), "text", `${dayName(s.at)}, ${clockText(s.at)}`);
  drawPrint($("sessionPrint"), s, 120);
  put($("sessionLine"), "text", `${minsText(s.on)} of heat${s.st.length ? ", " + tempsText(s) : ""}`);
  drawTrace($("sessionChart"), s);
  const box = $("sessionFacts"); clear(box);
  const fact = (a, b) => { const r = make("div", { class: "info-row" }, null, box); make("span", {}, a, r); make("span", {}, b, r); };
  if (s.hu) fact("Heated up in", mmss(s.hu[2]));
  if (s.tr.length) fact("Hottest", fmt(topHot(s)) + "°");
  if (s.bowls) fact("Bowls finished", String(s.bowls));
  if (!s.ch && s.b0 != null && s.b1 != null) fact("Battery", `${s.b0}% to ${s.b1}%`); else if (s.ch) fact("Battery", "On the charger");
  if (jarName(s.j)) fact("Jar", jarName(s.j));
  if (s.gh && s.gh.n >= 30) fact("Matched its ghost", raceText(s.gh));
  if (s.how) fact("Ended", HOW[s.how]);
  if (s.gap) fact("Note", "Part of it ran with the screen off");
  put($("sessionRepeat"), "disabled", !s.st.length);
  drawRateSeg($("sessionRate"), s);
  drawGhostPick(s);
}
// Temperature over the session: a line in heat colors, the settings as a thin stair behind it
function drawTrace(svg, s) {
  const W = 340, H = 170, L = 34, R = W - 6, T = 12, Bm = H - 24; clear(svg); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  if (s.tr.length < 2) return;
  const t1 = Math.max(s.tr[s.tr.length - 1][0], 1), hot = s.tr.map(p => p[1]), hi = Math.max(...hot, ...s.st.map(p => p[1])) + 4, lo = Math.min(150, hi - 40);
  const X = t => L + (R - L) * t / t1, Y = c => Bm - (Bm - T) * clamp((c - lo) / (hi - lo), 0, 1);
  const F = S.unit === "F", stepU = F ? 20 : 10;
  for (let u = Math.ceil(toU(lo) / stepU) * stepU; u <= toU(hi); u += stepU) { const y = n1(Y(fromU(u))); svgEl("path", { class: "axis-line", d: `M${L} ${y}H${R}`, opacity: 0.55 }, svg); svgEl("text", { class: "axis", x: L - 6, y: y + 4, "text-anchor": "end" }, svg, String(u)); }
  if (s.st.length) { let d = ""; s.st.forEach(([t, c], i) => { const x = n1(X(Math.min(t, t1))), x2 = n1(X(i + 1 < s.st.length ? Math.min(s.st[i + 1][0], t1) : t1)), y = n1(Y(c)); d += `${i ? "V" + y : `M${x} ${y}`}H${x2}`; }); svgEl("path", { d, fill: "none", stroke: "var(--dim)", "stroke-width": 1.4, "stroke-dasharray": "3 4" }, svg); }
  for (let i = 1; i < s.tr.length; i++) { const [a, c] = s.tr[i - 1], [b, d] = s.tr[i]; if (Math.max(c, d) < lo) continue; svgEl("path", { d: `M${n1(X(a))} ${n1(Y(c))}L${n1(X(b))} ${n1(Y(d))}`, stroke: heatColor((c + d) / 2), "stroke-width": 3.6, "stroke-linecap": "round", fill: "none" }, svg); }
  svgEl("text", { class: "axis", x: L, y: H - 4 }, svg, "0:00"); svgEl("text", { class: "axis", x: R, y: H - 4, "text-anchor": "end" }, svg, mmss(t1));
}
// On tall phones, the space under the controls carries the session so far as one line in heat colors
let ribbonKey = "";
function drawRibbon(heating) {
  const s = heating && LOG.cur && LOG.cur.tr.length > 2 ? LOG.cur : null, svg = $("ribbon");
  put(svg, "hidden", !s); if (!s) return;
  const key = s.id + ":" + s.tr[s.tr.length - 1][0] + S.look; if (key === ribbonKey) return; ribbonKey = key;
  clear(svg);
  const t1 = Math.max(s.tr[s.tr.length - 1][0], 60), X = t => 3 + 334 * t / t1, Y = c => 60 - 56 * Math.pow(dialPos(c), 1.2);
  for (let i = 1; i < s.tr.length; i++) { const [a, c] = s.tr[i - 1], [b, d] = s.tr[i]; svgEl("path", { d: `M${n1(X(a))} ${n1(Y(c))}L${n1(X(b))} ${n1(Y(d))}`, stroke: heatColor((c + d) / 2), "stroke-width": 4, "stroke-linecap": "round", fill: "none", "vector-effect": "non-scaling-stroke" }, svg); }
}
// The temperatures you used, saved as a set of steps you can run again
function sessionRepeat() {
  const s = logFind(logOpenId); if (!s || !s.st.length) return;
  const d = new Date(s.at), name = `${MONTHS[d.getMonth()]} ${d.getDate()}, ${clockText(s.at)}`;
  let r = cleanRungs(s.st.map(p => p[1]));
  if (planAdd(name, r)) { closeSheet("sessionSheet"); toast(`Saved as "${name}". Those are the buttons under the dial now.`, 5000); sound("step"); }
}
function sessionDelete() {
  const s = logFind(logOpenId); if (!s) return;
  const cur = LOG.cur === s; if (cur && s.lastOn) { toast("This one is still running. Stop heating first.", 4000); return; }
  if (cur) LOG.cur = null; else LOG.list = LOG.list.filter(x => x !== s);
  careDrop(s.at);
  logSave(true); logKey = ""; closeSheet("sessionSheet"); render();
  toast("Deleted that session.", 8000, "", { label: "Undo", run: () => { const { step, lastAt, lastOn, offAt, ...k } = s; LOG.list = [...LOG.list, k].sort((a, b) => a.at - b.at); logSave(true); logKey = ""; render(); } });
}
logLoad();
watchers.push(logWatch); // after watchShutoff (08b), which works out how the heater went off
