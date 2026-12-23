// ---- Changing things on the Crafty ----
// Every change is read back from the Crafty afterwards, so the screen shows what it really took, not what we asked.
// A change that fails puts the screen back to the Crafty's value and says why.
async function readBack(k) { try { apply(k, await read(k)); } catch (e) {} render(); }
const why = e => (e && e.message ? e.message : "it didn't answer").replace(/\.$/, "");

// Temperature: drags and repeated taps are gathered into one write once you stop for a moment.
let tTimer = null;
function setTarget(c, delay = 300) {
  if (!S.connected || !has("target")) return;
  S.target = snapC(c);
  render();
  clearTimeout(tTimer);
  tTimer = setTimeout(sendTarget, delay);
}
async function sendTarget() {
  tTimer = null;
  const want = S.target;
  try {
    await write("target", rawTarget(want));
    // The official app writes Boost again after every target change so the Crafty keeps it (snb-ble, from the S&B app)
    if (S.boost != null && has("boost")) await write("boost", rawBoost(S.boost));
  } catch (e) { if (S.connected) fail(`Couldn't set the temperature: ${why(e)}.`); }
  if (!tTimer) await readBack("target");
}
const nudge = dir => { if (S.target == null) return; const was = S.target; setTarget(fromU(Math.round(toU(S.target)) + dir)); if (S.target !== was) detent(S.target); };

let bTimer = null;
const dFromU = v => S.unit === "F" ? v * 5 / 9 : v; // a difference in your unit, back to °C
function setBoost(c) {
  if (!S.connected || S.boost == null || !has("boost")) return;
  S.boost = clamp(c, 0, LIM.BOOST_MAX);
  render();
  clearTimeout(bTimer);
  bTimer = setTimeout(async () => {
    bTimer = null;
    try { await write("boost", rawBoost(S.boost)); } catch (e) { if (S.connected) fail(`Couldn't set Boost: ${why(e)}.`); }
    if (!bTimer) await readBack("boost");
  }, 300);
}
// One whole degree in your unit at a time
const nudgeBoost = dir => { if (S.boost != null) { setBoost(dFromU(Math.round(dU(S.boost)) + dir)); detent(180 + S.boost); } };

async function toggleHeater() {
  if (!S.connected || S.heaterBusy) return;
  const on = !heaterOn();
  S.heaterBusy = on ? "on" : "off"; sound(on ? "heat" : "stop"); render();
  try {
    // A temperature still waiting to go out goes first, so heating starts at the number on screen
    if (tTimer) { clearTimeout(tTimer); await sendTarget(); }
    await write(on ? "heaterOn" : "heaterOff", enc16(0));
    await new Promise(r => setTimeout(r, CFG.settle));
    apply("project", await read("project"));
    render(); // while it's still marked as our doing, so the log knows who switched it
    if (has("autoOffLeft")) apply("autoOffLeft", await read("autoOffLeft")); // the countdown starts fresh with the heater
    if (on && !heaterOn()) fail("The Crafty didn't start heating. It can refuse while it's charging, asleep or too low on battery. Press its button once and try again.");
    if (on && heaterOn()) lockStart();
    if (!on && heaterOn()) fail("The Crafty is still heating. Try again, or hold its button to switch it off.");
  } catch (e) { if (S.connected) fail(`Couldn't switch the heater: ${why(e)}.`); }
  S.heaterBusy = false; render();
}

let lTimer = null;
function setLed(v) {
  if (!S.connected || !has("led")) return;
  S.led = clamp(Math.round(+v), 0, 100); render();
  clearTimeout(lTimer);
  lTimer = setTimeout(async () => {
    lTimer = null;
    try { await write("led", enc16(S.led)); } catch (e) { if (S.connected) fail(`Couldn't set the brightness: ${why(e)}.`); }
    if (!lTimer) await readBack("led");
  }, 250);
}

// Settings stored as bits of one value: read it fresh, change only that bit, write it back, then read it again.
async function setFlag(bit, set, what) {
  if (!S.connected || S.flagBusy || !has("status2")) return;
  S.flagBusy = true; render();
  try {
    S.status2 = await update("status2", v => set ? v | bit : v & ~bit);
    await new Promise(r => setTimeout(r, 150));
    await readBack("status2");
    if (S.status2 != null && !!(S.status2 & bit) !== set) fail(`The Crafty didn't keep the ${what} change.`);
  } catch (e) { if (S.connected) fail(`Couldn't change ${what}: ${why(e)}.`); await readBack("status2"); }
  S.flagBusy = false; render();
}
const setVibration = on => setFlag(BIT.NO_VIBRATION, !on, "vibration");
const setChargeLight = on => setFlag(BIT.NO_CHARGE_LIGHT, !on, "the charging light");
async function findDevice() {
  if (!S.connected || S.flagBusy) return;
  S.flagBusy = true; render();
  try { await update("status2", v => v | BIT.FIND); toast("Your Crafty should be buzzing and blinking now.", 4000); }
  catch (e) { if (S.connected) fail(`Find didn't work: ${why(e)}.`); }
  S.flagBusy = false; await readBack("status2");
}
