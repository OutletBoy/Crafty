// ---- The big view ----
// For a phone propped on a table: one huge number, and the screen itself is the gauge. It fills with the temperature's
// color as the chamber heats, and the whole screen is solid color once it's ready. Tap the middle of the dial to open it.
function drawGlance(live = liveNow()) {
  if ($("glance").hidden) return;
  const heating = live && heaterOn(), ready = live && readyNow(), aim = aimC(), st = stateNow(live), hurry = hurryNow();
  put($("glance"), "class", "glance" + (ready ? " ready" : ""));
  const p = ready ? 1 : heating && S.current != null && aim ? clamp((S.current - 25) / Math.max(aim - 25, 10), 0, 0.97) : 0;
  put($("glanceFill"), "height", Math.round(p * 100) + "%");
  put($("glanceFill"), "opacity", ready ? "1" : "0.38");
  put($("glanceState"), "text", st.text);
  putDeg($("glanceNum"), live ? fmt(S.current) : "--");
  const parts = [], e = B.bowl && !B.bowl.done && B.bowl.secs ? bmNow(B.bowl, BL, B.prefs.fill, bowlAimC()) : null;
  if (hurry !== null) parts.push(`${mmss(Math.ceil(leftNow()))} to shut-off`);
  if (e) parts.push(e.done ? "Bowl looks done" : `${Math.round(e.left * 100)}% THC left`);
  put($("glanceLine"), "text", parts.join(" · "));
  const chase = heating ? ghostAsks() : null, up = chase != null ? chase : heating ? nextRung() : null;
  put($("glanceStep"), "hidden", up == null);
  if (up != null) put($("glanceStep"), "text", chase != null ? `Ghost is at ${fmt(up)}°` : `Up to ${fmt(up)}°`);
  put($("glanceKeep"), "hidden", hurry === null || !has("target"));
  put($("glanceKeep"), "text", S.keepBusy ? "Restarting…" : "Keep going");
  put($("glanceKeep"), "disabled", S.keepBusy);
  put($("glanceKeep"), "class", "glance-btn" + (hurry === " last" ? " last" : ""));
}
