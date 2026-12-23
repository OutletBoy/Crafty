// ---- Buttons and controls ----
const on = (id, ev, fn) => $(id).addEventListener(ev, fn);

// Hold − or + to keep stepping: one step straight away, then faster the longer you hold
function holdRepeat(id, step) {
  let t = null, n = 0;
  const stop = () => { clearTimeout(t); t = null; };
  const tick = () => { if ($(id).disabled) return stop(); step(); n++; t = setTimeout(tick, n < 4 ? 260 : n < 12 ? 120 : 60); };
  on(id, "pointerdown", e => { if ($(id).disabled) return; e.preventDefault(); stop(); n = 0; buzz(5); tick(); });
  for (const ev of ["pointerup", "pointerleave", "pointercancel", "blur"]) on(id, ev, stop);
  // Keyboard and screen readers press with click and no pointer events
  on(id, "click", e => { if (e.detail === 0) step(); });
  on(id, "contextmenu", e => e.preventDefault());
}

// Settings and Bowl are sheets: full-screen pages over the main one. The phone's Back button closes the open sheet
// instead of leaving the page.
const SHEETS = ["settings", "bowlSheet"];
function openSheet(id) {
  if (!$(id).hidden) return;
  $(id).hidden = false;
  try { history.pushState({ crafty: id }, ""); } catch (e) {}
  render();
}
function closeSheet(id) {
  if ($(id).hidden) return;
  $(id).hidden = true;
  try { if (history.state && history.state.crafty === id) history.back(); } catch (e) {}
  render();
}
function openSettings() { openSheet("settings"); }
function closeSettings() { closeSheet("settings"); }
window.addEventListener("popstate", () => { let any = false; for (const id of SHEETS) if (!$(id).hidden) { $(id).hidden = true; any = true; } if (any) render(); });

function setUnit(u) {
  if (u !== "C" && u !== "F") return;
  S.unit = u; store.set(KEY.unit, u); render();
}

function wire() {
  on("connectBtn", "click", () => connect());
  on("settingsBtn", "click", openSettings);
  on("settingsClose", "click", closeSettings);
  on("toastClose", "click", toastTap);
  on("heaterBtn", "click", toggleHeater);
  on("keepBtn", "click", keepGoing);
  on("installBtn", "click", installApp);
  on("installBtn2", "click", installApp);
  on("updateBtn", "click", applyUpdate);
  on("alertSwitch", "change", e => setAlert(e.target.checked));
  on("soundSwitch", "change", e => setSound(e.target.checked));
  on("alertTest", "click", () => { unlockSound(); readyAlert(true); });
  // Browsers only let a page make sound after a tap. Any tap or key counts, so the chime is ready by the time it's needed.
  for (const ev of ["pointerdown", "keydown"]) document.addEventListener(ev, unlockSound, true);
  holdRepeat("minusBtn", () => nudge(-1));
  holdRepeat("plusBtn", () => nudge(1));
  holdRepeat("boostMinus", () => nudgeBoost(-1));
  holdRepeat("boostPlus", () => nudgeBoost(1));
  on("targetSlider", "pointerdown", () => { dragging = true; });
  for (const ev of ["pointerup", "pointercancel"]) on("targetSlider", ev, () => { dragging = false; });
  on("targetSlider", "input", e => setTarget(fromU(+e.target.value), 400));
  on("targetSlider", "change", e => { dragging = false; setTarget(fromU(+e.target.value), 150); });
  [0, 1, 2].forEach(i => on("preset" + i, "click", () => { buzz(8); setTarget(fromU(PRESETS[S.unit][i]), 0); }));
  on("unitF", "click", () => setUnit("F"));
  on("unitC", "click", () => setUnit("C"));
  on("ledSlider", "input", e => setLed(e.target.value));
  on("vibSwitch", "change", e => setVibration(e.target.checked));
  on("chargeSwitch", "change", e => setChargeLight(e.target.checked));
  on("findBtn", "click", findDevice);
  on("disconnectBtn", "click", () => { disconnect(); closeSettings(); });
  on("forgetBtn", "click", forgetDevice);
  wireBowl();
}
