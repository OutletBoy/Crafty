// ---- Drawing ----
// The one place the main screen and Settings are updated from S. Everything shown comes from what the Crafty last
// reported. The dial (05b), bowl (08d), log (08g), steps (08f) and big view (08i) draw their own parts from here.
const heaterOn = () => !!(S.project & BIT.HEATER);
const boostOn = () => !!(S.project & BIT.BOOST);
const superOn = () => !!(S.project & BIT.SUPER);
// What the Crafty is heating to right now. Superboost has no setting of its own over Bluetooth, so it isn't guessed.
const aimC = () => S.target == null ? null : boostOn() && S.boost != null ? clamp(S.target + S.boost, LIM.MIN, LIM.MAX) : S.target;
const readyNow = () => heaterOn() && (!!(S.project & BIT.READY) || (S.current != null && aimC() != null && !superOn() && S.current >= aimC() - 1));
const charger = () => !!(S.power & BIT.CHARGER) || !!(S.battReg2 & BIT.SUPPLYING);
const full = () => charger() && S.battReg != null && (S.battReg & BIT.FULL) === BIT.FULL;
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const howLong = s => s % 60 ? mmss(s) : `${s / 60} min`;
const isPlus = () => fwMajor(S.fw) >= 3;
const liveNow = () => S.connected && !S.connecting;
// The shut-off countdown. The Crafty reports it every couple of seconds; in between, the page counts down from the
// last report, so the number never sticks. It only runs while the heater is on.
const leftNow = () => S.autoOffLeft == null ? null : heaterOn() ? Math.max(0, S.autoOffLeft - Math.max(0, now() - S.autoOffAt) / 1000) : S.autoOffLeft;
const totalOff = () => S.autoOffSet || S.autoOffTop || 0;
// "" | " soon" | " last": how close the shut-off is. null when there's no countdown to show.
function hurryNow() {
  const left = liveNow() && heaterOn() ? leftNow() : null;
  if (left == null || !(left > 0) || !(totalOff() > 0)) return null;
  return left <= CFG.last ? " last" : left <= CFG.soon ? " soon" : "";
}

function connLine() {
  if (S.connected) return "Connected";
  if (S.connecting) return S.seeking ? "Looking for your Crafty…" : "Connecting…";
  if (S.seeking) return "Looking for your Crafty…";
  if (S.reconnecting) return "Lost the Crafty. Getting it back…";
  return S.everConnected ? "Disconnected" : "Not connected";
}
// A number with a quieter degree sign. The sign is its own element, so the text still reads "372°".
function putDeg(el, num, unit = "°") {
  const k = num + unit; if (memo.get(el) && memo.get(el).deg === k) return;
  put(el, "text", num); memo.get(el).text = null; memo.get(el).deg = k;
  if (num !== "--") make("span", { class: "deg" }, unit, el);
}

// The state in a word or two, for the dial and the big view
function stateNow(live = liveNow()) {
  const heating = live && heaterOn(), ready = live && readyNow(), aim = aimC();
  if (!live) return { text: connLine(), cls: "" };
  if (S.heaterBusy) return { text: S.heaterBusy === "on" ? "Starting…" : "Stopping…", cls: "" };
  if (superOn()) return { text: "Superboost on", cls: " boost" };
  if (heating && boostOn()) return ready ? { text: `Boost ready at ${fmt(aim)}°`, cls: " ready" } : { text: `Boosting to ${fmt(aim)}°`, cls: " boost" };
  if (ready) return { text: "Ready", cls: " ready" };
  if (heating) return { text: `Heating to ${fmt(aim)}°`, cls: " heating" };
  if (S.current != null && S.current >= 60) return { text: "Cooling down", cls: "" };
  return { text: "Heater off", cls: "" };
}

function draw() {
  const live = liveNow(), heating = live && heaterOn(), ready = live && readyNow();
  const [lo, hi] = limU();
  // Before connecting
  put($("connectCard"), "hidden", S.connected);
  put($("control"), "hidden", !S.connected);
  put($("connText"), "text", connLine());
  put($("connectBtn"), "text", S.connecting ? "Connecting…" : S.seeking ? "Connect now" : S.reconnecting ? "Reconnect now" : S.everConnected ? "Reconnect" : "Connect");
  put($("connectBtn"), "disabled", S.connecting);
  put($("demoBtn"), "hidden", S.connecting || S.reconnecting);
  const noBt = navigator.bluetooth || S.demo ? "" : noBluetoothReason();
  put($("connHelp"), "text", noBt || (S.demo ? "Waking up the pretend Crafty." : S.seeking ? "Keep the Crafty on and close. Tap Connect now if it takes too long." : S.reconnecting ? "Keep the Crafty on and close. It reconnects by itself." : "Turn your Crafty on, keep it close, then tap Connect."));
  put($("connHelp"), "class", noBt ? "help err" : "help");
  put($("mainArea"), "class", "main" + (S.connected ? "" : " off") + (heating && soundLocked() ? " noted" : ""));
  put($("demoExit"), "hidden", !S.demo); put($("app"), "class", "app" + (S.demo ? " demo" : ""));
  put($("brandText"), "hidden", S.demo);
  put($("brand"), "class", "brand" + (S.connected ? " on" : ""));

  // Colors that follow the temperature. Offline, the target's color stands in so the page is never grey.
  const root = document.documentElement, aim = aimC(), paint = aim != null ? aim : BM.REF;
  put(root, "--aim", faceColor(paint));
  put(root, "--hot", heatColor(live && S.current != null ? S.current : paint));

  // Battery in the top bar
  put($("batt"), "hidden", !S.connected || S.battery == null);
  if (S.battery != null) {
    const b = clamp(S.battery, 0, 100);
    put($("battFill"), "width", Math.round(b * 0.19 * 10) / 10 + "px");
    put($("batt"), "class", "batt" + (charger() ? " charging" : b <= 15 ? " low" : ""));
    put($("battText"), "text", b + "%");
    put($("batt"), "@aria-label", `Battery ${b}%${charger() ? full() ? ", full" : ", charging" : ""}. Tap for details`);
  }
  put($("muteIcon"), "@href", S.mute ? "#i-mute" : "#i-sound");
  put($("muteBtn"), "@aria-label", S.mute ? "Turn sounds on" : "Turn sounds off");
  put($("muteBtn"), "@aria-pressed", String(S.mute));

  // The dial and what's written in it
  put($("stage"), "class", "stage" + (live ? "" : " off") + (ready ? " ready" : "") + (now() < S.flashUntil ? " flash" : ""));
  drawDial(live);
  const turning = dragging && live && S.target != null, st = stateNow(live);
  put($("hubLabel"), "text", turning ? "Set to" : "Chamber");
  put($("hubLabel"), "hidden", !live);
  put($("nowTemp"), "hidden", !live);
  putDeg($("nowTemp"), turning ? fmt(S.target) : live ? fmt(S.current) : "--");
  put($("stateText"), "text", turning ? spotName(S.target) : live ? st.text : "");
  put($("stateText"), "class", "state" + (turning ? " heating" : st.cls));
  put($("hubSub"), "text", turning ? "" : live ? hubLine(heating, ready) : "");
  put($("hubPrint"), "hidden", live);
  if (!live) drawHubPrint();
  put($("glanceBtn"), "disabled", !live);

  // Set temperature
  const canT = live && has("target") && S.target != null;
  putDeg($("targetTemp"), canT ? fmt(S.target) : "--", deg());
  put($("zoneText"), "text", canT ? spotName(S.target) : "Target");
  put($("targetBtn"), "@aria-label", canT ? `Set to ${fmt(S.target)} degrees, ${spotName(S.target)}. Open your sweet spot` : "Open your sweet spot");
  const tU = S.target == null ? null : Math.round(toU(S.target));
  put($("minusBtn"), "disabled", !canT || tU <= lo);
  put($("plusBtn"), "disabled", !canT || tU >= hi);
  put($("targetSlider"), "@min", String(lo));
  put($("targetSlider"), "@max", String(hi));
  put($("targetSlider"), "disabled", !canT);
  if (canT) put($("targetSlider"), "@aria-valuetext", `${tU} degrees`);
  if (canT && !dragging) put($("targetSlider"), "value", String(tU)); // never move it under your finger
  drawSteps(canT);
  // One row under the dial, three uses: your steps; how was it, after a session; your ghost's line, while it's on
  const ask = askFor(), race = !ask && G.on;
  drawRate(ask); drawGhostRow(race && live);
  put($("stepsRow"), "hidden", !!ask || race);
  drawGlow(); drawGhostKnob(live);

  // The dock: heat up; or, while it heats, Stop beside Keep going with the shut-off countdown inside it
  const canH = live && has("heaterOn") && has("heaterOff"), hurry = hurryNow(), timed = hurry !== null, left = timed ? leftNow() : 0;
  const keep = timed && has("target");
  put($("dock"), "hidden", !S.connected || (!canH && !keep));
  put($("dock"), "class", "dock" + (heating && keep ? " live" : ""));
  put($("heaterBtn"), "hidden", live && !canH);
  put($("heaterText"), "text", S.heaterBusy ? (S.heaterBusy === "on" ? "Starting…" : keep ? "…" : "Stopping…") : heating ? keep ? "Stop" : "Stop heating" : canT ? `Heat to ${fmt(S.target)}°` : "Start heating");
  put($("heaterBtn"), "class", "btn big heater" + (heating ? " on" : "") + (S.heaterBusy ? " busy" : ""));
  put($("heaterBtn"), "@aria-label", heating ? "Stop heating" : "Start heating");
  put($("heaterBtn"), "disabled", !canH || !!S.heaterBusy);
  put($("ghostBtn"), "hidden", !live || !canH || heating); put($("ghostBtn"), "class", "btn ghost-btn" + (G.on ? " on" : "")); put($("ghostBtn"), "@aria-pressed", String(G.on));
  put($("ghostBtn"), "@aria-label", G.on ? "Turn the ghost off" : "Race your ghost");
  put($("logDot"), "hidden", !careState().due); put($("logBtn"), "@aria-label", careState().due ? "Session log. The checkup says it's probably time to clean" : "Session log");
  put($("heaterNote"), "hidden", !live || canH);
  put($("heaterNote"), "text", "This Crafty's firmware doesn't take heater on and off over Bluetooth. Use its button; everything else here still works.");
  put($("keepBtn"), "hidden", !keep);
  put($("keepText"), "text", S.keepBusy ? "Restarting…" : "Keep going");
  put($("keepBtn"), "class", "keep" + (hurry || ""));
  put($("keepBtn"), "disabled", S.keepBusy);
  put($("timeLeft"), "hidden", !timed);
  if (timed) { put($("timeNum"), "text", mmss(Math.ceil(left))); put($("timeBar"), "width", Math.round(clamp(left / totalOff(), 0, 1) * 1000) / 10 + "%"); }
  put($("soundNote"), "hidden", !(heating && soundLocked()));

  drawBowl(live);
  drawRibbon(heating);
  drawApp(); // the Install button is on the first screen too
  drawSettings(live);
  drawOpenSheet();
}
// The small line under the state: the most useful thing to know right now, and nothing when there isn't one
function hubLine(heating, ready) {
  if (S.seen.current && now() - S.seen.current > CFG.stale) return "No reading for a moment";
  if (charger()) return full() ? "Fully charged" : chargeLine() || "Charging";
  if (heating && !ready && !superOn()) return heatUpLine();
  if (ready && LOG.cur) return `${mmss(LOG.cur.on)} this session`;
  if (!heating) return S.battery != null && S.battery <= 15 ? "Battery is low" : careState().due ? "Time for a clean?" : sessionsLeftLine();
  return "";
}

function drawSettings(live) {
  drawLooks();
  for (const u of ["F", "C"]) { put($("unit" + u), "class", "seg-btn" + (S.unit === u ? " on" : "")); put($("unit" + u), "@aria-pressed", String(S.unit === u)); }
  put($("motionSwitch"), "checked", S.motion);
  // Sound, haptics and alerts
  const can = canChime();
  if (document.activeElement !== $("volSlider")) put($("volSlider"), "value", String(S.vol));
  put($("volSlider"), "disabled", !can);
  put($("volVal"), "text", S.mute ? "Off" : S.vol + "%");
  put($("soundSub"), "text", can ? "On top of your phone's media volume. Silent mode doesn't mute web apps, so use the speaker button up top" : "This browser can't play sounds from a page. You still get the buzz and flash");
  drawVoices();
  put($("touchSwitch"), "checked", S.touchSound); put($("touchSwitch"), "disabled", !can);
  put($("hapticSwitch"), "checked", S.haptic);
  put($("alertSwitch"), "checked", S.alertOn);
  put($("warnSwitch"), "checked", S.warnOn);
  put($("tellSwitch"), "checked", S.tellOn);
  put($("askSwitch2"), "checked", S.askOn);
  put($("soundSwitch"), "checked", S.alertSound); put($("soundSwitch"), "disabled", !can);
  put($("alertTest"), "disabled", !S.alertOn);
  drawAway();
  // The Crafty's own settings. One it doesn't offer is hidden, not shown broken.
  put($("setOffline"), "hidden", live);
  const canB = live && has("boost") && S.boost != null;
  put($("boostRow"), "hidden", live && !has("boost"));
  put($("boostVal"), "text", canB ? "+" + Math.round(dU(S.boost)) + "°" : "--");
  put($("boostMinus"), "disabled", !canB || S.boost <= 0);
  put($("boostPlus"), "disabled", !canB || Math.round(dU(S.boost)) >= Math.round(dU(LIM.BOOST_MAX)));
  drawShutoff(live);
  put($("ledRow"), "hidden", live && !has("led"));
  put($("ledSlider"), "disabled", !live || S.led == null);
  if (S.led != null) put($("ledSlider"), "value", String(clamp(Math.round(S.led / 10) * 10, 0, 100)));
  put($("ledVal"), "text", live && S.led != null ? S.led + "%" : "--");
  const reg = live && has("status2") && S.status2 != null;
  put($("vibRow"), "hidden", live && !has("status2"));
  put($("chargeRow"), "hidden", live && !has("status2"));
  put($("vibSwitch"), "disabled", !reg || S.flagBusy);
  put($("chargeSwitch"), "disabled", !reg || S.flagBusy);
  if (reg) { put($("vibSwitch"), "checked", !(S.status2 & BIT.NO_VIBRATION)); put($("chargeSwitch"), "checked", !(S.status2 & BIT.NO_CHARGE_LIGHT)); }
  put($("findBtn"), "hidden", live && !(has("status2") && isPlus()));
  put($("findBtn"), "disabled", !reg || S.flagBusy);
  // Device info
  put($("infoModel"), "text", S.fw ? (isPlus() ? "Crafty+" : "Crafty") + (S.demo ? " (demo)" : "") : "--");
  put($("infoFw"), "text", S.fw || "--");
  put($("infoBle"), "text", S.bleFw || "--");
  put($("infoSerial"), "text", S.serial || "--");
  put($("infoUse"), "text", S.useH == null ? "--" : `${S.useH} h${S.useM == null ? "" : " " + S.useM + " min"}`);
  put($("infoBatt"), "text", live && S.battery != null ? S.battery + "%" + (charger() ? full() ? ", full" : ", charging" : "") : "--");
  put($("disconnectBtn"), "hidden", !live && !S.reconnecting);
  put($("disconnectBtn"), "text", S.demo ? "Leave the demo" : "Disconnect");
  put($("forgetBtn"), "hidden", !S.device || S.demo);
}
// Little pictures of each look: its background, a slice of dial in its own heat colors
function drawLooks() {
  const box = $("looks");
  if (!box.firstChild) for (const id of LOOK_IDS) {
    const b = make("button", { class: "look", "data-look": id }, null, box), s = svgEl("svg", { viewBox: "0 0 64 48", preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true" }, b);
    svgEl("rect", { width: 64, height: 48, fill: LOOKS[id].bar }, s);
    for (let i = 0; i <= 12; i++) { const c = 160 + i * 50 / 12, a = 180 + i * 15, [x0, y0] = polar(a, 19, 32, 38), [x1, y1] = polar(a, 27, 32, 38); svgEl("line", { x1: n1(x0), y1: n1(y0), x2: n1(x1), y2: n1(y1), stroke: heatColor(c, id), "stroke-width": 3.6, "stroke-linecap": "round" }, s); }
    make("span", {}, LOOKS[id].name, b);
    b.addEventListener("click", () => { setLook(id); sound("tap"); });
  }
  for (const b of box.children) { const on = b.getAttribute("data-look") === S.look; put(b, "@class", "look" + (on ? " on" : "")); put(b, "@aria-pressed", String(on)); }
}
function drawVoices() {
  const box = $("voices");
  if (!box.firstChild) for (const id in VOICES) { const b = make("button", { class: "seg-btn", "data-voice": id }, VOICES[id].name, box); b.addEventListener("click", () => setVoice(id)); }
  for (const b of box.children) { const on = b.getAttribute("data-voice") === S.voice; put(b, "@class", "seg-btn" + (on ? " on" : "")); put(b, "@aria-pressed", String(on)); }
}
