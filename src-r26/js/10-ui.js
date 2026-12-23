// ---- Buttons and controls ----
const on = (id, ev, fn) => $(id).addEventListener(ev, fn);

// Hold − or + to keep stepping: one step straight away, then faster the longer you hold. In a page that scrolls, a
// finger on a button may just as well be starting a scroll. There it steps when you let go or have held for a moment,
// and if it slides away first nothing changes.
function holdRepeat(target, step) {
  const el = typeof target === "string" ? $(target) : target;
  let t = null, n = 0, unsure = false, x = 0, y = 0;
  const stop = () => { clearTimeout(t); t = null; unsure = false; };
  const tick = () => { if (el.disabled) return stop(); step(); n++; t = setTimeout(tick, n < 4 ? 260 : n < 12 ? 120 : 60); };
  el.addEventListener("pointerdown", e => {
    if (el.disabled) return;
    e.preventDefault(); stop(); n = 0;
    if (/touch|pen/.test(e.pointerType) && el.closest(".sheet")) { unsure = true; x = e.clientX; y = e.clientY; t = setTimeout(() => { unsure = false; tick(); }, 350); }
    else tick();
  });
  el.addEventListener("pointermove", e => { if (unsure && Math.hypot(e.clientX - x, e.clientY - y) > 12) stop(); });
  el.addEventListener("pointerup", () => { const press = unsure && !el.disabled; stop(); if (press) step(); });
  for (const ev of ["pointerleave", "pointercancel", "blur"]) el.addEventListener(ev, stop);
  // Keyboard and screen readers press with click and no pointer events
  el.addEventListener("click", e => { if (e.detail === 0) step(); });
  el.addEventListener("contextmenu", e => e.preventDefault());
}

// Pages that open over the main one. The phone's Back button closes the top one instead of leaving the app. A session
// opens on top of the log, so Back goes to the log first.
const SHEETS = ["settings", "stepsSheet", "bowlSheet", "jarSheet", "logSheet", "sessionSheet", "sweetSheet", "ghostSheet", "careSheet", "glance"];
const HALF = ["stepsSheet", "bowlSheet"]; // these leave the dial in view behind them
const SHEET_DRAW = { logSheet: () => drawLog(), sessionSheet: () => drawSession(), glance: () => drawGlance(), bowlSheet: () => drawShelf(), jarSheet: () => drawJarPage(), sweetSheet: () => drawSweet(), ghostSheet: () => drawGhost(), careSheet: () => drawCare() };
const openSheets = []; // bottom to top
let sheetFrom = null;  // what to give focus back to
function sheetsChanged() {
  put($("scrim"), "hidden", !openSheets.some(id => HALF.includes(id)));
  $("app").inert = openSheets.length > 0; // the page behind can't be reached with a keyboard or screen reader
  render();
}
function openSheet(id) {
  if (!$(id).hidden) return;
  if (!$("toast").hidden && !toastAct && !/ err/.test($("toast").className)) hideToast(); // a passing message would sit on top of the new page
  if (!openSheets.length) sheetFrom = document.activeElement;
  $(id).hidden = false; $(id).scrollTop = 0; openSheets.push(id);
  try { history.pushState({ crafty: id }, ""); } catch (e) {}
  if (SHEET_DRAW[id]) SHEET_DRAW[id]();
  sheetsChanged();
  const first = $(id).querySelector && $(id).querySelector("button"); if (first && first.focus) try { first.focus({ preventScroll: true }); } catch (e) {}
}
function hideTop() {
  const id = openSheets.pop(); if (!id) return false;
  $(id).hidden = true;
  if (id === "settings") restoreEnd();
  if (!openSheets.length && sheetFrom && sheetFrom.focus) { try { sheetFrom.focus({ preventScroll: true }); } catch (e) {} sheetFrom = null; }
  return true;
}
function closeSheet(id) {
  if ($(id).hidden) return;
  while (openSheets.length && !$(id).hidden) { const top = openSheets[openSheets.length - 1]; hideTop(); try { if (history.state && history.state.crafty === top) history.back(); } catch (e) {} }
  sheetsChanged();
}
function openSettings() { openSheet("settings"); }
function closeSettings() { closeSheet("settings"); }
// Back button. closeSheet() has already hidden its page by the time its own history.back() lands here, so only act
// when the page still showing isn't the one the browser is now on.
window.addEventListener("popstate", () => {
  const here = history.state && history.state.crafty;
  let any = false;
  while (openSheets.length && openSheets[openSheets.length - 1] !== here) any = hideTop() || any;
  if (any) sheetsChanged();
});
const drawOpenSheet = () => { const id = openSheets[openSheets.length - 1]; if (SHEET_DRAW[id]) SHEET_DRAW[id](); };

function setUnit(u) {
  if (u !== "C" && u !== "F") return;
  S.unit = u; store.set(KEY.unit, u); sound("tap"); render();
}

function wire() {
  on("connectBtn", "click", () => connect());
  on("demoBtn", "click", startDemo);
  on("demoExit", "click", leaveDemo);
  on("settingsBtn", "click", openSettings);
  on("settingsClose", "click", closeSettings);
  on("logBtn", "click", () => { logShown = LG.PAGE; logKey = ""; openSheet("logSheet"); });
  on("logClose", "click", () => closeSheet("logSheet"));
  on("logMore", "click", () => { logShown += LG.PAGE; render(); });
  on("logClear", "click", logClear);
  on("sessionClose", "click", () => closeSheet("sessionSheet"));
  on("sessionRepeat", "click", sessionRepeat);
  on("sessionSave", "click", sessionPicture);
  on("sessionDelete", "click", sessionDelete);
  on("glanceBtn", "click", () => openSheet("glance"));
  on("glanceClose", "click", () => closeSheet("glance"));
  on("glanceKeep", "click", keepGoing);
  on("glanceStep", "click", () => stepTo(ghostAsks() ?? nextRung()));
  on("muteBtn", "click", toggleMute);
  on("batt", "click", battTap);
  on("scrim", "click", () => closeSheet(openSheets[openSheets.length - 1]));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && openSheets.length) closeSheet(openSheets[openSheets.length - 1]); });
  on("toastClose", "click", toastTap);
  on("heaterBtn", "click", toggleHeater);
  on("keepBtn", "click", keepGoing);
  on("installBtn", "click", installApp);
  on("installBtn2", "click", installApp);
  on("updateBtn", "click", restart);
  // Steps
  on("stepsEdit", "click", () => openSheet("stepsSheet"));
  on("stepsBtn2", "click", () => openSheet("stepsSheet"));
  on("stepsClose", "click", () => closeSheet("stepsSheet"));
  on("rungAdd", "click", rungAdd);
  on("planNew", "click", planNew);
  on("planDelete", "click", planDelete);
  on("planName", "change", e => { const n = cleanName(e.target.value); if (n) { planNow().name = n; planSave(); } render(); });
  // Sound, haptics, alerts
  on("volSlider", "input", e => setVol(e.target.value, false));
  on("volSlider", "change", e => setVol(e.target.value, true));
  on("touchSwitch", "change", e => setTouch(e.target.checked));
  on("hapticSwitch", "change", e => setHaptic(e.target.checked));
  on("motionSwitch", "change", e => setMotion(e.target.checked));
  on("alertSwitch", "change", e => setAlert(e.target.checked));
  on("warnSwitch", "change", e => setWarn(e.target.checked));
  on("tellSwitch", "change", e => setTell(e.target.checked));
  on("soundSwitch", "change", e => setSound(e.target.checked));
  on("popSwitch", "change", e => setPopup(e.target.checked));
  on("lockSwitch", "change", e => setLock(e.target.checked));
  on("alertTest", "click", () => { unlockSound(); readyAlert(true); });
  for (const [id, name] of PREVIEWS) make("button", { class: "chip" }, name, $("previews")).addEventListener("click", () => { unlockSound(); sound(id, undefined, true); if (S.mute || !S.vol) toast("Sounds are off. The speaker button up top turns them on.", 3000); });
  // Browsers only let a page make sound after a tap. Any tap or key counts, so sounds are ready by the time they're needed.
  for (const ev of ["pointerdown", "keydown"]) document.addEventListener(ev, () => { APP.touchedAt = now(); unlockSound(); lockStart(); }, true);
  // Temperature
  holdRepeat("minusBtn", () => nudge(-1));
  holdRepeat("plusBtn", () => nudge(1));
  on("dialGrab", "pointerdown", turnStart);
  on("dialGrab", "pointermove", turnMove);
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) on("dialGrab", ev, turnEnd);
  $("dial").addEventListener("touchmove", turnHold, { passive: false });
  // A finger that slides from the middle (the big view's button) isn't on the ring: say where the ring is
  let hubAt = null;
  const slid = e => { const far = hubAt && Math.hypot(e.clientX - hubAt[0], e.clientY - hubAt[1]) > 24; hubAt = null; if ((far || e.type === "pointercancel") && canTurn()) toast("To change the temperature, turn the ring around the numbers.", 3500); };
  on("glanceBtn", "pointerdown", e => { hubAt = [e.clientX, e.clientY]; });
  on("glanceBtn", "pointerup", slid); on("glanceBtn", "pointercancel", slid);
  wirePull();
  on("targetSlider", "input", e => setTarget(fromU(+e.target.value), 400)); // for keyboards and screen readers; the dial is for thumbs
  on("targetSlider", "change", e => setTarget(fromU(+e.target.value), 150));
  // The Crafty's settings
  holdRepeat("boostMinus", () => nudgeBoost(-1));
  holdRepeat("boostPlus", () => nudgeBoost(1));
  on("offMinus", "click", () => offNudge(-1));
  on("offPlus", "click", () => offNudge(1));
  on("offSet", "click", offSend);
  on("offCancel", "click", offCancel);
  on("ledSlider", "input", e => setLed(e.target.value));
  on("vibSwitch", "change", e => setVibration(e.target.checked));
  on("chargeSwitch", "change", e => setChargeLight(e.target.checked));
  on("findBtn", "click", findDevice);
  on("disconnectBtn", "click", () => { if (S.demo) leaveDemo(); else { disconnect(); sound("bye"); } closeSettings(); });
  on("forgetBtn", "click", forgetDevice);
  on("unitF", "click", () => setUnit("F"));
  on("unitC", "click", () => setUnit("C"));
  // Backup
  on("backupBtn", "click", backupSave);
  on("restoreBtn", "click", () => $("restoreFile").click());
  on("restoreFile", "change", e => backupPick(e.target.files && e.target.files[0]));
  on("restoreYes", "click", restoreGo);
  on("restoreNo", "click", restoreEnd);
  wireBowl();
  wireJars();
  // The sweet spot, the ghost and the checkup
  on("targetBtn", "click", () => openSheet("sweetSheet"));
  for (const [tile, page] of [["sweetTile", "sweetSheet"], ["ghostTile", "ghostSheet"], ["careTile", "careSheet"]]) on(tile, "click", () => openSheet(page));
  for (const [x, page] of [["sweetClose", "sweetSheet"], ["ghostClose", "ghostSheet"], ["careClose", "careSheet"]]) on(x, "click", () => closeSheet(page));
  on("rateSkip", "click", rateSkip);
  on("sweetGo", "click", goSweet);
  on("askSwitch", "change", e => setAsk(e.target.checked)); on("askSwitch2", "change", e => setAsk(e.target.checked));
  on("ghostBtn", "click", ghostToggle); on("ghostOff", "click", ghostToggle); on("ghostToggle", "click", ghostToggle);
  on("ghostGo", "click", ghostGo);
  on("ghostMiniBtn", "click", () => openSheet("ghostSheet"));
  on("sessionGhost", "click", () => ghostPick(logFind(logOpenId)));
  on("careClean", "click", careClean); on("careLater", "click", careLater);
  on("careMinus", "click", () => careEvery(-1)); on("carePlus", "click", () => careEvery(1));
}
