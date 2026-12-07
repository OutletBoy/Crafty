// ---- Screen helpers ----
// Lookups are cached, and put() only touches the page when a value really changed. render() asks for one redraw per
// frame, so a burst of Bluetooth readings costs one redraw.
const EL = {};
const $ = id => EL[id] || (EL[id] = document.getElementById(id));
const memo = new WeakMap();
function put(el, k, v) {
  // Checkboxes and sliders also change under your finger, so they're compared with what the page shows right now
  if (k === "checked" || k === "value") { if (el[k] !== v) el[k] = v; return; }
  let m = memo.get(el); if (!m) memo.set(el, m = {});
  if (m[k] === v) return;
  m[k] = v;
  if (k === "text") el.textContent = v;
  else if (k === "class") el.className = v;
  else if (k === "hidden" || k === "disabled") el[k] = v;
  else if (k[0] === "@") el.setAttribute(k.slice(1), v);
  else el.style[k] = v;
}
let booted = false, framePending = false;
const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : f => setTimeout(f, 16);
function render() {
  if (!booted || framePending) return;
  framePending = true;
  raf(() => { framePending = false; draw(); });
}
// One message at a time at the bottom. Errors stay until you tap OK; other messages fade on their own.
let toastT = null;
function toast(msg, ms = 3500, kind = "") {
  $("toastText").textContent = msg;
  $("toast").className = "toast" + (kind ? " " + kind : "");
  $("toast").hidden = false;
  clearTimeout(toastT);
  if (ms) toastT = setTimeout(() => { $("toast").hidden = true; }, ms);
}
const fail = msg => { toast(msg, 0, "err"); buzz([30, 40, 30]); };
const hideToast = () => { clearTimeout(toastT); $("toast").hidden = true; };
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
