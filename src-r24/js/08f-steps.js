// ---- Steps ----
// Your own ladder of temperatures: the row of buttons under the dial. Tap one and the Crafty goes there; nothing here
// ever moves by itself. When the bowl gauge says the bowl is done at the temperature you're on, the next step up is
// pointed out, because a hotter setting still gets something out of it. Several sets can be kept; one is in use.
const PL = { MAX_SETS: 8, MAX_RUNGS: 5 };
// The first three are only starting points. "Everyday" is what the three preset buttons were in earlier builds.
const PLAN_SEED = [["Everyday", { F: [365, 380, 400], C: [180, 195, 205] }], ["Flavor first", { F: [340, 360, 380, 400], C: [170, 182, 193, 205] }], ["Short one", { F: [385, 405], C: [196, 207] }]];
let P = null;
const planSeed = () => ({ v: 1, seq: 3, cur: 1, sets: PLAN_SEED.map(([name, r], i) => ({ id: i + 1, name, rungs: r[S.unit].map(fromU) })) });
const cleanName = s => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, 24);
// Coolest first, no doubles (two that read the same whole degree), inside the Crafty's range
function cleanRungs(a) {
  if (!Array.isArray(a)) return [];
  const out = [];
  for (const c of a.filter(x => typeof x === "number" && isFinite(x)).map(x => clamp(x, LIM.MIN, LIM.MAX)).sort((x, y) => x - y)) if (!out.length || Math.round(toU(c)) !== Math.round(toU(out[out.length - 1]))) out.push(c);
  return out.slice(0, PL.MAX_RUNGS);
}
function planParse(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return null; }
  if (!o || o.v !== 1 || !Array.isArray(o.sets)) return null;
  const sets = [], ids = new Set();
  for (const s of o.sets.slice(0, PL.MAX_SETS)) {
    if (!s || typeof s !== "object" || !Number.isInteger(s.id) || s.id < 1 || ids.has(s.id)) continue;
    const rungs = cleanRungs(s.rungs); if (!rungs.length) continue;
    ids.add(s.id); sets.push({ id: s.id, name: cleanName(s.name) || "Steps", rungs });
  }
  if (!sets.length) return null;
  return { v: 1, seq: Math.max(...ids, Number.isInteger(o.seq) ? o.seq : 0), cur: ids.has(o.cur) ? o.cur : sets[0].id, sets };
}
function planLoad() { const t = store.get(KEY.plans); P = (t && planParse(t)) || planSeed(); }
const planSave = () => store.set(KEY.plans, JSON.stringify(P));
const planNow = () => P.sets.find(s => s.id === P.cur) || P.sets[0];
planLoad();

const same = (a, b) => a != null && b != null && Math.round(toU(a)) === Math.round(toU(b));
// The first step hotter than where you are, or null at the top
const nextRung = () => { const t = S.target; return t == null ? null : planNow().rungs.find(c => Math.round(toU(c)) > Math.round(toU(t))) ?? null; };
const prevRung = () => { const t = S.target; return t == null ? null : [...planNow().rungs].reverse().find(c => Math.round(toU(c)) < Math.round(toU(t))) ?? null; };
const wantsNext = () => { const b = B.bowl; return !!(liveNow() && heaterOn() && b && !b.done && b.secs && nextRung() != null && bmNow(b, BL, B.prefs.fill, bowlAimC()).done); };
function stepTo(c) { if (c == null || !canTurn()) return; sound("step", c); setTarget(c, 0); }

function planPick(id) { P.cur = id; planSave(); sound("tap"); render(); }
function planAdd(name, rungs) {
  if (P.sets.length >= PL.MAX_SETS) { toast(`${PL.MAX_SETS} sets is the most it keeps. Delete one first.`, 4000); return false; }
  P.seq++; P.sets.push({ id: P.seq, name: cleanName(name) || "Steps", rungs: cleanRungs(rungs) }); P.cur = P.seq; planSave(); render(); return true;
}
function planNew() { let n = 1; while (P.sets.some(s => s.name === "Steps " + n)) n++; planAdd("Steps " + n, planNow().rungs); }
function planDelete() {
  if (P.sets.length < 2) return;
  const was = JSON.stringify(P), gone = planNow();
  P.sets = P.sets.filter(s => s !== gone); P.cur = P.sets[0].id; planSave(); render();
  toast(`Deleted ${gone.name}.`, 8000, "", { label: "Undo", run: () => { P = planParse(was) || P; planSave(); render(); } });
}
// A step moves one degree at a time and stops short of its neighbors, so the order never changes under your finger
function rungNudge(i, dir) {
  const r = planNow().rungs, u = Math.round(toU(r[i])) + dir, [lo, hi] = limU();
  const min = i ? Math.round(toU(r[i - 1])) + 1 : lo, max = i < r.length - 1 ? Math.round(toU(r[i + 1])) - 1 : hi;
  if (u < min || u > max) return;
  r[i] = fromU(u); detent(r[i]); planSave(); render();
}
function rungRemove(i) { const r = planNow().rungs; if (r.length < 2) return; r.splice(i, 1); planSave(); sound("tap"); render(); }
function rungAdd() {
  const r = planNow().rungs, hi = limU()[1]; if (r.length >= PL.MAX_RUNGS) return;
  const us = r.map(c => Math.round(toU(c))), jump = S.unit === "F" ? 15 : 8;
  let u = Math.min(us[us.length - 1] + jump, hi);
  if (us.includes(u)) { u = null; for (let i = us.length - 1; i > 0; i--) if (us[i] - us[i - 1] > 1) { u = Math.round((us[i] + us[i - 1]) / 2); break; } } // no room on top: the first gap below
  if (u == null) return;
  planNow().rungs = cleanRungs([...r, fromU(u)]); planSave(); sound("tap"); render();
}

// ---- Showing them ----
function drawSteps(canT) {
  const box = $("steps"), r = planNow().rungs, up = wantsNext() ? nextRung() : null;
  while (box.children.length > r.length) box.removeChild(box.lastChild);
  while (box.children.length < r.length) {
    const i = box.children.length, b = make("button", { class: "rung" }, null, box);
    b.addEventListener("click", () => stepTo(planNow().rungs[i]));
  }
  r.forEach((c, i) => {
    const b = box.children[i], on = canT && same(c, S.target);
    put(b, "text", fmt(c) + "°"); put(b, "disabled", !canT);
    put(b, "class", "rung" + (on ? " on" : up != null && same(c, up) ? " next" : ""));
    put(b, "--c", faceColor(c));
    put(b, "@aria-label", `Go to ${fmt(c)} degrees${on ? ", where you are" : ""}`);
  });
  if (!$("stepsSheet").hidden) drawPlans();
}
let planKey = "";
function drawPlans() {
  const box = $("planList"), cur = planNow(), key = P.sets.map(s => s.id + s.name).join("|");
  if (planKey !== key || !box.firstChild) {
    planKey = key; clear(box);
    for (const s of P.sets) { const b = make("button", { class: "plan", "data-id": s.id }, s.name, box); b.addEventListener("click", () => planPick(s.id)); }
  }
  for (const b of box.children) { const on = +b.getAttribute("data-id") === cur.id; put(b, "@class", "plan" + (on ? " on" : "")); put(b, "@aria-pressed", String(on)); }
  if (document.activeElement !== $("planName")) put($("planName"), "value", cur.name);
  const list = $("planRungs"), r = cur.rungs;
  while (list.children.length > r.length) list.removeChild(list.lastChild);
  while (list.children.length < r.length) {
    const i = list.children.length, row = make("div", { class: "rung-row" }, null, list);
    make("span", { class: "rung-dot" }, null, row);
    const n = make("div", { class: "rung-name" }, null, row); make("b", {}, "", n); make("span", {}, "", n);
    const minus = make("button", { class: "step sm" }, "\u2212", row), plus = make("button", { class: "step sm" }, "+", row), x = make("button", { class: "icon-btn" }, null, row);
    const ico = svgEl("svg", { class: "ico" }, x); svgEl("use", { href: "#i-close" }, ico);
    holdRepeat(minus, () => rungNudge(i, -1)); holdRepeat(plus, () => rungNudge(i, 1));
    x.addEventListener("click", () => rungRemove(i));
  }
  r.forEach((c, i) => {
    const row = list.children[i], [, name, minus, plus, x] = row.children, t = fmt(c);
    put(row, "--c", heatColor(c)); put(name.children[0], "text", t + "°"); put(name.children[1], "text", zoneOf(c));
    put(minus, "@aria-label", `Lower ${t} degrees`); put(plus, "@aria-label", `Raise ${t} degrees`); put(x, "@aria-label", `Remove ${t} degrees`);
    put(x, "disabled", r.length < 2);
  });
  put($("rungAdd"), "disabled", r.length >= PL.MAX_RUNGS);
  put($("rungAdd"), "text", r.length >= PL.MAX_RUNGS ? `${PL.MAX_RUNGS} steps is the most that fits` : "Add a step");
  put($("planDelete"), "disabled", P.sets.length < 2);
}
