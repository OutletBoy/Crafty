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
  else if (k === "hidden") { if (el.namespaceURI === "http://www.w3.org/2000/svg") { if (v) el.setAttribute("hidden", ""); else el.removeAttribute("hidden"); } else el.hidden = v; } // drawings have no .hidden of their own
  else if (k === "disabled") el[k] = v;
  else if (k[0] === "-") el.style.setProperty(k, v);
  else if (k[0] === "@") el.setAttribute(k.slice(1), v);
  else el.style[k] = v;
}
let booted = false, framePending = false;
const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : f => setTimeout(f, 16);
// Watchers run on every change, straight away. Drawing waits for the next frame, and a phone doesn't draw frames
// while the page is in the background; anything that must not wait for the screen (the ready alert) is a watcher.
const watchers = [];
function render() {
  if (!booted) return;
  for (const w of watchers) { try { w(); } catch (e) {} }
  if (framePending) return;
  framePending = true;
  raf(() => { framePending = false; draw(); });
}
// One message at a time at the bottom. Errors stay until you tap OK; other messages fade on their own.
// A message can carry one action: its button then reads act.label and runs act.run.
let toastT = null, toastAct = null;
function toast(msg, ms = 3500, kind = "", act = null) {
  $("toastText").textContent = msg;
  $("toast").className = "toast" + (kind ? " " + kind : "") + (act ? " act" : "");
  $("toastClose").textContent = act ? act.label : "OK";
  toastAct = act;
  $("toast").hidden = false;
  clearTimeout(toastT);
  if (ms) toastT = setTimeout(() => { $("toast").hidden = true; toastAct = null; }, ms);
}
const fail = msg => { toast(msg, 0, "err"); sound("error"); };
const hideToast = () => { clearTimeout(toastT); $("toast").hidden = true; toastAct = null; };
const toastTap = () => { const a = toastAct; hideToast(); if (a) a.run(); };
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
const pause = ms => new Promise(r => setTimeout(r, ms));
// Builds one element: make("button", { class: "chip" }, "text", parent)
function make(tag, attrs, txt, parent) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
  if (txt != null) e.textContent = txt;
  if (parent) parent.appendChild(e);
  return e;
}
