// ---- Heat colors ----
// The idea the whole look hangs on: hot titanium takes on colors in a fixed order as it heats (straw, gold, copper,
// rose, violet, blue, cyan). Here every temperature has its own color in the same way, and it is the same color
// wherever that temperature appears: the dial, the step buttons, the bowl, the charts and the session prints.
// Each look below brings its own ramp. A ramp is a list of [°C, color] pairs; colors in between are mixed in OKLab,
// which keeps the brightness even. The matching CSS variables (backgrounds, text) are in styles.css under [data-look].
const LOOKS = {
  titanium: { name: "Titanium", bar: "#141517", glow: "lighter",
    ramp: [[40, "#6f7780"], [130, "#a3a39d"], [160, "#e6d8a8"], [174, "#f2bd55"], [184, "#f18f5e"], [192, "#ec6a92"], [199, "#b37af2"], [205, "#7894ff"], [210, "#4fd0ee"]] },
  ember: { name: "Ember", bar: "#17110e", glow: "lighter",
    ramp: [[40, "#6e5a51"], [130, "#9c4a3a"], [160, "#de4f38"], [175, "#f0602f"], [187, "#fb8130"], [198, "#ffae43"], [206, "#ffd67a"], [210, "#fff0c2"]] },
  aurora: { name: "Aurora", bar: "#0b1716", glow: "lighter",
    ramp: [[40, "#48625f"], [130, "#4f8f86"], [160, "#4bc3a7"], [174, "#6fe08d"], [186, "#c3e86b"], [197, "#f0cf6a"], [204, "#f59ac0"], [210, "#cf97ff"]] },
  daylight: { name: "Daylight", bar: "#f1ede4", glow: "source-over",
    ramp: [[40, "#8f8c84"], [130, "#867748"], [160, "#836008"], [174, "#9c5a00"], [184, "#b8481a"], [192, "#b82a5b"], [199, "#8340c4"], [205, "#3f57cf"], [210, "#0a7091"]] },
  night: { name: "Night", bar: "#000000", glow: "lighter",
    ramp: [[40, "#6b211a"], [130, "#a5301f"], [160, "#dd4a35"], [180, "#e65c40"], [195, "#ef734d"], [210, "#fb925f"]] }
};
Object.setPrototypeOf(LOOKS, null); // a saved name like "constructor" must not count as a look
const LOOK_IDS = Object.keys(LOOKS);
const lookNow = () => LOOKS[S.look] || LOOKS.titanium;

const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const fromLin = v => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055, 0, 1));
function toLab(hex) {
  const [r, g, b] = hexRgb(hex).map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromLab([L, a, b]) {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
  return "#" + [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(v => fromLin(v).toString(16).padStart(2, "0")).join("");
}
const mixHex = (a, b, t) => { const x = toLab(a), y = toLab(b); return fromLab(x.map((v, i) => v + (y[i] - v) * t)); };
// The color of a temperature (°C) in a look. Worked out once per whole degree and remembered.
const heatMemo = {};
function heatColor(c, look = S.look) {
  const L = LOOKS[look] || LOOKS.titanium, r = L.ramp, k = Math.round(clamp(c, r[0][0], r[r.length - 1][0]));
  const memo = heatMemo[look] || (heatMemo[look] = {});
  if (memo[k]) return memo[k];
  let i = 0; while (i < r.length - 2 && k > r[i + 1][0]) i++;
  return (memo[k] = mixHex(r[i][1], r[i + 1][1], clamp((k - r[i][0]) / (r[i + 1][0] - r[i][0]), 0, 1)));
}
// For anything with words on it (buttons, steps): cool settings use the color of 160 °C, where the ramps are bright enough
// for the text color --on to stay readable. The tests check --on against every degree from there up.
const faceColor = c => heatColor(Math.max(c, 160));
// A plain word for a temperature. These are everyday words for the character of the vapor, not measurements.
const ZONES = [[0, "Warming"], [160, "Light"], [176.5, "Flavor"], [187.5, "Balanced"], [198.5, "Thick"], [207, "Max"]];
const zoneOf = c => { let n = ZONES[0][1]; for (const [from, name] of ZONES) if (c >= from) n = name; return n; };

// Puts a look on the page: the CSS variables follow data-look, the phone's status bar follows theme-color.
function applyLook() {
  const root = document.documentElement;
  root.setAttribute("data-look", LOOKS[S.look] ? S.look : "titanium");
  const m = document.getElementById("themeColor"); if (m) m.setAttribute("content", lookNow().bar);
}
function setLook(id) {
  if (!LOOKS[id]) return;
  S.look = id; store.set(KEY.look, id); applyLook(); dialPaint(); render();
}
