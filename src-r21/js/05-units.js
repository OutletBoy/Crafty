// ---- °F and °C ----
// Inside the page everything is °C. Only what's shown and typed is in your chosen unit.
const toU = c => S.unit === "F" ? c * 9 / 5 + 32 : c;
const fromU = v => S.unit === "F" ? (v - 32) * 5 / 9 : v;
const dU = c => S.unit === "F" ? c * 9 / 5 : c; // a difference, like Boost
const fmt = c => c == null ? "--" : String(Math.round(toU(c)));
const deg = () => "°" + S.unit;
const PRESETS = { C: [180, 195, 205], F: [365, 380, 400] }; // 180 °C is S&B's base, 195 °C its Boost level
const snapC = c => clamp(fromU(Math.round(toU(c))), LIM.MIN, LIM.MAX); // whole degrees in your unit
const limU = () => [Math.ceil(toU(LIM.MIN)), Math.floor(toU(LIM.MAX))];
// A Crafty set to °F reports its target in °F x10. Anything over 210 can only be °F.
const fToC = f => (f - 32) / 1.8;
function readTarget(dv) { const t = u16(dv) / 10; if (t > LIM.MAX) { S.devF = true; return fToC(t); } if (t >= LIM.MIN) S.devF = false; return t; }
// The chamber never reaches 260 °C, so a reading over 260 is °F too
function readCurrent(dv) { const t = u16(dv) / 10; if (t > 260 && t <= 450) S.devF = true; return S.devF ? fToC(t) : t; }
// Writes go back in the Crafty's own unit. Boost is assumed to follow it (a difference, so x1.8). Not confirmed on a
// Crafty set to °F; reading and writing back gives the same raw number either way.
const rawTarget = c => enc16((S.devF ? c * 1.8 + 32 : c) * 10);
const rawBoost = c => enc16((S.devF ? c * 1.8 : c) * 10);
const readBoost = dv => u16(dv) / 10 / (S.devF ? 1.8 : 1);
