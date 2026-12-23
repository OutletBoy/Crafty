// ---- Drawing ----
// The one place the screen is updated from S. Everything shown comes from what the Crafty last reported.
const heaterOn = () => !!(S.project & BIT.HEATER);
const boostOn = () => !!(S.project & BIT.BOOST);
const superOn = () => !!(S.project & BIT.SUPER);
// What the Crafty is heating to right now. Superboost has no setting of its own over Bluetooth, so it isn't guessed.
const aimC = () => S.target == null ? null : boostOn() && S.boost != null ? clamp(S.target + S.boost, LIM.MIN, LIM.MAX) : S.target;
const readyNow = () => heaterOn() && (!!(S.project & BIT.READY) || (S.current != null && aimC() != null && !superOn() && S.current >= aimC() - 1));
const frac = c => clamp((c - LIM.MIN) / (LIM.MAX - LIM.MIN), 0, 1);
const charger = () => !!(S.power & BIT.CHARGER) || !!(S.battReg2 & BIT.SUPPLYING);
const full = () => charger() && S.battReg != null && (S.battReg & BIT.FULL) === BIT.FULL;
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const howLong = s => s % 60 ? mmss(s) : `${s / 60} min`;
const isPlus = () => fwMajor(S.fw) >= 3;
// The shut-off countdown. The Crafty reports it every couple of seconds; in between, the page counts down from the
// last report, so the number never sticks. It only runs while the heater is on.
const leftNow = () => S.autoOffLeft == null ? null : heaterOn() ? Math.max(0, S.autoOffLeft - Math.max(0, now() - S.autoOffAt) / 1000) : S.autoOffLeft;
const totalOff = () => S.autoOffSet || S.autoOffTop || 0;

function connLine() {
  if (S.connected) return "Connected";
  if (S.connecting) return S.seeking ? "Looking for your Crafty…" : "Connecting…";
  if (S.seeking) return "Looking for your Crafty…";
  if (S.reconnecting) return "Lost the Crafty. Getting it back…";
  return S.everConnected ? "Disconnected" : "Not connected";
}

function draw() {
  const on = S.connected, live = on && !S.connecting;
  const [lo, hi] = limU();
  // Connection card
  put($("connectCard"), "hidden", on);
  put($("connText"), "text", connLine());
  put($("connectBtn"), "text", S.connecting ? "Connecting…" : S.seeking ? "Connect now" : S.reconnecting ? "Reconnect now" : S.everConnected ? "Reconnect" : "Connect");
  put($("connectBtn"), "disabled", S.connecting);
  const why = navigator.bluetooth ? "" : noBluetoothReason();
  put($("connHelp"), "text", why || (S.seeking ? "Keep the Crafty on and close. Tap Connect now if it takes too long." : S.reconnecting ? "Keep the Crafty on and close. It reconnects by itself." : "Turn your Crafty on, keep it close, then tap Connect."));
  put($("connHelp"), "class", why ? "help err" : "help");
  put($("control"), "class", live ? "control" : "control off");

  // Battery in the top bar
  put($("batt"), "hidden", !on || S.battery == null);
  if (S.battery != null) {
    const b = clamp(S.battery, 0, 100);
    put($("battFill"), "width", Math.round(b * 0.2) + "px");
    put($("battFill"), "background", charger() ? "var(--accent)" : b <= 15 ? "var(--err)" : "var(--ready)");
    put($("battText"), "text", b + "%" + (charger() ? full() ? " · full" : " · charging" : ""));
  }

  // Ring and readouts
  const heating = live && heaterOn(), ready = live && readyNow();
  put($("nowTemp"), "text", live ? fmt(S.current) + (S.current == null ? "" : "°") : "--");
  put($("ringArc"), "@stroke-dashoffset", String(live && S.current != null ? Math.round((1 - frac(S.current)) * 1000) / 10 : 100));
  put($("ringArc"), "@class", "ring-arc" + (ready ? " ready" : heating ? " heating" : ""));
  const aim = aimC();
  put($("ringMark"), "hidden", !live || aim == null);
  if (aim != null) put($("ringMark"), "@transform", `rotate(${Math.round(frac(aim) * 3600) / 10} 100 100)`);
  let st = "Heater off", cls = "state";
  if (!live) st = connLine();
  else if (superOn()) { st = "Superboost on"; cls += " boost"; }
  else if (heating && boostOn()) { st = ready ? `Boost ready at ${fmt(aim)}°` : `Boosting to ${fmt(aim)}°`; cls += ready ? " ready" : " boost"; }
  else if (ready) { st = "Ready"; cls += " ready"; }
  else if (heating) { st = `Heating to ${fmt(aim)}°`; cls += " heating"; }
  put($("stateText"), "text", st);
  put($("stateText"), "class", cls);

  // Target
  const canT = live && has("target") && S.target != null;
  put($("targetTemp"), "text", canT ? fmt(S.target) + deg() : "--");
  const tU = S.target == null ? null : Math.round(toU(S.target));
  put($("minusBtn"), "disabled", !canT || tU <= lo);
  put($("plusBtn"), "disabled", !canT || tU >= hi);
  put($("targetSlider"), "@min", String(lo));
  put($("targetSlider"), "@max", String(hi));
  put($("targetSlider"), "disabled", !canT);
  if (canT && !dragging) put($("targetSlider"), "value", String(tU)); // never move the slider under your finger
  PRESETS[S.unit].forEach((p, i) => {
    const b = $("preset" + i);
    put(b, "text", p + "°");
    put(b, "disabled", !canT);
    put(b, "class", "chip" + (canT && tU === p ? " on" : ""));
  });

  // Heater
  const canH = live && has("heaterOn") && has("heaterOff");
  put($("heaterBtn"), "text", S.heaterBusy ? (S.heaterBusy === "on" ? "Starting…" : "Stopping…") : heating ? "Stop heating" : "Start heating");
  put($("heaterBtn"), "class", "btn big heater" + (heating ? " on" : ""));
  put($("heaterBtn"), "disabled", !canH || !!S.heaterBusy);
  put($("heaterNote"), "hidden", !live || canH);
  put($("heaterNote"), "text", "This Crafty's firmware doesn't take heater on and off over Bluetooth. Use its button; everything else here still works.");

  // Boost
  const canB = live && has("boost") && S.boost != null;
  put($("boostVal"), "text", canB ? "+" + Math.round(dU(S.boost)) + "°" : "--");
  put($("boostMinus"), "disabled", !canB || S.boost <= 0);
  put($("boostPlus"), "disabled", !canB || Math.round(dU(S.boost)) >= Math.round(dU(LIM.BOOST_MAX)));

  // Session: while it heats, the outer ring counts down to the Crafty's own shut-off, and Keep going restarts it.
  // A Crafty that doesn't report the countdown gets neither, rather than a guess.
  const left = heating ? leftNow() : null, total = totalOff();
  const timed = left != null && left > 0 && total > 0;
  const hurry = !timed ? "" : left <= CFG.last ? " last" : left <= CFG.soon ? " soon" : "";
  put($("timeArc"), "@stroke-dashoffset", String(timed ? Math.round((1 - clamp(left / total, 0, 1)) * 1000) / 10 : 100));
  put($("timeArc"), "@class", "time-arc" + hurry);
  put($("timeLeft"), "hidden", !timed);
  put($("timeLeft"), "class", "left" + hurry);
  if (timed) put($("timeNum"), "text", mmss(Math.ceil(left)));
  put($("keepBtn"), "hidden", !timed || !has("target"));
  put($("keepBtn"), "text", S.keepBusy ? "Restarting…" : "Keep going");
  put($("keepBtn"), "class", "btn big keep" + hurry);
  put($("keepBtn"), "disabled", S.keepBusy);
  put($("ringWrap"), "class", "ring-wrap" + (now() < S.flashUntil ? " flash" : ""));
  put($("soundNote"), "hidden", !(heating && soundLocked()));

  drawBowl(live);
  drawSettings(live);
}

function drawSettings(live) {
  put($("unitF"), "class", "seg-btn" + (S.unit === "F" ? " on" : ""));
  put($("unitC"), "class", "seg-btn" + (S.unit === "C" ? " on" : ""));
  put($("unitF"), "@aria-pressed", String(S.unit === "F"));
  put($("unitC"), "@aria-pressed", String(S.unit === "C"));
  put($("alertSwitch"), "checked", S.alertOn);
  put($("soundSwitch"), "checked", S.alertSound);
  put($("soundSwitch"), "disabled", !S.alertOn || !canChime());
  put($("soundSub"), "text", canChime() ? "Plays at your media volume. Off: buzz and flash only" : "This browser can't play sounds from a page. You still get the buzz and flash");
  put($("alertTest"), "disabled", !S.alertOn);
  drawApp();
  put($("setOffline"), "hidden", live);
  // A setting the Crafty doesn't offer is hidden, not shown broken
  put($("ledRow"), "hidden", live && !has("led"));
  put($("ledSlider"), "disabled", !live || S.led == null);
  if (S.led != null) { put($("ledSlider"), "value", String(clamp(Math.round(S.led / 10) * 10, 0, 100))); put($("ledVal"), "text", live ? S.led + "%" : "--"); }
  if (!live) put($("ledVal"), "text", "--");
  const reg = live && has("status2") && S.status2 != null;
  put($("vibRow"), "hidden", live && !has("status2"));
  put($("chargeRow"), "hidden", live && !has("status2"));
  put($("vibSwitch"), "disabled", !reg || S.flagBusy);
  put($("chargeSwitch"), "disabled", !reg || S.flagBusy);
  if (reg) { put($("vibSwitch"), "checked", !(S.status2 & BIT.NO_VIBRATION)); put($("chargeSwitch"), "checked", !(S.status2 & BIT.NO_CHARGE_LIGHT)); }
  put($("autoOffRow"), "hidden", live && !has("autoOffSet"));
  put($("autoOffVal"), "text", live && S.autoOffSet != null ? howLong(S.autoOffSet) : "--");
  put($("findBtn"), "hidden", live && !(has("status2") && isPlus()));
  put($("findBtn"), "disabled", !reg || S.flagBusy);
  // Device info
  put($("infoModel"), "text", S.fw ? (isPlus() ? "Crafty+" : "Crafty") : "--");
  put($("infoFw"), "text", S.fw || "--");
  put($("infoBle"), "text", S.bleFw || "--");
  put($("infoSerial"), "text", S.serial || "--");
  put($("infoUse"), "text", S.useH == null ? "--" : `${S.useH} h${S.useM == null ? "" : " " + S.useM + " min"}`);
  put($("infoBatt"), "text", live && S.battery != null ? S.battery + "%" + (charger() ? full() ? ", full" : ", charging" : "") : "--");
  put($("disconnectBtn"), "hidden", !live && !S.reconnecting);
  put($("forgetBtn"), "hidden", !S.device);
}
