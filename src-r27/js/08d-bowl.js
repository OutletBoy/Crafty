// ---- The bowl gauge: keeping track ----
// Watches what the Crafty reports (heater on or off, chamber temperature), adds up the heat this bowl has had, and
// shows the estimate from 08c-bowl-model.js. It only ever READS. Nothing in this file writes to the Crafty, and
// nothing here changes the temperature: that was the part of the old auto-raise that felt buggy, and it is gone.
//
// A bowl is: seconds spent at each whole °C (h), how many of those seconds were counted (secs) and how many of them
// were not actually seen (est), and a per-bowl correction (m) set by Still going. Seen seconds are measured. Unseen
// ones (the app was closed, asleep or not connected while the Crafty heated) are filled in from the Crafty's own
// shut-off countdown, and a bowl with too many of them still ends on a tap but teaches nothing.
//
// Saved on this phone only, under one key: your THC %, fill and bowl size, the bowl in progress, and the last 30
// taps. Nothing is sent anywhere. Which jar the bowl came from is kept as a number (j); names live in 08r-jars.js only.
const BG = {
  GAP: 15000,          // readings closer together than this count as watching the whole time
  SLACK: 5, RAN: 8,    // seconds of leeway on the shut-off countdown; shorter unseen runs than RAN aren't filled in
  GAP_MAX: 600,        // never fill in more than 10 minutes at once
  WAIT: 12000,         // how long to wait for a current countdown before deciding without it
  NO_LEFT: 240,        // the Crafty's usual shut-off time, for a Crafty that doesn't report its countdown
  NEW_AFTER: 600000,   // a bowl that read done, heated again 10+ minutes later: a new bowl (with a way back)
  ASK_AFTER: 1800000,  // an unfinished bowl heated again 30+ minutes later: same bowl, but the card asks
  ASK_FOR: 120,        // ...for this many seconds of heat
  SAVE: 5000,          // while heating, save at most this often
  UNDO_FOR: 120000,    // Undo for Still going and Reset is offered this long
  UNDO_HEAT: 180,      // Undo for a new bowl is offered until the new one has had this much heat...
  UNDO_STRIP: 45       // ...and on the main screen only until this much, because Bowl's done needs the spot
};
const bowlBlank = () => ({ v: 1, seq: 0, prefs: { thc: null, fill: 1, fullG: BM.FULL_G }, taps: [], bowl: null, after: null, last: null, undo: null });
let B = bowlBlank(), BL = bmLearn([]);
let bowlSavedAt = 0, bowlDirty = false, bowlUnsaved = false, bowlWaitFrom = 0;

// ---- Reading what was saved ----
// Everything read back is checked piece by piece. A piece that makes no sense is dropped, never trusted, so one bad
// value can't poison the estimate. Saved data that can't be read at all means starting fresh.
const isNum = (x, a, b) => typeof x === "number" && isFinite(x) && x >= a && x <= b;
function okHist(h) {
  if (!h || typeof h !== "object" || Array.isArray(h)) return null;
  const out = {};
  for (const b in h) {
    if (!/^\d{3}$/.test(b) || +b < BM.COOL || +b > BM.HOT || !isNum(h[b], 0, 86400)) return null;
    if (h[b] > 0) out[b] = h[b];
  }
  return out;
}
function okTap(t) {
  const h = t && typeof t === "object" ? okHist(t.h) : null;
  if (!h || (t.k !== "done" && t.k !== "more") || !isNum(t.c, LIM.MIN, LIM.MAX + 5) || !BM.FILLS.includes(t.f)) return null;
  return { k: t.k, h, c: t.c, f: t.f, b: isNum(t.b, 0, 1e9) ? t.b : 0, at: isNum(t.at, 0, 1e14) ? t.at : 0 };
}
function okHeat(x) {
  const h = x && typeof x === "object" ? okHist(x.h) : null;
  if (!h || !isNum(x.secs, 0, 1e6) || !isNum(x.est, 0, 1e6)) return null;
  return { h, secs: x.secs, est: Math.min(x.est, x.secs) };
}
function okBowl(b) {
  const heat = okHeat(b);
  if (!heat || !isNum(b.id, 0, 1e9) || !isNum(b.start, 0, 1e14)) return null;
  const d = b.done && typeof b.done === "object" && isNum(b.done.c, LIM.MIN, LIM.MAX + 5) ? b.done : null;
  return {
    id: b.id, start: b.start, ...heat, m: isNum(b.m, 0.02, 50) ? b.m : 1,
    atC: isNum(b.atC, LIM.MIN, LIM.MAX + 5) ? b.atC : null, lastOn: isNum(b.lastOn, 0, 1e14) ? b.lastOn : 0, ask: isNum(b.ask, 0, 1e6) ? b.ask : null, j: okTook(b.j),
    done: d && { at: isNum(d.at, 0, 1e14) ? d.at : 0, c: d.c, left: isNum(d.left, 0, 1) ? d.left : null, taught: d.taught === true,
      why: d.why === "short" || d.why === "unseen" ? d.why : "", was: isNum(d.was, 1, 1e5) ? d.was : null, now: isNum(d.now, 1, 1e5) ? d.now : null }
  };
}
// What a bowl took from a jar: which jar, how much it should be, and how much there really was to take
function okTook(x) { return x && typeof x === "object" && isNum(x.id, 1, 1e9) && isNum(x.want, 0, 10) && isNum(x.g, 0, 10) ? { id: x.id, want: x.want, g: x.g, free: x.free === true } : null; }
function okTaps(a) { return Array.isArray(a) ? a.map(okTap).filter(Boolean).slice(-BM.KEEP) : []; }
function bowlParse(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return null; }
  if (!o || typeof o !== "object" || o.v !== 1) return null;
  const out = bowlBlank(), p = o.prefs && typeof o.prefs === "object" ? o.prefs : {};
  if (isNum(p.thc, 0.01, 100)) out.prefs.thc = p.thc;
  if (BM.FILLS.includes(p.fill)) out.prefs.fill = p.fill;
  if (isNum(p.fullG, BM.G_LO, BM.G_HI)) out.prefs.fullG = p.fullG;
  out.taps = okTaps(o.taps);
  out.bowl = o.bowl ? okBowl(o.bowl) : null;
  out.after = o.after ? okHeat(o.after) : null;
  out.seq = Math.max(isNum(o.seq, 0, 1e9) ? Math.floor(o.seq) : 0, out.bowl ? out.bowl.id : 0);
  const l = o.last;
  // A last reading from "the future" means the phone's clock was changed; it can't be used to fill a gap
  if (l && typeof l === "object" && isNum(l.at, 0, now() + 60000) && typeof l.on === "boolean")
    out.last = { at: l.at, on: l.on, c: isNum(l.c, 0, 260) ? l.c : null, left: isNum(l.left, 0, 3600) ? l.left : null, tot: isNum(l.tot, 0, 3600) ? l.tot : 0 };
  const u = o.undo;
  if (u && typeof u === "object" && ["done", "more", "new", "auto", "reset"].includes(u.what) && isNum(u.at, 0, 1e14) && Array.isArray(u.taps)) {
    const ub = u.bowl ? okBowl(u.bowl) : null;
    if (!u.bowl || ub) out.undo = { what: u.what, at: u.at, taps: okTaps(u.taps), bowl: ub };
  }
  return out;
}
function bowlLoad() {
  const text = store.get(KEY.bowl);
  const p = text ? bowlParse(text) : null;
  B = p || bowlBlank(); // blank also after the demo, or its pretend bowl would stay
  BL = bmLearn(B.taps);
}
// Saved as it changes. While heating that's every few seconds, so closing the app mid-bowl loses almost nothing.
function bowlSave(force) {
  const t = now();
  if (!force && t >= bowlSavedAt && t - bowlSavedAt < BG.SAVE) { bowlDirty = true; return; }
  bowlSavedAt = t; bowlDirty = false;
  bowlUnsaved = !store.set(KEY.bowl, JSON.stringify(B, (k, v) => typeof v === "number" && v % 1 ? Math.round(v * 1000) / 1000 : v));
}
bowlLoad();
document.addEventListener("visibilitychange", () => { if (document.visibilityState !== "visible" && bowlDirty) bowlSave(true); });
window.addEventListener("pagehide", () => { if (bowlDirty) bowlSave(true); });
// The app open twice: the copy that isn't connected follows the one that is
window.addEventListener("storage", e => {
  if (!e || e.key !== KEY.bowl || S.connected || !e.newValue) return;
  const p = bowlParse(e.newValue);
  if (p) { B = p; BL = bmLearn(B.taps); render(); }
});

// ---- Adding up the heat ----
function bowlAdd(into, secs, c, est) {
  if (!(secs > 0) || c == null || c < BM.COOL) return;
  const b = String(Math.round(Math.min(c, BM.HOT)));
  into.h[b] = (into.h[b] || 0) + secs; into.secs += secs; if (est) into.est += secs;
}
// Heat goes to the bowl in progress. After a Bowl's done tap it's set aside, so an Undo can give it back.
function bowlCredit(secs, c, est) {
  secs = Math.min(secs, BG.GAP_MAX);
  const b = B.bowl;
  if (b && !b.done) bowlAdd(b, secs, c, est);
  else bowlAdd(B.after || (B.after = { h: {}, secs: 0, est: 0 }), secs, c, est);
}
function bowlStart(t) {
  B.seq++;
  B.bowl = { id: B.seq, start: t, h: {}, secs: 0, est: 0, m: 1, atC: null, lastOn: 0, ask: null, j: null, done: null };
  B.after = null;
}
const bowlSnap = what => ({ what, at: now(), taps: B.taps.slice(), bowl: B.bowl ? JSON.parse(JSON.stringify(B.bowl)) : null });
// What the bowl is being heated to, or will be: the Crafty's setting (plus Boost while Boost is on). With no
// connection it's what this bowl was last heated to.
function bowlAimC() {
  if (S.connected && !S.connecting) {
    const a = aimC();
    if (a != null) return heaterOn() && superOn() && S.current != null ? Math.max(a, S.current) : a;
  }
  const b = B.bowl;
  return b && b.atC != null ? b.atC : S.target != null ? S.target : BM.REF;
}
// The heater came on, at time t. The same bowl, or a new one?
function bowlHeatOn(t) {
  const b = B.bowl;
  if (!b || b.done) { if (B.undo && B.undo.what === "done") B.undo = null; bowlStart(t); return; }
  if (!b.secs) return; // a fresh bowl that was waiting for this
  const idle = t - (b.lastOn || b.start);
  if (idle >= BG.NEW_AFTER && bmNow(b, BL, B.prefs.fill, b.atC != null ? b.atC : bowlAimC()).done) { B.undo = bowlSnap("auto"); bowlStart(t); }
  else if (idle >= BG.ASK_AFTER) b.ask = b.secs;
}
function bowlExpire(t) {
  const u = B.undo; if (!u) return;
  if ((u.what === "reset" || u.what === "more") && (t - u.at > BG.UNDO_FOR || t < u.at)) B.undo = null;
  else if ((u.what === "new" || u.what === "auto") && B.bowl && B.bowl.secs > BG.UNDO_HEAT) B.undo = null;
}

// Runs on every reading from the Crafty (a watcher), so it keeps counting with the screen off.
function bowlWatch() {
  const t = now();
  bowlExpire(t);
  if (!S.connected || S.connecting || !S.seen.project) return; // not connected: nothing is measured, nothing is counted
  const on = heaterOn(), c = S.current != null ? S.current : aimC();
  const p = B.last && B.last.at <= t ? B.last : null, gap = p ? (t - p.at) / 1000 : Infinity;
  const pc = p && p.c != null ? p.c : c, pl = p && p.left != null ? p.left : BG.NO_LEFT;
  let changed = !p || p.on !== on;
  if (on) {
    if (p && p.on && t - p.at <= BG.GAP) bowlCredit(gap, c, false);          // watched the whole time: measured
    else if (p && p.on && gap <= pl + BG.SLACK) { bowlCredit(gap, c, true); changed = true; } // not watched, but its countdown hadn't run out: it stayed on
    else {
      // It came on while nobody was watching. How long ago comes from the Crafty's countdown, which has to be current.
      if (has("autoOffLeft") && t - S.autoOffAt > 4000 && gap > BG.RAN) {
        if (!bowlWaitFrom) bowlWaitFrom = t;
        if (t - bowlWaitFrom < BG.WAIT && t >= bowlWaitFrom) return;
      }
      let before = 0;
      if (p && p.on) { // the old run's tail: it can't have outlasted its countdown
        before = Math.min(pl, gap); bowlCredit(before, pc, true);
        if (B.bowl && !B.bowl.done) B.bowl.lastOn = p.at + before * 1000;
      }
      const left = has("autoOffLeft") && t - S.autoOffAt <= 4000 ? leftNow() : null, tot = totalOff();
      const ran = Math.min(left != null && tot > 0 ? Math.max(0, tot - left) : 0, p ? Math.max(0, gap - before) : BG.GAP_MAX, BG.GAP_MAX);
      bowlHeatOn(t - ran * 1000);
      if (ran > BG.RAN) bowlCredit(ran, c, true);
      changed = true;
    }
    bowlWaitFrom = 0;
    const b = B.bowl;
    if (b && !b.done) { b.lastOn = t; const a = bowlAimC(); if (a != null && a >= BM.COOL) b.atC = a; }
  } else if (p && p.on) {
    // It went off. Watched: counted up to now. Not watched: it ran until its own shut-off at the latest.
    if (t - p.at <= BG.GAP) bowlCredit(gap, pc, false);
    else {
      const tail = Math.min(pl, gap); bowlCredit(tail, pc, true);
      if (B.bowl && !B.bowl.done) B.bowl.lastOn = p.at + tail * 1000;
    }
  }
  B.last = { at: t, on, c: c == null ? null : c, left: on ? leftNow() : null, tot: totalOff() };
  if (on || changed) bowlSave(changed);
}
watchers.push(bowlWatch);

// ---- The buttons ----
// Bowl's done: the one tap that teaches. The bowl ends where the done line is, and (if enough of it was seen) the
// pace moves toward what this bowl showed.
function bowlDone() {
  const b = B.bowl; if (!b || b.done || !b.secs) return;
  // Judged against the temperature the bowl was really taken to (see bmHot), not the setting at this moment
  const hot = bmHot(b.h), c = hot != null ? hot : b.atC != null ? b.atC : bowlAimC(), was = bmFresh(BL, B.prefs.fill);
  const read = bmNow(b, BL, B.prefs.fill, c).left; // what the gauge read just before the tap
  B.undo = bowlSnap("done");
  const short = bmExposure(b.h, BL.s) < BM.MIN_E, unseen = b.est / b.secs > BM.MAX_EST, taught = !short && !unseen;
  if (taught) {
    B.taps = B.taps.filter(x => !(x.k === "more" && x.b === b.id)).concat({ k: "done", h: { ...b.h }, c, f: B.prefs.fill, b: b.id, at: now() }).slice(-BM.KEEP);
    BL = bmLearn(B.taps);
  }
  // The gauge drops to the done line. If it already read lower than the line, it stays where it was: it never jumps up.
  b.done = { at: now(), c, left: Math.min(read, Math.exp(-bmLine(c, BL.s))), taught, why: short ? "short" : unseen ? "unseen" : "", was, now: bmFresh(BL, B.prefs.fill) };
  bowlSave(true); logBowl(1); sound("bowl"); render();
  toast(bowlDoneNote(b.done), 7000, "", { label: "Undo", run: bowlUndo });
}
// Still going: the gauge said done and it isn't. This bowl steps back from the line, and the pace learns a little.
function bowlMore() {
  const b = B.bowl; if (!b || b.done || !b.secs) return;
  const aim = bowlAimC(); if (!bmNow(b, BL, B.prefs.fill, aim).done) return;
  B.undo = bowlSnap("more");
  if (b.est / b.secs <= BM.MAX_EST) {
    B.taps = B.taps.filter(x => !(x.k === "more" && x.b === b.id)).concat({ k: "more", h: { ...b.h }, c: aim, f: B.prefs.fill, b: b.id, at: now() }).slice(-BM.KEEP);
    BL = bmLearn(B.taps);
  }
  b.m = clamp(0.85 * bmLine(aim, BL.s) / (bmPace(BL, B.prefs.fill) * bmExposure(b.h, BL.s)), 0.02, 50);
  sound("tap"); bowlSave(true); render();
}
function bowlNew() {
  if (!B.bowl) return;
  B.undo = bowlSnap("new"); bowlStart(now());
  sound("tap"); bowlSave(true); render();
}
// Undo puts back what the last tap (or the automatic new bowl) changed. Heat seen since then isn't lost: it goes to
// the bowl that comes back.
function bowlUndo() {
  const u = B.undo; if (!u) return;
  B.undo = null;
  if (u.what === "done") logBowl(-1);
  if (u.what === "reset" || u.what === "more") {
    B.taps = u.taps;
    if (B.bowl && u.bowl && B.bowl.id === u.bowl.id) B.bowl.m = u.bowl.m;
  } else {
    const since = u.what === "done" ? B.after : B.bowl && (!u.bowl || B.bowl.id !== u.bowl.id) ? B.bowl : null;
    if (since && since === B.bowl) jarGive(since.j); // a bowl that never was goes back in its jar
    B.taps = u.taps; B.bowl = u.bowl; B.after = null;
    if (since && since.secs) {
      const into = B.bowl && !B.bowl.done ? B.bowl : (B.after = { h: {}, secs: 0, est: 0 });
      for (const k in since.h) into.h[k] = (into.h[k] || 0) + since.h[k];
      into.secs += since.secs; into.est += since.est;
      if (into === B.bowl && since.lastOn) { B.bowl.lastOn = Math.max(B.bowl.lastOn, since.lastOn); if (since.atC != null) B.bowl.atC = since.atC; }
    }
  }
  BL = bmLearn(B.taps);
  sound("tap"); bowlSave(true); render();
}
// Reset: forget every tap. The gauge goes back to the first guess. Your THC %, fill and bowl size stay.
function bowlReset() {
  if (!B.taps.length) return;
  B.undo = bowlSnap("reset"); B.taps = []; if (B.bowl) B.bowl.m = 1; BL = bmLearn(B.taps);
  bowlSave(true); render();
  toast("Cleared what it learned. Back to the first guess.", 8000, "", { label: "Undo", run: bowlUndo });
}
// THC % from the label. quiet: while typing, a half-typed number is simply not taken yet.
function bowlSetThc(raw, quiet) {
  const s = String(raw == null ? "" : raw).trim().replace("%", "").replace(",", ".");
  if (s === "") B.prefs.thc = null;
  else {
    const v = Number(s);
    if (!isFinite(v) || v <= 0 || v > 100) { if (!quiet) toast("THC % is the number on the label, like 22."); render(); return; }
    B.prefs.thc = Math.round(v * 100) / 100;
  }
  jarThc(B.prefs.thc); // the jar in use learns it too
  bowlSave(true); render();
}
function bowlSetFill(f) { if (!BM.FILLS.includes(f)) return; B.prefs.fill = f; sound("tap"); bowlSave(true); render(); }
function bowlSetG(dir) { B.prefs.fullG = clamp(Math.round((B.prefs.fullG + dir * 0.05) * 100) / 100, BM.G_LO, BM.G_HI); bowlSave(true); render(); }

// ---- Showing it ----
const FILL_NAME = { 0.25: "¼", 0.5: "½", 0.75: "¾", 1: "full" };
const fillName = f => f === 1 ? "full bowl" : FILL_NAME[f] + " bowl";
const about = s => mmss(Math.max(5, Math.round(s / 5) * 5));
const mgText = mg => String(mg >= 100 ? Math.round(mg / 5) * 5 : mg >= 10 ? Math.round(mg) : Math.round(mg * 10) / 10);
const refT = () => fmt(BM.REF) + "°";
function bowlLearnNote() {
  const n = BL.n;
  return n === 0 ? "First guess. Tap Done when a bowl is spent and it learns your pace."
    : n < 5 ? `Learning your pace: ${n} bowl${n === 1 ? "" : "s"} so far.` : `Tuned on your last ${n} bowls.`;
}
function bowlDoneNote(d) {
  if (!d.taught) return d.why === "short" ? "Too little heat in that bowl to learn from." : "Too much of that bowl wasn't seen, so it didn't learn from it.";
  if (d.was == null || d.now == null || Math.abs(d.was - d.now) < 5) return "Learned from it: right on your usual pace.";
  return `Learned from it: a fresh bowl now reads done in about ${about(d.now)} at ${refT()} (was ${about(d.was)}).`;
}
function drawBowl(live) {
  const b = B.bowl, P = B.prefs, heating = live && heaterOn(), aim = bowlAimC(), at = fmt(aim) + "°";
  const ended = !!(b && b.done), e = bmNow(ended ? null : b, BL, P.fill, aim);
  const tick = ended ? Math.exp(-bmLine(b.done.c, BL.s)) : e.lineLeft, left = ended ? (b.done.left != null ? b.done.left : tick) : e.left;
  const spent = !ended && e.done, some = !!(b && b.secs), pct = Math.round(left * 100) + "%";
  // The strip on the main screen: what's left, one line on when it's done, and the button that makes sense now
  // (Undo takes Bowl's done's place only for the first moments of a new bowl; the Bowl page offers it for longer)
  const auto = B.undo && B.undo.what === "auto", back = B.undo && !ended && !spent && (auto || B.undo.what === "more" || (B.undo.what === "new" && b.secs < BG.UNDO_STRIP)) ? B.undo : null;
  put($("bowlCard"), "class", "strip" + (ended ? " ended" : spent ? " spent" : heating || some ? " live" : "") + (ended || spent || back ? " tight" : ""));
  put($("bowlPct"), "text", pct);
  put($("cupFill"), "@y", String(n1(4 + 37 * (1 - left)))); // the cup is 37 tall
  put($("cupTick"), "@d", `M0 ${n1(4 + 37 * (1 - tick))}h36`);
  const up = spent && wantsNext() ? nextRung() : null;
  let line, brief; // the full sentence for the Bowl page, and what fits on the strip
  if (ended) line = brief = `Done at ${fmt(b.done.c)}°`;
  else if (spent) { line = `Should be done at ${at}`; brief = up != null ? `Done? Try ${fmt(up)}°` : `Looks done at ${at}`; }
  else if (e.secs === Infinity) line = brief = `Hardly moves below ${fmt(BM.COOL)}°`;
  else if (heating) { brief = `Done in about ${mmss(Math.ceil(e.secs))}`; line = `${brief} at ${at}`; }
  else if (!some) line = brief = `Fresh bowl: about ${about(e.secs)} at ${at}`;
  else { brief = `Paused, about ${about(e.secs)} left`; line = `${brief} at ${at}`; }
  put($("bowlLine"), "text", brief);
  const canDone = some && !ended, canNew = ended || some;
  put($("bowlDoneBtn"), "hidden", !canDone || !!back);
  put($("bowlDoneBtn"), "class", "btn small" + (spent ? " primary" : ""));
  put($("bowlDoneBtn"), "text", spent ? "Done" : "Bowl's done"); // two buttons share the space once it looks done
  put($("bowlMoreBtn"), "hidden", !spent);
  put($("bowlNewBtn"), "hidden", !ended);
  put($("bowlUndoBtn"), "hidden", !back);
  put($("bowlUndoBtn"), "text", auto ? "Same bowl" : "Undo");
  put($("bowlBtns"), "hidden", !canDone && !ended && !back);

  // The Bowl sheet
  put($("bowlPctBig"), "text", pct);
  put($("bowlLineBig"), "text", line);
  const mg = bmMg(left, P);
  put($("bowlMg"), "hidden", mg == null);
  if (mg != null) put($("bowlMg"), "text", `about ${mgText(mg)} mg`);
  put($("bowlFill"), "width", Math.round(left * 1000) / 10 + "%");
  put($("bowlTick"), "left", Math.round(tick * 1000) / 10 + "%");
  put($("bowlBar"), "@aria-valuenow", String(Math.round(left * 100)));
  let note;
  if (ended) note = bowlDoneNote(b.done);
  else if (auto) note = "Started a new bowl, since the last one looked done.";
  else if (live && !has("project")) note = "This Crafty's firmware doesn't report its heater, so the gauge can't count.";
  else if (b && b.ask != null && b.secs < b.ask + BG.ASK_FOR) note = "Carrying on with the bowl from before. Tap New bowl if you refilled.";
  else if (!live && some) note = "Not connected, so it isn't counting.";
  else if (spent) note = "Tap Bowl's done if it's spent, or Not yet if there's still vapor. That's how it learns.";
  else if (some && b.est / b.secs > BM.MAX_EST) note = "Part of this bowl wasn't seen, so this one is rougher.";
  else note = bowlLearnNote();
  put($("bowlNote"), "text", note);
  put($("bowlMore2"), "hidden", !spent);
  put($("bowlDone2"), "disabled", !canDone);
  put($("bowlDone2"), "class", "btn" + (spent ? " primary" : ""));
  const u = B.undo && B.undo.what !== "reset" ? B.undo : null;
  put($("bowlNew2"), "text", u ? (auto ? "Same bowl as before" : "Undo") : "New bowl");
  put($("bowlNew2"), "disabled", !u && !canNew);
  if (document.activeElement !== $("bowlThc")) put($("bowlThc"), "value", P.thc == null ? "" : String(P.thc));
  for (const f of BM.FILLS) { put($("bowlF" + f * 100), "class", "seg-btn" + (P.fill === f ? " on" : "")); put($("bowlF" + f * 100), "@aria-pressed", String(P.fill === f)); }
  put($("bowlGVal"), "text", P.fullG.toFixed(2) + " g");
  put($("bowlGMinus"), "disabled", P.fullG <= BM.G_LO);
  put($("bowlGPlus"), "disabled", P.fullG >= BM.G_HI);
  const start = bmMg(1, P);
  put($("bowlStartMg"), "text", start == null ? "Add the THC % to see milligrams. Without it the gauge shows percent only." : `A ${fillName(P.fill)} at ${P.thc}% starts with about ${mgText(start)} mg of THC.`);
  const fresh = about(bmFresh(BL, P.fill)), fitted = Math.abs(BL.s - BM.SLOPE) > 0.004;
  put($("bowlLearned"), "text", BL.n === 0
    ? `Nothing yet. It's using a first guess: a fresh bowl reads done in about ${fresh} at ${refT()}.`
    : `From your last ${BL.n} bowl${BL.n === 1 ? "" : "s"}: a fresh ${fillName(P.fill)} reads done in about ${fresh} at ${refT()}.` +
      (fitted ? ` Your bowls put heat's effect at about ${Math.round((Math.exp(BL.s * 25 / 9) - 1) * 100)}% faster per 5 °F (the lab number is 26%).` : ""));
  put($("bowlReset"), "disabled", !B.taps.length);
  put($("bowlStoreNote"), "hidden", !bowlUnsaved);
}
function wireBowl() {
  on("bowlOpen", "click", () => openSheet("bowlSheet"));
  on("bowlClose", "click", () => closeSheet("bowlSheet"));
  on("bowlDoneBtn", "click", bowlDone);
  on("bowlMoreBtn", "click", bowlMore);
  on("bowlNewBtn", "click", bowlNew);
  on("bowlUndoBtn", "click", bowlUndo);
  on("bowlDone2", "click", bowlDone);
  on("bowlMore2", "click", bowlMore);
  on("bowlNew2", "click", () => B.undo && B.undo.what !== "reset" ? bowlUndo() : bowlNew());
  on("bowlThc", "input", e => bowlSetThc(e.target.value, true));
  on("bowlThc", "change", e => bowlSetThc(e.target.value, false));
  for (const f of BM.FILLS) on("bowlF" + f * 100, "click", () => bowlSetFill(f));
  on("bowlGMinus", "click", () => bowlSetG(-1));
  on("bowlGPlus", "click", () => bowlSetG(1));
  on("bowlReset", "click", bowlReset);
}
