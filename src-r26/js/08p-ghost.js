// ---- Ghost session ----
// Race your own best session. A pale marker on the dial sits where that session was at this same moment, the row under
// the dial shows its line with yours on top, and one button takes you to its temperature when it moves. It never moves
// yours: every change is your own tap.
//
// The clock is heat time: it starts for both when the Crafty first reaches its temperature, and stands still while the
// heater is off. The score is the share of that time your setting was the same as the ghost's, to the degree. That is
// measured, not estimated.
// The ghost is the newest session you rated Wow, or the newest Good if there's no Wow, or one you picked by hand.
const GH = { SHORT: 60, SCORE: 30, SOON: 20, PICKS: 6 };
const G = { on: false, pick: null, race: null, seen: null, want: null, hot: false }; // race: which running session (its start) this ghost is in
function ghostLoad() { const v = +(store.get(KEY.ghost) || 0); G.pick = isNum(v, 1e11, 1e14) ? v : null; const c = LOG.cur; G.on = !!(c && c.gh && !c.gh.over); G.race = G.on ? c.at : null; G.seen = null; G.want = null; G.hot = false; }
const ghostOk = s => !!s && s.st.length > 0 && heatLine(s).dur >= GH.SHORT;
const byStart = at => logAll().find(s => s.at === at) || null;
function ghostSession() {
  const c = LOG.cur && LOG.cur.gh && G.on ? byStart(LOG.cur.gh.at) : null; if (c) return c; // no swapping ghosts in the middle of a race
  const all = logAll().filter(s => s !== LOG.cur), picked = G.pick && all.find(s => s.at === G.pick);
  return (ghostOk(picked) && picked) || all.find(s => s.r === 3 && ghostOk(s)) || all.find(s => s.r === 2 && ghostOk(s)) || null;
}
let ghostMemo = { at: null, line: null };
function ghostLine() { const g = ghostSession(); if (!g) return null; if (ghostMemo.at !== g.at || ghostMemo.on !== g.on) ghostMemo = { at: g.at, on: g.on, line: heatLine(g) }; return ghostMemo.line; }

// Where the race stands: p is the second of the race, want the ghost's setting now, next its next change
function ghostNow() {
  const line = G.on ? ghostLine() : null; if (!line) return null;
  const c = LOG.cur, h = c && c.gh, p = h && h.t0 != null ? c.on - h.t0 : null, at = p == null ? 0 : p;
  const nx = line.st.find(([t]) => t > at);
  return { line, p, want: settingAt(line, at), next: nx && p != null ? { in: nx[0] - at, c: nx[1] } : null, left: line.dur - at, h };
}
const raceText = h => h.n > 0 ? `${Math.round(100 * h.m / h.n)}%` : "--";
function ghostStart(on) {
  G.on = !!on && !!ghostSession(); G.race = null; G.seen = null; G.want = null; G.hot = false;
  if (LOG.cur) { if (!(LOG.cur.gh && LOG.cur.gh.n >= GH.SCORE && !on)) LOG.cur.gh = null; else LOG.cur.gh.over = true; }
}
function ghostToggle() {
  if (!G.on && !ghostSession()) { openSheet("ghostSheet"); return; }
  ghostStart(!G.on); sound(G.on ? "ghost" : "tap", (ghostNow() || {}).want || undefined); render();
  if (G.on) toast(`Your ghost is on: ${shortDay(ghostSession().at)}, ${minsText(ghostLine().dur)}. It starts when your Crafty is ready.`, 5000);
}
function ghostGo() { const g = ghostNow(); if (g && g.want != null) stepTo(snapC(g.want)); }
// What the ghost is waiting for you to do, if anything: its setting, when yours is another one
function ghostAsks() { const g = ghostNow(); return g && g.want != null && S.target != null && !same(S.target, g.want) ? snapC(g.want) : null; }

// Runs on every reading, after the log has added up the heat (a watcher), so it keeps going in the background
function ghostWatch() {
  if (!G.on || !liveNow() || !S.seen.project) return;
  const c = LOG.cur, on = heaterOn();
  if (G.race && (!c || c.at !== G.race)) { ghostStart(false); return; } // that session is over
  const line = ghostLine(); if (!line) { ghostStart(false); return; }
  if (!on) {
    if (G.hot) { G.hot = false; const h = c && c.gh; if (h && h.n >= GH.SCORE) toast(`You matched your ghost ${raceText(h)} of the way.`, 6000); }
    return;
  }
  if (!c) return;
  if (!c.gh) c.gh = { at: ghostSession().at, t0: null, m: 0, n: 0, over: false };
  const h = c.gh; G.race = c.at; G.hot = true;
  if (h.t0 == null) { if (!readyNow()) return; h.t0 = c.on; G.seen = c.on; G.want = settingAt(line, 0); return; }
  if (G.seen == null) { G.seen = c.on; G.want = settingAt(line, c.on - h.t0); } // the app was closed and opened again
  // Time since the last look, a second or so at a time, so a long gap is scored against every part of the ghost it covers
  const mine = boostOn() ? aimC() : S.target, stop = Math.min(c.on - h.t0, line.dur);
  for (let p = G.seen - h.t0; p < stop; ) { const d = Math.min(2, stop - p); h.n += d; if (same(mine, settingAt(line, p + d / 2))) h.m += d; p += d; }
  G.seen = c.on;
  const p = c.on - h.t0;
  if (p >= line.dur) {
    h.over = true; const score = raceText(h); G.on = false; G.race = null; logSave(true); sound("ghost", S.target);
    toast(`That's where your ghost stopped. You matched it ${score} of the way.`, 8000); popUp("Your ghost is done", `You matched it ${score} of the way.`); return;
  }
  const want = settingAt(line, p);
  if (!same(want, G.want)) {
    const up = want > G.want; G.want = want;
    if (!same(S.target, want)) { sound("ghost", want); popUp(`Your ghost went ${up ? "up" : "down"} to ${fmt(want)}°`, "Open the app and tap to follow it."); }
  }
}
watchers.push(ghostWatch);

// ---- Showing it ----
// Two lines on the same clock. The ghost is a wide pale band, you are a solid line in heat colors.
function drawRace(svg, line, me, p, o) {
  const { W, H, L, R, T, B: Bm, big } = o; clear(svg); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const t1 = Math.max(line.dur, p || 0, 30), all = [...line.st.map(q => q[1]), ...(me ? me.st.map(q => q[1]) : [])], hi = Math.max(...all) + 5, lo = Math.min(...all) - (big ? 12 : 7);
  const X = t => L + (R - L) * clamp(t / t1, 0, 1), Y = c => Bm - (Bm - T) * clamp((c - lo) / (hi - lo), 0, 1);
  if (big) { const F = S.unit === "F", step = F ? 20 : 10; for (let u = Math.ceil(toU(lo) / step) * step; u <= toU(hi); u += step) { const y = n1(Y(fromU(u))); svgEl("path", { class: "axis-line", d: `M${L} ${y}H${R}`, opacity: 0.55 }, svg); svgEl("text", { class: "axis", x: L - 6, y: y + 4, "text-anchor": "end" }, svg, String(u)); } }
  const stair = (st, end) => st.map(([t, c], i) => `${i ? "V" : `M${n1(X(t))} `}${n1(Y(c))}H${n1(X(i + 1 < st.length ? st[i + 1][0] : end))}`).join("");
  svgEl("path", { d: stair(line.st, line.dur), class: "ghost-line", "stroke-width": big ? 9 : 7 }, svg);
  if (me && p > 0) {
    const pts = me.tr.filter(q => q[0] <= p), at = pts[pts.length - 1];
    for (let i = 1; i < pts.length; i++) { const [a, c] = pts[i - 1], [b, d] = pts[i]; svgEl("path", { d: `M${n1(X(a))} ${n1(Y(c))}L${n1(X(b))} ${n1(Y(d))}`, stroke: heatColor((c + d) / 2), "stroke-width": big ? 3.6 : 3, "stroke-linecap": "round", fill: "none" }, svg); }
    if (at) svgEl("circle", { cx: n1(X(at[0])), cy: n1(Y(at[1])), r: big ? 5 : 4, fill: heatColor(at[1]), stroke: "var(--panel)", "stroke-width": 1.5 }, svg);
  }
  if (p != null && !(p > t1)) { const x = n1(X(p)), y = n1(Y(settingAt(line, Math.min(p, line.dur)))); if (p < line.dur) ghostGlyph(svg, x, y - (big ? 1 : 0), big ? 11 : 8.5); }
  if (big) { svgEl("text", { class: "axis", x: L, y: H - 4 }, svg, "ready"); svgEl("text", { class: "axis", x: R, y: H - 4, "text-anchor": "end" }, svg, mmss(t1)); }
}
// A small ghost, drawn around a point: a dome, a wavy hem, two eyes
function ghostGlyph(svg, x, y, r) {
  const g = svgEl("g", { transform: `translate(${n1(x)} ${n1(y)}) scale(${n1(r * 10) / 100})`, class: "ghost-mark" }, svg);
  svgEl("path", { d: "M-8 9V-1a8 8 0 0 1 16 0V9L5.3 6.6 2.7 9 0 6.6-2.7 9-5.3 6.6Z" }, g);
  svgEl("circle", { cx: -3, cy: -1.5, r: 1.7, class: "ghost-eye" }, g); svgEl("circle", { cx: 3, cy: -1.5, r: 1.7, class: "ghost-eye" }, g);
}
const myLine = h => LOG.cur && h && h.t0 != null ? heatLine(LOG.cur, h.t0) : null;
let ghostRowKey = "";
function drawGhostRow(show) {
  put($("ghostRow"), "hidden", !show); if (!show) return;
  const g = ghostNow(), asks = ghostAsks(), can = canTurn(), btn = $("ghostGo");
  put(btn, "class", "ghost-go" + (asks != null ? " asks" : "")); put(btn, "disabled", !can || asks == null);
  put(btn, "--c", faceColor(asks != null ? asks : g.want));
  put($("ghostGoTop"), "text", asks != null ? (g.p == null ? "Starts at" : "Ghost is at") : g.p == null ? "You're set" : g.next ? `${fmt(g.next.c)}° next` : "To the end");
  put($("ghostGoBig"), "text", asks != null ? fmt(asks) + "°" : g.p == null ? "Heat up" : mmss(Math.max(0, g.next ? g.next.in : g.left)));
  put(btn, "@aria-label", asks != null ? `Go to your ghost's temperature, ${fmt(asks)} degrees` : "You are at your ghost's temperature");
  const W = Math.max(110, $("ghostMini").clientWidth || 180), key = [G.race, g.p == null ? "" : Math.floor(g.p / 3), S.unit, S.look, ghostSession().at, W].join("|"); if (key === ghostRowKey) return; ghostRowKey = key;
  drawRace($("ghostMini"), g.line, myLine(g.h), g.p, { W, H: 48, L: 9, R: W - 9, T: 11, B: 40, big: false });
}
function drawGhostKnob(live) {
  const g = live ? ghostNow() : null, show = !!g && g.want != null;
  put($("dialGhost"), "@class", "knob ghost-knob" + (show ? "" : " off"));
  if (show) put($("dialGhost"), "@transform", `rotate(${n1(dialAngle(g.want))} ${DIAL.cx} ${DIAL.cy})`);
}

// ---- The page ----
let ghostKey = "";
function drawGhost() {
  const s = ghostSession(), g = ghostNow(), line = s ? ghostLine() : null, h = g && g.h, racing = !!(g && g.p != null);
  put($("ghostToggle"), "text", G.on ? "Turn the ghost off" : "Race it next time"); put($("ghostToggle"), "hidden", !s); put($("ghostToggle"), "class", "btn wide" + (G.on ? "" : " primary"));
  put($("ghostSub"), "text", !s ? "Rate a session Good or Wow and it becomes your ghost. Or open any session in the log and pick it yourself."
    : racing ? `You've matched it ${raceText(h)} of the way so far.` : G.on ? "It's on. The race starts when your Crafty is ready." : G.pick === s.at ? "You picked this one." : s.r === 3 ? "Your latest Wow." : "Your latest Good. A Wow takes its place.");
  const past = logAll().filter(x => x.gh && x.gh.n >= GH.SHORT && x !== LOG.cur), best = past.reduce((a, x) => Math.max(a, x.gh.m / x.gh.n), 0);
  put($("ghostBest"), "hidden", !past.length); if (past.length) put($("ghostBest"), "text", `Closest race so far: ${Math.round(best * 100)}%. You've run ${past.length}.`);
  const key = [s && s.at, s && s.r, S.unit, S.look, G.on, G.pick, logEdits, logAll().length, racing ? Math.floor(g.p / 3) : ""].join("|"); if (key === ghostKey) return; ghostKey = key;
  put($("ghostHead"), "text", s ? `${dayName(s.at)}, ${clockText(s.at)}` : "No ghost yet");
  put($("ghostChart"), "hidden", !s); if (s) { drawRace($("ghostChart"), line, racing ? myLine(h) : null, racing ? g.p : null, { W: 340, H: 170, L: 34, R: 330, T: 14, B: 146, big: true }); $("ghostChart").setAttribute("aria-label", "The ghost's temperatures: " + line.st.map(([t, c]) => `${fmt(c)} degrees from ${mmss(t)}`).join(", ")); }
  const plan = $("ghostPlan"); clear(plan); put(plan, "hidden", !s);
  if (s) line.st.forEach(([t, c], i) => { const r = make("div", { class: "info-row" }, null, plan); make("span", {}, i ? `${mmss(t)} in` : "Starts at", r); make("span", {}, fmt(c) + "°", r); });
  if (s) { const r = make("div", { class: "info-row" }, null, plan); make("span", {}, "Stops after", r); make("span", {}, mmss(line.dur), r); }
  const list = logAll().filter(x => x !== s && x !== LOG.cur && x.r >= 2 && ghostOk(x)).slice(0, GH.PICKS), box = $("ghostList"); clear(box);
  put($("ghostOthers"), "hidden", !list.length);
  for (const x of list) {
    const row = make("div", { class: "row" }, null, box), txt = make("div", { class: "row-text" }, null, row);
    make("span", { class: "row-title" }, `${dayName(x.at)}, ${clockText(x.at)}`, txt); make("span", { class: "row-sub" }, [RATE_NAME[x.r], minsText(x.on), tempsText(x)].filter(Boolean).join(" · "), txt);
    make("button", { class: "btn small" }, "Use this", row).addEventListener("click", () => ghostPick(x));
  }
}
// Picking one by hand holds until you pick another, or the same one again to go back to the newest Wow
function ghostPick(s) {
  if (!s || !ghostOk(s)) return;
  if (G.on && LOG.cur && LOG.cur.gh) { toast("You're in a race. Turn the ghost off first, then pick another.", 4000); return; }
  G.pick = G.pick === s.at ? null : s.at; if (G.pick) store.set(KEY.ghost, String(G.pick)); else store.del(KEY.ghost);
  sound("ghost"); render();
  toast(G.pick ? `${shortDay(s.at)}, ${clockText(s.at)} is your ghost now. The ghost button beside Heat starts a race.` : "Back to your newest Wow.", 5000);
}
function drawGhostPick(s) {
  const cur = s === LOG.cur, ok = ghostOk(s) && !cur;
  put($("sessionGhost"), "disabled", !ok);
  put($("sessionGhost"), "text", G.pick === s.at ? "Your ghost. Tap to unpick it" : cur ? "Can be your ghost once it's over" : "Make this my ghost");
  const g = s.gh ? byStart(s.gh.at) : null, show = !!(g && s.gh.n >= GH.SCORE && s.gh.t0 != null);
  put($("sessionRace"), "hidden", !show); put($("sessionRaceText"), "hidden", !show);
  if (show) { const line = heatLine(g), me = heatLine(s, s.gh.t0); drawRace($("sessionRace"), line, me, Math.min(me.dur, line.dur), { W: 340, H: 150, L: 34, R: 330, T: 14, B: 126, big: true }); put($("sessionRaceText"), "text", `Against its ghost from ${shortDay(g.at)}: matched ${raceText(s.gh)} of the way.`); }
}
ghostLoad();
