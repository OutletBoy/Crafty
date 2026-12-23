// ---- Keep going ----
// The Crafty switches its heater off when it hasn't sensed use for its auto-off time, and gentle draws often aren't
// sensed. One tap on Keep going restarts that countdown, once. Nothing here repeats by itself.
// How: the Crafty is sent its own temperature setting again, unchanged, and the countdown is watched. If it doesn't
// jump back up, the page does what works by hand: the setting goes one degree down and straight back. Either way the
// setting ends where it was, and the screen says plainly when the Crafty didn't respond.
// Dec 15, 2026: not yet confirmed on a real Crafty. One recording (Nov 24) shows the countdown jumping back after a
// changed setting was written; nothing recorded shows what an unchanged one does. That's why the result is checked.
let keepWay = "same"; // what worked last time during this visit: "same" or "dip"
const pause = ms => new Promise(r => setTimeout(r, ms));

// True once the countdown has come back up: well above where it was, or close to full.
async function keepSaw(before) {
  const need = Math.min(before + 15, totalOff() - 15);
  for (let waited = 0; waited < CFG.keepCheck; waited += CFG.keepStep) {
    if (S.autoOffLeft != null && S.autoOffAt > keepSaw.since && S.autoOffLeft >= need) return true;
    await pause(CFG.keepStep);
    try { apply("autoOffLeft", await read("autoOffLeft")); } catch (e) { if (!S.connected) return false; }
  }
  return S.autoOffLeft != null && S.autoOffAt > keepSaw.since && S.autoOffLeft >= need;
}
keepSaw.since = 0; // only readings that arrived after the restart was sent count

async function keepSend(way) {
  // Work from what the Crafty holds right now, in its own unit, so a change made on the Crafty itself is never undone
  const v = await read("target");
  if (!v || !v.byteLength) throw new Error("it didn't report its temperature setting");
  const raw = u16(v), f = raw / 10 > LIM.MAX;
  if (!sane("target", f ? fToC(raw / 10) : raw / 10)) throw new Error("it reported a temperature setting that makes no sense");
  if (way === "same") await write("target", enc16(raw));
  else {
    const low = Math.round((f ? LIM.MIN * 1.8 + 32 : LIM.MIN) * 10);
    const dip = raw - 10 >= low ? raw - 10 : raw + 10; // one degree in the Crafty's unit; up instead at the very bottom
    S.keepOwed = { raw, dip };
    await write("target", enc16(dip));
    await pause(CFG.keepDip);
    await keepRepay();
  }
  keepSaw.since = now();
  // The Crafty keeps its Boost amount only if it's written again after the setting (see sendTarget)
  if (S.boost != null && has("boost") && !bTimer) await write("boost", rawBoost(S.boost));
}
// Puts the setting back after the down step. If the connection drops in between, this runs again on reconnect.
// Skipped when you've set a new temperature since: yours goes out and stands.
async function keepRepay() {
  const o = S.keepOwed; if (!o) return;
  if (tTimer || dragging) { S.keepOwed = null; return; }
  const v = await read("target");
  if (v && v.byteLength && u16(v) === o.dip) await write("target", enc16(o.raw));
  S.keepOwed = null; // put back, or changed since by you or on the Crafty, which then stands
  if (!tTimer && !dragging) { try { apply("target", await read("target")); } catch (e) {} } // the screen shows what the Crafty holds now
}

async function keepGoing() {
  if (!S.connected || S.keepBusy || S.heaterBusy || !heaterOn() || !has("target") || !has("autoOffLeft")) return;
  S.keepBusy = true; buzz(10); render();
  let ok = false, err = null;
  try {
    if (tTimer) { clearTimeout(tTimer); await sendTarget(); } // a temperature still waiting to go out goes first
    const before = leftNow() || 0;
    await keepSend(keepWay);
    ok = await keepSaw(before);
    if (!ok && keepWay === "same" && S.connected && heaterOn()) {
      await keepSend("dip");
      ok = await keepSaw(before);
      if (ok) keepWay = "dip";
    }
  } catch (e) { err = e; }
  S.keepBusy = false;
  if (S.connected) {
    await readBack("target");
    if (ok) buzz(20);
    else if (!heaterOn()) fail("The Crafty switched off before its timer could be restarted. Tap Start heating to carry on.");
    else fail(err ? `Couldn't restart the shut-off timer: ${why(err)}.` : "The Crafty didn't restart its shut-off timer. Turning the temperature down a notch and back up on the Crafty itself still works.");
  }
  render();
}
