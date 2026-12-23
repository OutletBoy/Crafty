#!/usr/bin/env node
// Draws the app icons into ../web/. Node only, no packages:  node src-r22/tools/make-icons.js
// The picture is the app's own ring: a dark tile, a grey track, an orange arc three quarters round with a white knob
// at its end, and a green dot in the middle (ready). Each pixel is sampled 4x4 for smooth edges.
//   icon-192.png, icon-512.png   rounded tile with clear corners (purpose "any")
//   icon-maskable-512.png        the same picture smaller on a full square, so a launcher can cut it to any shape
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');

const C = { bg: [0x15, 0x19, 0x1f], track: [0x2a, 0x31, 0x3b], heat: [0xff, 0x7a, 0x3d], knob: [0xee, 0xf1, 0xf5], ready: [0x3d, 0xdc, 0x84] };
const TAU = Math.PI * 2;

// Colour of one point, in tile units: x and y run 0..1. Returns [r, g, b, a].
function paint(x, y, maskable) {
  const k = maskable ? 0.62 : 0.86;                 // how much of the tile the ring fills
  if (!maskable) {                                  // rounded corners
    const r = 0.22, dx = Math.max(0, Math.abs(x - 0.5) - (0.5 - r)), dy = Math.max(0, Math.abs(y - 0.5) - (0.5 - r));
    if (dx * dx + dy * dy > r * r) return [0, 0, 0, 0];
  }
  const u = (x - 0.5) / k, v = (y - 0.5) / k, d = Math.hypot(u, v);
  const R = 0.36, W = 0.085;                        // ring radius and half-width... of the unit ring
  let a = Math.atan2(u, -v); if (a < 0) a += TAU;   // 0 at the top, clockwise
  const sweep = 0.75 * TAU, ex = Math.sin(sweep) * R, ey = -Math.cos(sweep) * R;
  if (Math.hypot(u - ex, v - ey) <= W * 1.05) return [...C.knob, 255];                       // knob at the arc's end
  if (Math.hypot(u, v + R) <= W / 2 && true) return [...C.heat, 255];                        // round start cap
  if (Math.abs(d - R) <= W / 2) return [...(a <= sweep ? C.heat : C.track), 255];
  if (d <= 0.12) return [...C.ready, 255];
  return [...C.bg, 255];
}

function render(size, maskable) {
  const px = Buffer.alloc(size * size * 4), N = 4;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sj = 0; sj < N; sj++) for (let si = 0; si < N; si++) {
      const c = paint((i + (si + 0.5) / N) / size, (j + (sj + 0.5) / N) / size, maskable);
      r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3];
    }
    const o = (j * size + i) * 4;
    px[o] = a ? Math.round(r / a) : 0; px[o + 1] = a ? Math.round(g / a) : 0; px[o + 2] = a ? Math.round(b / a) : 0; px[o + 3] = Math.round(a / (N * N));
  }
  return px;
}

// A minimal PNG writer (8-bit RGBA)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]), sum = Buffer.alloc(4); sum.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, sum]);
}
function png(size, px) {
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 6; // 8 bits, RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let j = 0; j < size; j++) px.copy(raw, j * (size * 4 + 1) + 1, j * size * 4, (j + 1) * size * 4); // filter byte 0 per row
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const ICONS = [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['icon-maskable-512.png', 512, true]];
const make = () => ICONS.map(([name, size, maskable]) => [name, png(size, render(size, maskable))]);
module.exports = { make, ICONS };
if (require.main === module) {
  const out = path.join(__dirname, '..', 'web');
  for (const [name, buf] of make()) { fs.writeFileSync(path.join(out, name), buf); console.log(`Wrote web/${name} (${buf.length} bytes)`); }
}
