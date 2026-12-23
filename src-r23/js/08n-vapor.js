// ---- Vapor ----
// The slow wisps behind the big number. Not decoration for its own sake: they thicken as the chamber heats, run full
// and steady once it's ready, take the temperature's color, and thin out as it cools, so the state reads from the
// corner of an eye. Drawn small and scaled up (which is what makes it soft), about 20 times a second, and only while
// the dial is on screen and there is heat to show. Off with the Moving vapor switch or the phone's reduced-motion setting.
const VP = { x: null, on: false, last: 0, t: 0, level: 0, sprites: {}, n: 15 };
const calm = () => { try { return !S.motion || matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return !S.motion; } };
// How much vapor to show, 0..1
function vaporLevel() {
  if (!liveNow() || S.current == null) return 0;
  const c = S.current;
  if (!heaterOn()) return clamp((c - 60) / 160, 0, 1) * 0.5;
  return readyNow() ? 1 : clamp((c - 40) / Math.max((aimC() || 180) - 40, 20), 0.08, 1) * 0.6;
}
function vaporSprite(color) {
  if (VP.sprites[color]) return VP.sprites[color];
  const s = document.createElement("canvas"); s.width = s.height = 64; const g = s.getContext("2d"); if (!g) return null;
  const [r, gg, b] = hexRgb(color), f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, `rgba(${r},${gg},${b},.62)`); f.addColorStop(0.45, `rgba(${r},${gg},${b},.22)`); f.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  if (Object.keys(VP.sprites).length > 12) VP.sprites = {};
  return (VP.sprites[color] = s);
}
// One picture of the wisps at time t (seconds). Each climbs on its own weaving path, swelling and fading as it goes.
function vaporPaint(x, size, t, level, color) {
  x.clearRect(0, 0, size, size); if (level <= 0.01) return;
  const s = vaporSprite(color); if (!s) return;
  x.globalCompositeOperation = lookNow().glow;
  for (let i = 0; i < VP.n; i++) {
    const seed = i * 2.399, speed = 0.05 + (i % 5) * 0.011, p = (t * speed * (0.6 + level * 0.6) + i / VP.n) % 1; // how far up it is
    const sway = Math.sin(seed + t * 0.35 + p * 5) * (0.06 + p * 0.2) + Math.sin(seed * 3 + p * 9) * 0.05;
    const px = size * (0.5 + Math.sin(seed) * 0.17 * (1 - p * 0.4) + sway), py = size * (1.02 - p * 1.0), r = size * (0.15 + p * 0.26);
    x.globalAlpha = Math.sin(Math.PI * p) * level * 0.62;
    x.drawImage(s, px - r, py - r * 1.25, r * 2, r * 2.5);
  }
  // Fade out toward the rim, so there's no hard edge where the wisps meet the dial
  x.globalAlpha = 1; x.globalCompositeOperation = "destination-in";
  const f = x.createRadialGradient(size / 2, size / 2, size * 0.2, size / 2, size / 2, size / 2);
  f.addColorStop(0, "rgba(0,0,0,1)"); f.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = f; x.fillRect(0, 0, size, size);
  x.globalCompositeOperation = "source-over";
}
function vaporFrame(ts) {
  if (!VP.on) return;
  const covered = SHEETS.some(id => !$(id).hidden && id !== "stepsSheet" && id !== "bowlSheet");
  const want = vaporLevel();
  if (document.visibilityState !== "visible" || calm() || (want === 0 && VP.level < 0.02)) { VP.on = false; if (VP.x) VP.x.clearRect(0, 0, 132, 132); return; } // stops the loop; vaporKick starts it again
  if (ts - VP.last >= 48 && !covered) {
    const dt = Math.min(0.2, (ts - VP.last) / 1000); VP.last = ts; VP.t += dt; VP.level += (want - VP.level) * Math.min(1, dt * 0.9);
    vaporPaint(VP.x, 132, VP.t, VP.level, heatColor(S.current != null ? S.current : 40));
  }
  raf(vaporFrame);
}
function vaporKick() {
  if (VP.on || calm() || document.visibilityState !== "visible" || vaporLevel() === 0) return;
  if (!VP.x) { try { VP.x = $("vapor").getContext("2d"); } catch (e) {} if (!VP.x) return; }
  VP.on = true; VP.last = 0; raf(vaporFrame);
}
watchers.push(vaporKick);
