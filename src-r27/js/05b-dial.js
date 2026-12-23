// ---- The dial: shape and drawing ----
// A 270° ring. The top three quarters of it cover 160 to 210 °C (320 to 410 °F), where every real setting lives, so one
// degree is a comfortable distance under a thumb; everything cooler is squeezed into the first stretch. The labels on
// the ring make that scale visible. Ticks light up in their own heat color as the chamber climbs past them.
const DIAL = { cx: 180, cy: 178, r: 152, a0: 135, sweep: 270, knee: 160, kneeAt: 0.2, grab: [112, 184] };
const dialPos = c => c <= DIAL.knee ? DIAL.kneeAt * clamp((c - LIM.MIN) / (DIAL.knee - LIM.MIN), 0, 1) : DIAL.kneeAt + (1 - DIAL.kneeAt) * clamp((c - DIAL.knee) / (LIM.MAX - DIAL.knee), 0, 1);
const dialTemp = p => p <= DIAL.kneeAt ? LIM.MIN + p / DIAL.kneeAt * (DIAL.knee - LIM.MIN) : DIAL.knee + (p - DIAL.kneeAt) / (1 - DIAL.kneeAt) * (LIM.MAX - DIAL.knee);
const dialAngle = c => DIAL.a0 + DIAL.sweep * dialPos(c);
// Puts a knob at an angle, or hides it (null). It has to be a CSS rotation with its origin in the middle of the dial (see
// .knob): the svg way, rotate(angle x y), cuts the corner when it is animated and slides off the ring. One that was
// hidden appears in its place instead of flying there.
function placeKnob(el, cls, angle, extra = "") {
  if (angle != null) { put(el, "transform", `rotate(${n1(angle)}deg)`); if (/ off/.test(el.getAttribute("class"))) el.getBoundingClientRect(); } // asking for its place settles it there, before the animation is back on
  put(el, "@class", cls + (angle == null ? " off" : "") + extra);
}
const polar = (deg, r, cx = DIAL.cx, cy = DIAL.cy) => { const a = deg * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
const n1 = v => Math.round(v * 10) / 10;
function arcPath(a, b, r, cx = DIAL.cx, cy = DIAL.cy) {
  const [x0, y0] = polar(a, r, cx, cy), [x1, y1] = polar(b, r, cx, cy);
  return `M${n1(x0)} ${n1(y0)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${n1(x1)} ${n1(y1)}`;
}
const SVGNS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs, parent, text) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}
const clear = el => { while (el.firstChild) el.removeChild(el.firstChild); };

// Which temperatures get a tick, in your unit: close together in the useful range, sparse below it
function dialMarks() {
  const F = S.unit === "F", out = [], fine = F ? 2 : 1, long = F ? 10 : 5;
  for (let u = F ? 120 : 50; u < (F ? 320 : 160); u += F ? 20 : 10) out.push({ u, big: false });
  for (let u = F ? 320 : 160; u <= (F ? 410 : 210); u += fine) out.push({ u, big: u % long === 0, label: F ? (u - 330) % 20 === 0 : u % 10 === 0 });
  return out.map(m => ({ ...m, c: fromU(m.u) }));
}
let dialTicks = [], dialKey = "";
// Builds the ticks and labels once per unit and look; after that only their classes change.
function dialPaint() {
  const key = S.unit + S.look;
  if (key === dialKey) return;
  dialKey = key;
  const g = $("dialTicks"), l = $("dialLabels");
  clear(g); clear(l); dialTicks = [];
  for (const m of dialMarks()) {
    const a = dialAngle(m.c), r1 = DIAL.r + 10, r0 = m.big ? DIAL.r - 14 : DIAL.r - 5;
    const [x0, y0] = polar(a, r0), [x1, y1] = polar(a, r1);
    const el = svgEl("line", { x1: n1(x0), y1: n1(y0), x2: n1(x1), y2: n1(y1), class: "tick" }, g);
    el.style.setProperty("--c", heatColor(m.c));
    dialTicks.push({ el, c: m.c, big: m.big });
    if (m.label) { const [x, y] = polar(a, DIAL.r - 28); svgEl("text", { x: n1(x), y: n1(y + 4.5), class: "dial-label" }, l, String(m.u)); }
  }
}
function drawDial(live) {
  dialPaint();
  const cur = live && S.current != null ? S.current : null, aim = live ? aimC() : null;
  for (const t of dialTicks) {
    const lit = cur != null && t.c <= cur + 0.3, ahead = !lit && aim != null && t.c <= aim + 0.3 && heaterOn();
    put(t.el, "@class", "tick" + (t.big ? " big" : "") + (lit ? " lit" : ahead ? " ahead" : ""));
  }
  const showKnob = live && aim != null;
  placeKnob($("dialKnob"), "knob", showKnob ? dialAngle(aim) : null, dragging ? " held" : "");
}

// ---- Turning the dial ----
// Put a thumb anywhere on the ring and turn. It moves by how far you turn, not to where you touched, so a stray touch
// never jumps the temperature. Each whole degree gives a click you can feel and hear. The Crafty gets the number once
// you pause or let go.
const TURN = { id: null, last: 0, pos: 0, from: 0, moved: false, tip: false };
function dialPoint(e) {
  const box = $("dial").getBoundingClientRect(), k = 360 / (box.width || 1);
  const x = (e.clientX - box.left) * k - DIAL.cx, y = (e.clientY - box.top) * k - DIAL.cy;
  return { r: Math.hypot(x, y), a: Math.atan2(y, x) * 180 / Math.PI };
}
const canTurn = () => S.connected && !S.connecting && has("target") && S.target != null;
function turnStart(e) {
  if (TURN.id != null && e.isPrimary) turnEnd({ pointerId: TURN.id }); // the first finger down again: the end of the last turn got lost
  if (TURN.id != null || !canTurn()) return;
  const p = dialPoint(e);
  if (p.r < DIAL.grab[0]) return; // the middle belongs to the big view
  TURN.id = e.pointerId; TURN.last = p.a; TURN.pos = TURN.from = dialPos(S.target); TURN.moved = false;
  try { $("dialGrab").setPointerCapture(e.pointerId); } catch (x) {}
  if (e.preventDefault) e.preventDefault();
}
function turnMove(e) {
  if (e.pointerId !== TURN.id) return;
  const p = dialPoint(e);
  let d = p.a - TURN.last; if (d > 180) d -= 360; if (d < -180) d += 360;
  TURN.last = p.a;
  // Overshooting an end doesn't build up slack: turning back responds straight away
  TURN.pos = clamp(TURN.pos + d / DIAL.sweep, 0, 1);
  if (!TURN.moved && Math.abs(TURN.pos - TURN.from) * DIAL.sweep < 2) return; // a tap, not a turn
  if (!TURN.moved) { TURN.moved = true; dragging = true; }
  const before = Math.round(toU(S.target)), c = snapC(dialTemp(TURN.pos)), after = Math.round(toU(c));
  if (after !== before) { detent(c); setTarget(c, 400); } else render();
}
// Chrome reads a finger that slides over a page as a scroll, takes it away (pointercancel) and, on a pull down, reloads
// the page. touch-action in styles.css is what stops that. This is the second lock on the same door: a move that turns
// the dial is never the browser's to use.
function turnHold(e) { if (TURN.id != null && e.cancelable) e.preventDefault(); }
function turnEnd(e) {
  if (e.pointerId !== TURN.id) return;
  TURN.id = null; dragging = false;
  if (TURN.moved) setTarget(S.target, 150);
  else if (!TURN.tip) { TURN.tip = true; toast("Turn the ring to change the temperature.", 3000); }
  render();
}
