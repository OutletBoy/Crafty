// ---- The Crafty's Bluetooth map ----
// Checked Dec 7, 2026 against two open-source projects that talk to the Crafty: reactive-volcano-app
// (firsttris, docs/protocol.md) and snb-ble (lorek123, protocol.py), plus our own recordings from a Crafty+ on
// firmware V04.26. Only values both describe the same way are used. Nothing here writes an unlabeled value.
const SUFFIX = "-4c45-4b43-4942-265a524f5453";
const U = h => h.padStart(8, "0") + SUFFIX;
const SVC = { control: U("1"), info: U("2"), status: U("3") };
const CH = {
  current:     ["control", U("11")],  // chamber temperature, °C x10 (°F x10 when the Crafty is set to °F). Notifies
  target:      ["control", U("21")],  // target, same format. Read and write
  boost:       ["control", U("31")],  // how much Boost adds, °C x10. Read and write
  battery:     ["control", U("41")],  // percent. Notifies
  led:         ["control", U("51")],  // light brightness 0-100. Read and write
  autoOffSet:  ["control", U("61")],  // auto shut-off time in seconds. Read; written only from 08e-shutoff.js
  autoOffLeft: ["control", U("71")],  // seconds left before it shuts off. Notifies
  heaterOn:    ["control", U("81")],  // write 0x0000
  heaterOff:   ["control", U("91")],  // write 0x0000
  firmware:    ["info",    U("32")],  // text, like "V04.26"
  serial:      ["info",    U("52")],  // text, first 8 characters
  bleFw:       ["info",    U("72")],  // Bluetooth firmware: 3 bytes, major.minor.patch
  useHours:    ["status",  U("23")],  // heater use, whole hours
  useMins:     ["status",  U("1e3")], // ...plus minutes
  battReg:     ["status",  U("63")],  // battery register: 0x50 (both bits) = full
  battReg2:    ["status",  U("73")],  // battery register 2: bit 13 = charger supplying power
  power:       ["status",  U("83")],  // bit 0 = charger plugged in
  project:     ["status",  U("93")],  // heater, Boost, Superboost, at temperature. Notifies (newer firmware)
  status2:     ["status",  U("1c3")], // settings bits, see BIT. Read and write the whole value
  unlock:      ["status",  U("1b3")]  // takes the code the maker's own app sends right before a new shut-off time
};
// Values the Crafty pushes when they change. The rest are read on connect and every few seconds.
const NOTIFY = ["current", "battery", "project", "status2", "autoOffLeft"];
const BIT = {
  HEATER: 1 << 4, BOOST: 1 << 5, SUPER: 1 << 6, READY: 1 << 8,   // project register
  NO_VIBRATION: 1 << 0, NO_CHARGE_LIGHT: 1 << 1, FIND: 1 << 3,    // status register 2 (the first two mean "off" when set)
  CHARGER: 1 << 0,                                                // power
  SUPPLYING: 1 << 13,                                             // battery register 2
  FULL: 0x50                                                      // battery register, both bits
};
// S&B: Crafty+ goes up to 210 °C / 410 °F. Boost is capped at 30 °C here, the same as Superboost's +30.
const LIM = { MIN: 40, MAX: 210, BOOST_MAX: 30 };
// The shut-off time: S&B's help page says 1 to 5 minutes, set from their web app. The code is the one that app sends
// (storzandbickel-ble 0.1.25 and reactive-volcano-app agree). It is only ever written straight before autoOffSet.
const OFF = { MIN: 60, MAX: 300, STEP: 30, CODE: 815 };
const CFG = {
  connectTimeout: 12000, opTimeout: 6000, retry: [1000, 2000, 4000, 8000, 15000, 30000, 30000], poll: 5000, settle: 600,
  seek: [0, 3000, 6000],     // opening the app: tries at getting a remembered Crafty back before leaving it to the Connect button
  seekWait: 4000,            // ...and how long to listen for it nearby before each try, where the browser can listen
  keepCheck: 3500,           // Keep going: how long the countdown gets to show it restarted
  keepStep: 500,             // ...asking this often
  keepDip: 800,              // ...and how long the setting sits one degree down before it goes back
  soon: 60, last: 20,        // countdown turns yellow, then red, with this many seconds left
  alertGap: 8000,            // never two ready alerts closer together than this
  flash: 2400,               // how long the ring pulses green
  stale: 12000,              // no temperature for this long while connected: say so
  updateEvery: 3600000       // look for a newer version at most this often while the app stays open
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const u16 = dv => !dv || dv.byteLength === 0 ? 0 : dv.byteLength === 1 ? dv.getUint8(0) : dv.getUint16(0, true);
const enc16 = v => { const b = new ArrayBuffer(2); new DataView(b).setUint16(0, Math.round(v) & 0xffff, true); return b; };
const text = dv => new TextDecoder().decode(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength)).replace(/\0+$/, "").trim();
const bleVersion = dv => dv.byteLength >= 3 ? `${dv.getUint8(0)}.${dv.getUint8(1)}.${dv.getUint8(2)}` : String(u16(dv));
// Firmware 3.x and newer is a Crafty+ (both sources). "V04.26" -> 4
const fwMajor = fw => { const m = /^V?0*(\d+)\./i.exec(String(fw).trim()); return m ? +m[1] : NaN; };
const now = () => Date.now();
