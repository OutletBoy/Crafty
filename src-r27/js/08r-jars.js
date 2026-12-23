// ---- Jar shelf ----
// Your strains as jars on a shelf. Tap one and it's what is in the bowl: its THC % fills in, each bowl you heat comes out
// of it, and it shows about how many bowls are left. Names are kept on this phone and nowhere else: not in the page,
// not in the log's entries (those hold a number), not in the pictures you save. A backup file does hold them.
//
// Bowls left = what you said was in the jar, minus a bowl's worth (fill x full bowl, both from the Bowl page) for every
// bowl heated for half a minute or more. It's an estimate: a pinch more or less in each bowl adds up.
const JR = { MAX: 24, NAME: 40, G_MAX: 500, TAKE: 30, BAGS: [1, 3.5, 7, 14, 28] };
const OLD_STRAINS = "crafty-strains"; // where the app's older builds (r15 to r19) kept strains. Only ever read
const jarsBlank = () => ({ v: 1, seq: 0, cur: null, old: false, list: [] });
let J = jarsBlank(), jarOpen = null; // jarOpen: the jar on the page ("new" for one not on the shelf yet)

const jarText = (s, n = JR.NAME) => typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "";
const jarKey = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, ""); // "Sour-Moose" and "sour moose" are one jar
function jarsParse(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return null; }
  if (!o || o.v !== 1 || !Array.isArray(o.list)) return null;
  const out = jarsBlank(), ids = new Set();
  for (const x of o.list) {
    if (!x || typeof x !== "object" || !Number.isInteger(x.id) || !isNum(x.id, 1, 1e9) || ids.has(x.id) || out.list.length >= JR.MAX) continue;
    const name = jarText(x.name); if (!name) continue;
    ids.add(x.id); const left = isNum(x.left, 0, JR.G_MAX) ? x.left : null;
    out.list.push({ id: x.id, name, thc: isNum(x.thc, 0.01, 100) ? x.thc : null, left, full: left == null ? null : isNum(x.full, left, JR.G_MAX) ? x.full : Math.max(left, 0.01), n: isNum(x.n, 0, 1e6) ? Math.round(x.n) : 0 });
  }
  out.seq = Math.max(0, ...ids, Number.isInteger(o.seq) && isNum(o.seq, 0, 1e9) ? o.seq : 0); out.cur = ids.has(o.cur) ? o.cur : null; out.old = o.old === true;
  return out;
}
const round2 = (k, v) => typeof v === "number" && v % 1 ? Math.round(v * 1000) / 1000 : v;
function jarSave() { jarEdits++; logEdits++; return store.set(KEY.jars, JSON.stringify(J, round2)); }
let jarEdits = 0;
function jarLoad() { const t = store.get(KEY.jars); J = (t && jarsParse(t)) || jarsBlank(); jarEdits++; }
const jarOf = id => J.list.find(j => j.id === id) || null, jarNow = () => jarOf(J.cur);
const jarName = id => { const j = id == null ? null : jarOf(id); return j ? j.name : ""; };
const bowlG = () => B.prefs.fullG * B.prefs.fill;
const bowlsLeft = j => j.left == null ? null : j.left / bowlG();
function leftText(j) {
  const n = bowlsLeft(j); if (n == null) return "";
  return n < 0.25 ? "empty" : n < 1.5 ? "last bowl" : `about ${Math.round(n)} bowls`;
}

// ---- Bowls come out of the jar ----
// b.j is what the bowl in progress took. Changing the jar or the fill halfway puts it back and takes it again. free: you
// said what's in the jar while this bowl was already out of it, so it takes nothing more.
function jarGive(t) { const j = t && jarOf(t.id); if (!j) return; if (j.left != null) j.left = Math.min(j.left + t.g, j.full); j.n = Math.max(0, j.n - 1); jarSave(); }
function jarWatch() {
  const c = LOG.cur, id = J.cur; if (c && c.lastOn && id != null && c.j !== id) c.j = id;
  const b = B.bowl; if (!b || b.done || b.secs < JR.TAKE) return;
  const j = jarNow(), g = bowlG(), t = b.j; if (!j ? !t : t && t.id === j.id && (t.free || Math.abs(t.want - g) < 1e-6)) return;
  if (t) jarGive(t);
  if (t && c && c.j === t.id) { c.j = j ? j.id : null; logSave(true); } // the session goes along with its bowl
  b.j = null;
  if (j) { const take = j.left == null ? 0 : Math.min(j.left, g); if (j.left != null) j.left -= take; j.n++; b.j = { id: j.id, want: g, g: take, free: false }; jarSave(); }
  bowlSave(true);
}
watchers.push(jarWatch);

// ---- Using and changing jars ----
function jarUse(id) {
  const j = jarOf(id); if (!j || J.cur === id) return;
  const b = B.bowl, mid = b && !b.done && b.secs >= 60;
  J.cur = id; B.prefs.thc = j.thc; jarSave(); bowlSave(true); sound("tap"); render();
  if (mid) toast(`This bowl counts as ${j.name} now. Fresh bowl?`, 6000, "", { label: "New bowl", run: bowlNew });
}
function jarStop() { if (J.cur == null) return; J.cur = null; B.prefs.thc = null; jarSave(); bowlSave(true); sound("tap"); render(); }
function jarThc(v) { const j = jarNow(); if (j && j.thc !== v) { j.thc = v; jarSave(); } } // typed on the Bowl page: the jar in use learns it
const decimal = raw => { const s = String(raw == null ? "" : raw).trim().replace(/[%g]/gi, "").replace(",", ".").trim(); return s === "" ? null : Number(s); };
function jarAmount(j, g) {
  j.left = g; j.full = g == null ? null : Math.max(g, 0.01);
  if (B.bowl && B.bowl.j && B.bowl.j.id === j.id && !B.bowl.done) { B.bowl.j.g = 0; B.bowl.j.free = true; bowlSave(true); }
}
// The jar page works on a draft for a new jar, and straight on the jar for one that's on the shelf
let draft = null;
const jarPage = () => jarOpen === "new" ? draft : jarOf(jarOpen);
function jarOpenPage(id) {
  if (id === "new" && J.list.length >= JR.MAX) { toast(`${JR.MAX} jars is the most that fits. Take one off first.`, 4000); return; }
  jarOpen = id; draft = id === "new" ? { id: null, name: "", thc: null, left: null, full: null, n: 0 } : null; openSheet("jarSheet");
}
function jarSetName(raw) {
  const j = jarPage(); if (!j) return; const name = jarText(raw);
  if (jarOpen === "new") { draft.name = name; return; }
  const other = J.list.find(x => x !== j && jarKey(x.name) === jarKey(name));
  if (!name || other) { toast(other ? `You already have a jar called ${other.name}.` : "A jar needs a name.", 4000); render(); return; }
  j.name = name; jarSave(); render();
}
function jarSetThc(raw, quiet) {
  const j = jarPage(); if (!j) return; const v = decimal(raw);
  if (v !== null && !(v > 0 && v <= 100)) { if (!quiet) toast("THC % is the number on the label, like 22."); render(); return; }
  j.thc = v === null ? null : Math.round(v * 100) / 100;
  if (jarOpen !== "new") { if (J.cur === j.id) { B.prefs.thc = j.thc; bowlSave(true); } jarSave(); }
  render();
}
function jarSetLeft(raw, quiet) {
  const j = jarPage(); if (!j) return; const v = decimal(raw);
  if (v !== null && !(v >= 0 && v <= JR.G_MAX)) { if (!quiet) toast("That's how many grams are in the jar, like 3.5."); render(); return; }
  jarAmount(j, v === null ? null : Math.round(v * 100) / 100); if (jarOpen !== "new") jarSave();
  render();
}
function jarAdd() {
  if (jarOpen !== "new" || !draft) return;
  jarSetName($("jarName").value); const have = J.list.find(x => jarKey(x.name) === jarKey(draft.name));
  if (!draft.name) { toast("Give it a name first.", 3000); $("jarName").focus(); return; }
  if (have) { toast(`You already have a jar called ${have.name}.`, 4000); return; }
  J.seq++; const j = { ...draft, id: J.seq }; J.list.push(j); draft = null; jarSave(); closeSheet("jarSheet"); jarUse(j.id); render();
  if ($("toast").hidden) toast(`${j.name} is on the shelf and in the bowl.`, 3500);
}
function jarDelete() {
  const j = jarOf(jarOpen); if (!j) return;
  const was = JSON.stringify(J), thc = B.prefs.thc;
  J.list = J.list.filter(x => x !== j); if (J.cur === j.id) { J.cur = null; B.prefs.thc = null; bowlSave(true); }
  jarSave(); closeSheet("jarSheet"); render();
  toast(`Took ${j.name} off the shelf.`, 8000, "", { label: "Undo", run: () => { const o = jarsParse(was); if (o) { J = o; if (J.cur === j.id) { B.prefs.thc = thc; bowlSave(true); } jarSave(); render(); } } });
}

// ---- Strains from the older app ----
// Builds r15 to r19 had strain profiles. If they're still on this phone, one tap copies names and THC % onto the shelf.
// The old entry itself is never changed or removed. Not offered in the demo, where nothing of yours is shown.
let oldMemo = null;
function oldStrains() {
  if (S.demo || J.old) return [];
  if (!oldMemo) {
    oldMemo = [];
    try {
      const o = JSON.parse(localStorage.getItem(OLD_STRAINS));
      for (const s of o && Array.isArray(o.list) ? o.list : []) {
        const name = jarText(s && s.name); if (!jarKey(name)) continue;
        const bs = (Array.isArray(s.batches) ? s.batches : []).filter(b => b && isNum(b.thc, 0.01, 100)), use = bs.find(b => o.active && b.id === o.active.b) || bs[bs.length - 1];
        if (!oldMemo.some(x => jarKey(x.name) === jarKey(name))) oldMemo.push({ name, thc: use ? use.thc : null });
      }
    } catch (e) {}
  }
  return oldMemo.filter(x => !J.list.some(j => jarKey(j.name) === jarKey(x.name)));
}
function jarImport() {
  const all = oldStrains(), room = JR.MAX - J.list.length, list = all.slice(0, room); if (!list.length) return;
  const was = JSON.stringify(J);
  for (const x of list) { J.seq++; J.list.push({ id: J.seq, name: x.name, thc: x.thc, left: null, full: null, n: 0 }); }
  J.old = true; jarSave(); sound("step"); render();
  toast(`Added ${list.length} jar${list.length === 1 ? "" : "s"}. Open one to say how much is in it.`, 7000, "", { label: "Undo", run: () => { const o = jarsParse(was); if (o) { J = o; jarSave(); render(); } } });
}

// ---- Showing it ----
const initials = s => (s.match(/[\p{L}\p{N}]+/gu) || ["?"]).slice(0, 2).map(w => [...w][0]).join("").toUpperCase();
// A glass jar with a lid, filled as far as it's full. No amount given: a faint hint of a fill
function drawJar(svg, j) {
  clear(svg); svg.setAttribute("viewBox", "0 0 64 72");
  const p = j.left == null ? null : clamp(j.left / Math.max(j.full, 0.01), 0, 1), top = 17, h = 49, y = p == null ? top + 12 : top + h * (1 - (p > 0 ? 0.06 + 0.88 * p : 0));
  svgEl("rect", { x: 9, y: 13, width: 46, height: 55, rx: 11, class: "jar-back" }, svg);
  if (p !== 0) svgEl("path", { d: `M9 ${n1(y)}q5.8-4 11.5 0t11.5 0 11.5 0 11.5 0V57a11 11 0 0 1-11 11H20a11 11 0 0 1-11-11Z`, class: "jar-herb" + (p == null ? " faint" : "") }, svg);
  svgEl("rect", { x: 9, y: 13, width: 46, height: 55, rx: 11, class: "jar-glass" }, svg);
  svgEl("rect", { x: 13, y: 4, width: 38, height: 11, rx: 4, class: "jar-lid" }, svg);
  svgEl("rect", { x: 18, y: 32, width: 28, height: 20, rx: 4, class: "jar-label" }, svg);
  svgEl("text", { x: 32, y: 46.5, "text-anchor": "middle", class: "jar-init" }, svg, j.initials || initials(j.name));
}
let shelfKey = "";
function drawShelf() {
  const box = $("shelf"), cur = jarNow(), olds = oldStrains();
  const key = [jarEdits, J.cur, S.look, bowlG()].join("|");
  if (key !== shelfKey || !box.firstChild) {
    shelfKey = key; const held = document.activeElement && box.contains(document.activeElement) ? document.activeElement.getAttribute("data-jar") : null; clear(box);
    for (const j of J.list) {
      const on = j.id === J.cur, b = make("button", { class: "jar" + (on ? " on" : ""), "data-jar": j.id, "aria-pressed": String(on), "aria-label": `${j.name}${j.thc != null ? `, ${j.thc}% THC` : ""}${leftText(j) ? ", " + leftText(j) : ""}${on ? ", in the bowl" : ""}` }, null, box);
      drawJar(svgEl("svg", { class: "jar-art", "aria-hidden": "true" }, b), j);
      make("span", { class: "jar-name" }, j.name, b); make("span", { class: "jar-sub" }, leftText(j) || (j.thc != null ? j.thc + "%" : "\u00a0"), b);
      b.addEventListener("click", () => J.cur === j.id ? jarOpenPage(j.id) : jarUse(j.id));
    }
    const add = make("button", { class: "jar add", "data-jar": "new", "aria-label": "Add a jar" }, null, box), art = svgEl("svg", { class: "jar-art", viewBox: "0 0 64 72", "aria-hidden": "true" }, add);
    svgEl("rect", { x: 9, y: 13, width: 46, height: 55, rx: 11, class: "jar-new" }, art); svgEl("path", { d: "M32 31v19M22.5 40.5h19", class: "jar-plus" }, art);
    make("span", { class: "jar-name" }, "Add a jar", add); make("span", { class: "jar-sub" }, "\u00a0", add); add.addEventListener("click", () => jarOpenPage("new"));
    for (let i = J.list.length + 1; i % 3; i++) make("div", { class: "jar-gap", "aria-hidden": "true" }, null, box);
    if (held) { const again = box.querySelector(`[data-jar="${held}"]`); if (again) again.focus({ preventScroll: true }); }
  }
  put($("jarNow"), "hidden", !cur);
  if (cur) { put($("jarNowName"), "text", cur.name); put($("jarNowSub"), "text", [cur.thc != null ? `${cur.thc}% THC` : "THC % not set", leftText(cur) ? leftText(cur) + (bowlsLeft(cur) >= 1.5 ? " left" : "") : "say how much is in it to see bowls left"].join(" · ")); }
  put($("shelfHelp"), "hidden", !!J.list.length);
  put($("jarOld"), "hidden", !olds.length); if (olds.length) put($("jarOld"), "text", `Bring in ${olds.length} strain${olds.length === 1 ? "" : "s"} from the older app`);
}
function drawJarPage() {
  const j = jarPage(), fresh = jarOpen === "new"; if (!j) return;
  const typing = document.activeElement, n = bowlsLeft(j);
  put($("jarTitle"), "text", fresh ? "New jar" : j.name);
  if (typing !== $("jarName")) put($("jarName"), "value", j.name);
  if (typing !== $("jarThc")) put($("jarThc"), "value", j.thc == null ? "" : String(j.thc));
  if (typing !== $("jarLeft")) put($("jarLeft"), "value", j.left == null ? "" : String(Math.round(j.left * 100) / 100));
  drawJar($("jarBig"), { ...j, initials: j.name ? initials(j.name) : "?" });
  put($("jarBowls"), "text", n == null ? "Say how much is in it" : n < 0.25 ? "Empty" : n < 1.5 ? "Your last bowl" : `About ${Math.round(n)} bowls`);
  put($("jarBowlsSub"), "text", n == null ? "Then it counts the bowls left." : `An estimate, at ${bowlG().toFixed(2)} g for ${B.prefs.fill === 1 ? "a full bowl" : `a ${FILL_NAME[B.prefs.fill]} bowl`}.${j.n ? ` ${j.n} heated from it so far.` : ""}`);
  const mine = fresh ? [] : rated().filter(s => s.j === j.id), m = mine.length >= SW.NEED ? sweetMap(mine) : null;
  put($("jarBest"), "hidden", !(m && m.peak != null)); if (m && m.peak != null) put($("jarBest"), "text", `You like this one best at ${fmt(m.peak)}°, going by ${m.n} rated sessions.`);
  put($("jarAdd"), "hidden", !fresh); put($("jarOwn"), "hidden", fresh);
  const on = !fresh && J.cur === j.id; put($("jarUseBtn"), "text", on ? "Don't use a jar" : "Put it in the bowl"); put($("jarUseBtn"), "class", "btn" + (on ? " ghost" : " primary"));
}
function wireJars() {
  on("jarEdit", "click", () => J.cur != null && jarOpenPage(J.cur));
  on("jarClose", "click", () => closeSheet("jarSheet"));
  on("jarOld", "click", jarImport);
  on("jarName", "change", e => jarSetName(e.target.value));
  on("jarThc", "input", e => jarSetThc(e.target.value, true)); on("jarThc", "change", e => jarSetThc(e.target.value, false));
  on("jarLeft", "input", e => jarSetLeft(e.target.value, true)); on("jarLeft", "change", e => jarSetLeft(e.target.value, false));
  for (const g of JR.BAGS) make("button", { class: "chip" }, `${g} g`, $("jarBags")).addEventListener("click", () => { jarSetLeft(g); sound("tap"); });
  on("jarAdd", "click", jarAdd);
  on("jarUseBtn", "click", () => { if (J.cur === jarOpen) jarStop(); else { jarUse(jarOpen); closeSheet("jarSheet"); } });
  on("jarDelete", "click", jarDelete);
}
jarLoad();
