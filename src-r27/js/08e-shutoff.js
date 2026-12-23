// ---- The Crafty's own shut-off time ----
// S&B's help page: 1 to 5 minutes, set from their web app. This sends what that app sends: the code, then straight
// away the number of seconds, as one step so nothing slips in between. It is a setting kept on the Crafty, so nothing
// is written while you choose; only the Set button writes, and the answer is read back and shown whatever it is.
// Dec 22, 2026: the message comes from two open-source projects, not yet tried on this user's Crafty. The page says so
// until it has worked once here.
const offCan = () => liveNow() && has("autoOffSet") && has("unlock") && S.autoOffSet != null;
function offNudge(dir) {
  if (!offCan() || S.offBusy) return;
  const cur = S.offWant != null ? S.offWant : S.autoOffSet;
  const next = clamp((dir > 0 ? Math.floor(cur / OFF.STEP) : Math.ceil(cur / OFF.STEP)) * OFF.STEP + dir * OFF.STEP, OFF.MIN, OFF.MAX);
  S.offWant = next === S.autoOffSet ? null : next;
  sound("tap"); render();
}
function offCancel() { S.offWant = null; render(); }
async function offSend() {
  const want = S.offWant;
  if (!offCan() || want == null || S.offBusy) return;
  S.offBusy = true; render();
  let err = null;
  try {
    await gatt(async () => { await rawWrite("unlock", enc16(OFF.CODE)); await rawWrite("autoOffSet", enc16(want)); }, { prio: true });
    await pause(300);
  } catch (e) { err = e; }
  if (S.connected) await readBack("autoOffSet");
  S.offBusy = false; S.offWant = null;
  if (S.connected) {
    if (S.autoOffSet === want) {
      S.autoOffTop = 0; store.set(KEY.offOk, "1"); sound("keep");
      toast(`Set, and your Crafty confirms it: ${howLong(want)}.`, 4000);
      try { if (has("autoOffLeft")) apply("autoOffLeft", await read("autoOffLeft")); } catch (e) {}
    } else fail(err ? `Couldn't change the shut-off time: ${why(err)}. It still says ${howLong(S.autoOffSet)}.` : `Your Crafty kept ${howLong(S.autoOffSet)}. It didn't take the new time.`);
  }
  render();
}
function drawShutoff(live) {
  const can = offCan(), shown = S.offWant != null ? S.offWant : S.autoOffSet;
  put($("autoOffRow"), "hidden", live && !has("autoOffSet"));
  put($("autoOffVal"), "text", live && shown != null ? howLong(shown) : "--");
  put($("offMinus"), "disabled", !can || S.offBusy || shown <= OFF.MIN);
  put($("offPlus"), "disabled", !can || S.offBusy || shown >= OFF.MAX);
  put($("autoOffSub"), "text", live && has("autoOffSet") && !has("unlock") ? "This firmware doesn't let an app change it" : "Unused time before the heater goes off, 1 to 5 minutes");
  put($("offAsk"), "hidden", S.offWant == null);
  if (S.offWant != null) {
    const known = store.flag(KEY.offOk, false) || S.demo;
    put($("offAskText"), "text", `Set your Crafty to shut off after ${howLong(S.offWant)} instead of ${howLong(S.autoOffSet)}?` + (known ? "" : " This is stored on the Crafty itself and hasn't been tried on yours yet. The app reads it back to check."));
  }
  put($("offSet"), "text", S.offBusy ? "Setting…" : "Set it");
  put($("offSet"), "disabled", S.offBusy);
  put($("offCancel"), "disabled", S.offBusy);
}
