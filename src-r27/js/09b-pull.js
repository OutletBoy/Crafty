// ---- No pull-to-refresh ----
// On Android, a pull down with nothing above to scroll to makes Chrome reload the page, and a reload drops the Crafty.
// styles.css switches that off (overscroll-behavior on html, touch-action on the dial). This is a second lock that needs
// neither, and it holds wherever the finger comes down: a pull like that is answered here, so Chrome never gets it.
// Everything else a finger does is left alone: scrolling a page, dragging a slider, pinching, tapping.
const PULL = { x: 0, y: 0, ours: null, el: null }; // ours: null until the first move shows which way it goes
const LOUD = { passive: false }; // Chrome only lets a listener say no if it's told so up front
function roomAbove(el) {
  for (; el && el !== document; el = el.parentNode) if (el.scrollTop > 0) return true;
  const page = document.scrollingElement || document.documentElement;
  return page.scrollTop > 0;
}
function pullStart(e) {
  const t = e.touches && e.touches.length === 1 ? e.touches[0] : null;
  PULL.ours = t ? null : false; // two fingers are a pinch
  if (t) { PULL.x = t.clientX; PULL.y = t.clientY; }
  // A finger's moves go to the element it came down on, and to nothing else if a redraw has thrown that element away in
  // the meantime (the degree sign, say). So listen there as well, not only on the page.
  if (PULL.el) PULL.el.removeEventListener("touchmove", pullMove, LOUD);
  PULL.el = e.target; PULL.el.addEventListener("touchmove", pullMove, LOUD);
}
function pullMove(e) {
  const t = e.touches && e.touches[0]; if (!t) return;
  if (PULL.ours === null) {
    const dx = t.clientX - PULL.x, dy = t.clientY - PULL.y;
    if (!dx && !dy) return;
    const across = Math.abs(dx) / (e.target.type === "range" ? 1 : 2); // a slider keeps every drag that's more sideways than down
    PULL.ours = dy > 0 && dy > across && !roomAbove(e.target);
  }
  if (PULL.ours && e.cancelable) e.preventDefault();
}
function wirePull() {
  document.addEventListener("touchstart", pullStart, { passive: true });
  document.addEventListener("touchmove", pullMove, LOUD);
}
