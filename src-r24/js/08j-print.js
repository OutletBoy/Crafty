// ---- Heat prints ----
// Every session leaves its own mark, the way heat leaves colors on titanium. Once around, clockwise from the top, is
// the whole session; each spoke is a moment, longer and further along the heat colors the hotter the chamber was. The
// dots inside count the minutes. No two sessions come out the same, and with practice you can read one at a glance.
// The same shapes draw on the page (SVG) and into the picture you can save (canvas).
function tempAt(tr, sec) {
  let i = 0; while (i < tr.length - 1 && tr[i + 1][0] <= sec) i++;
  const a = tr[i], b = tr[Math.min(i + 1, tr.length - 1)];
  return b[0] > a[0] ? a[1] + (b[1] - a[1]) * clamp((sec - a[0]) / (b[0] - a[0]), 0, 1) : a[1];
}
function printShapes(s, n, look = S.look) {
  const out = { spokes: [], dots: [] }, tr = s.tr; if (tr.length < 2) return out;
  const total = Math.max(tr[tr.length - 1][0], 1), w = n > 80 ? 3 : 6.4;
  for (let i = 0; i < n; i++) {
    const c = tempAt(tr, total * (i + 0.5) / n), a = -90 + 360 * (i + 0.5) / n, r1 = 42 + 53 * Math.pow(dialPos(c), 1.35);
    const [x0, y0] = polar(a, 40, 100, 100), [x1, y1] = polar(a, r1, 100, 100);
    out.spokes.push({ x0: n1(x0), y0: n1(y0), x1: n1(x1), y1: n1(y1), w, color: heatColor(c, look) });
  }
  if (n > 80) { const m = Math.min(60, Math.round(s.on / 60)); for (let i = 0; i < m; i++) { const [x, y] = polar(-90 + 360 * i / Math.max(m, 12), 29, 100, 100); out.dots.push({ x: n1(x), y: n1(y), r: 1.7 }); } }
  return out;
}
function drawPrint(svg, s, n) {
  const p = printShapes(s, n); clear(svg);
  for (const k of p.spokes) svgEl("line", { x1: k.x0, y1: k.y0, x2: k.x1, y2: k.y1, stroke: k.color, "stroke-width": k.w, "stroke-linecap": "round" }, svg);
  for (const d of p.dots) svgEl("circle", { cx: d.x, cy: d.y, r: d.r, fill: "var(--dim)" }, svg);
}
// A made-up session for the empty log and the very first screen. Shape only; it is never counted or saved.
function samplePrint(steps = [185, 193, 204], mins = 9, seed = 7) {
  const tr = [], T = mins * 60; let c = 24, r = seed;
  for (let t = 0; t <= T; t += 5) { const aim = steps[Math.min(steps.length - 1, Math.floor(steps.length * t / T))]; r = (r * 16807) % 2147483647; const draw = t > 70 && (t + seed * 5) % 45 < 10 ? 7 : 0; c += clamp(aim - draw - c, -4, 16) * (c < aim - 20 ? 1 : 0.6); tr.push([t, clamp(c + (r % 100) / 100 - 0.5, 20, 210)]); }
  return { tr, on: T, st: [] };
}
// Before connecting, the dial's middle shows your last session's print (or the sample, the first time)
let hubKey = "";
function drawHubPrint() {
  const s = logAll()[0], key = (s ? s.id + ":" + Math.floor(s.on / 10) : "sample") + S.look; if (key === hubKey) return; hubKey = key;
  drawPrint($("hubPrint"), s && s.tr.length > 1 ? s : samplePrint(), 120);
}

// The picture: 1080 x 1350, drawn on this phone and saved to its downloads. Nothing is sent anywhere.
function printPicture(s, cv) {
  const W = 1080, H = 1350, x = cv.getContext("2d"), css = getComputedStyle(document.documentElement), v = k => css.getPropertyValue(k).trim(), k = W * 0.86 / 200, ox = W * 0.07, oy = 90;
  cv.width = W; cv.height = H; x.fillStyle = v("--bg") || "#141517"; x.fillRect(0, 0, W, H);
  x.lineCap = "round";
  for (const q of printShapes(s, 180).spokes) { x.strokeStyle = q.color; x.lineWidth = 2.3 * k; x.beginPath(); x.moveTo(ox + q.x0 * k, oy + q.y0 * k); x.lineTo(ox + q.x1 * k, oy + q.y1 * k); x.stroke(); }
  x.textAlign = "center"; x.fillStyle = v("--ink") || "#f3f0e8"; x.font = '650 64px "National Park", sans-serif';
  x.fillText(`${minsText(s.on)}, ${tempsText(s) || fmt(topHot(s)) + "°"}`, W / 2, 1165);
  x.fillStyle = v("--dim") || "#a9a79f"; x.font = '500 40px "National Park", sans-serif';
  x.fillText(`${dayName(s.at).replace(/^(Today|Yesterday)$/, () => { const d = new Date(s.at); return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`; })}, ${clockText(s.at)}`, W / 2, 1235);
  return cv;
}
function saveFile(blob, name) {
  const url = URL.createObjectURL(blob), a = make("a", { href: url, download: name }); document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function sessionPicture() {
  const s = logFind(logOpenId); if (!s) return;
  try {
    const cv = printPicture(s, make("canvas"));
    cv.toBlob(b => { if (!b) { fail("Couldn't make the picture."); return; } saveFile(b, `crafty-session-${dayKey(s.at)}.png`); toast("Saved to your downloads.", 3500); }, "image/png");
  } catch (e) { fail("Couldn't make the picture."); }
}
