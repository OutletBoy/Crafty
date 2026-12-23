// ---- Sound and haptics ----
// One instrument, played differently, instead of a drawer of unrelated bleeps. Every temperature has its own note the
// way it has its own color: turning the dial up runs up the instrument, and the ready chime is a chord built on the
// note of the temperature you asked for. Each sound has a buzz with the same rhythm, so it also reads with sound off.
//
// How it's made: no sound files. A struck bar rings at a few fixed multiples of its note, each fading at its own rate;
// VOICES lists those for four instruments. noteInto() adds one strike to a buffer, SOUNDS says which strikes make up
// each event, and soundBuffer() mixes them with a short room echo, evens out the loudness and keeps the result.
// These are plain number functions, so the tests render every sound and measure it.
const VOICES = {
  titanium: { name: "Titanium", modes: [[1, 1, 1], [2.756, 0.42, 0.55], [5.404, 0.2, 0.3], [8.933, 0.08, 0.16]], ring: 1.15, tap: 0.10, up: 1 },
  wood:     { name: "Wood",     modes: [[1, 1, 0.5], [3.93, 0.3, 0.16], [9.2, 0.1, 0.07]], ring: 0.6, tap: 0.22, up: 0.5 },
  glass:    { name: "Glass",    modes: [[1, 1, 1.3], [2.32, 0.24, 0.9], [4.25, 0.16, 0.55], [6.63, 0.09, 0.34]], ring: 1.6, tap: 0.04, up: 1 },
  arcade:   { name: "Arcade",   modes: null, ring: 0.34, tap: 0, up: 0.5 }
};
const RATE = 44100;
// Adds one strike to buf (mono). at and vel: when (s) and how hard (0..1). short: a damped tap.
function noteInto(buf, voice, hz, at, vel, short) {
  const V = VOICES[voice] || VOICES.titanium, f0 = hz * V.up, i0 = Math.round(at * RATE);
  if (!V.modes) { // arcade: a square wave with a quick fade and a tiny upward flick at the start
    const len = Math.min(buf.length - i0, Math.round(RATE * (short ? 0.045 : V.ring)));
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / RATE, env = Math.min(1, i / 60) * Math.exp(-t / (short ? 0.014 : 0.11)) * Math.min(1, (len - i) / 200);
      ph += f0 * (t < 0.018 && !short ? 0.75 : 1) / RATE;
      buf[i0 + i] += vel * 0.3 * env * (ph % 1 < 0.5 ? 1 : -1);
    }
    return;
  }
  for (const [ratio, amp, life] of V.modes) {
    const f = f0 * ratio; if (f > 15000) continue;
    const fall = (short ? 0.03 : V.ring * 0.34) * life, len = Math.min(buf.length - i0, Math.round(RATE * fall * 7)), w = 2 * Math.PI * f / RATE;
    // A soft-headed mallet: gentle strikes carry less of the upper ringing
    const a = vel * amp * (ratio === 1 ? 1 : 0.35 + 0.65 * vel);
    // sin() by recurrence: two multiplies per sample instead of a library call
    let y1 = Math.sin(-w), y2 = Math.sin(-2 * w); const k = 2 * Math.cos(w), d = Math.exp(-1 / (fall * RATE)); let env = a;
    for (let i = 0; i < len; i++) {
      const y = k * y1 - y2; y2 = y1; y1 = y;
      buf[i0 + i] += y * env * (i < 44 ? i / 44 : 1) * (i > len - 200 ? (len - i) / 200 : 1); env *= d;
    }
  }
  // The knock of the strike itself: a couple of milliseconds of soft noise
  let seed = Math.round(hz * 7) + 1, lp = 0;
  for (let i = 0, n = Math.min(buf.length - i0, 260); i < n && V.tap; i++) {
    seed = (seed * 16807) % 2147483647; lp += 0.35 * (seed / 1073741823.5 - 1 - lp);
    buf[i0 + i] += lp * vel * V.tap * (1 - i / n) * Math.min(1, i / 20);
  }
}
// The note of a temperature: smooth along the dial, a bit over an octave from 160 to 210 °C, D5 to about G6
const noteAt = c => 587.33 * Math.pow(2, clamp((c - 160) / 50, -0.35, 1) * 1.4);
const semi = (hz, n) => hz * Math.pow(2, n / 12);
// Nearest note of D major pentatonic, so any chord built on it sits well with the others
const PENTA = [0, 2, 4, 7, 9];
function tuned(c) {
  const st = 12 * Math.log2(noteAt(c) / 293.66); let best = 0, bd = 99;
  for (let o = -12; o <= 36; o += 12) for (const p of PENTA) if (Math.abs(o + p - st) < bd) { bd = Math.abs(o + p - st); best = o + p; }
  return semi(293.66, best);
}
// Every sound: secs, loud (target peak, 0..1), and its strikes [note, seconds in, how hard, short?]. c is a temperature.
Object.setPrototypeOf(VOICES, null);
const SOUNDS = {
  click:   { kind: "touch", loud: 0.16, secs: 0.12, buzz: 5,  notes: c => [[noteAt(c), 0, 0.5, true]] },
  tap:     { kind: "touch", loud: 0.2, secs: 0.16, buzz: 8,  notes: () => [[587.33, 0, 0.5, true]] },
  step:    { kind: "touch", loud: 0.4, secs: 1.3, buzz: [12, 40, 18], notes: c => [[semi(tuned(c), -12), 0, 0.55], [tuned(c), 0.085, 0.8]] },
  heat:    { kind: "touch", loud: 0.42, secs: 1.5, buzz: [14, 50, 26], notes: () => [[293.66, 0, 0.7], [440, 0.09, 0.7], [587.33, 0.18, 0.85]] },
  stop:    { kind: "touch", loud: 0.36, secs: 1.3, buzz: [26, 50, 12], notes: () => [[587.33, 0, 0.6], [440, 0.1, 0.55], [293.66, 0.2, 0.7]] },
  keep:    { kind: "touch", loud: 0.36, secs: 1.2, buzz: 20, notes: () => [[440, 0, 0.6], [659.26, 0.11, 0.75]] },
  hello:   { kind: "touch", loud: 0.36, secs: 1.5, buzz: 15, notes: () => [[293.66, 0, 0.5], [440, 0.12, 0.6], [659.26, 0.24, 0.6], [880, 0.36, 0.5]] },
  bye:     { kind: "touch", loud: 0.3, secs: 1.3, buzz: 10, notes: () => [[659.26, 0, 0.5], [440, 0.14, 0.5]] },
  ready:   { kind: "alert", loud: 0.8, secs: 2.8, buzz: [180, 90, 180], notes: c => { const r = tuned(c); return [[semi(r, -12), 0, 0.75], [r, 0.13, 0.8], [semi(r, 7), 0.26, 0.85], [semi(r, 12), 0.39, 1], [semi(r, 12), 0.75, 0.5]]; } },
  warn:    { kind: "alert", loud: 0.62, secs: 1.5, buzz: [90, 110, 90], notes: () => [[880, 0, 0.8], [659.26, 0.2, 0.75]] },
  last:    { kind: "alert", loud: 0.78, secs: 1.7, buzz: [120, 70, 120, 70, 220], notes: () => [[880, 0, 0.9], [659.26, 0.15, 0.85], [880, 0.42, 0.95], [659.26, 0.57, 0.9]] },
  off:     { kind: "alert", loud: 0.6, secs: 2, buzz: [300, 80, 60], notes: () => [[587.33, 0, 0.75], [440, 0.17, 0.7], [329.63, 0.34, 0.7], [293.66, 0.51, 0.9]] },
  bowl:    { kind: "alert", loud: 0.58, secs: 2.6, buzz: [60, 120, 160], notes: () => [[293.66, 0, 0.9], [440, 0.02, 0.5], [739.99, 0.32, 0.5], [880, 0.46, 0.45]] },
  full:    { kind: "alert", loud: 0.56, secs: 2, buzz: [60, 60, 60], notes: () => [[440, 0, 0.6], [587.33, 0.11, 0.65], [739.99, 0.22, 0.7], [880, 0.33, 0.8]] },
  rate1:   { kind: "touch", loud: 0.3, secs: 1.3, buzz: 10, notes: () => [[440, 0, 0.6], [392, 0.1, 0.5]] },
  rate2:   { kind: "touch", loud: 0.34, secs: 1.4, buzz: 14, notes: () => [[440, 0, 0.55], [587.33, 0.1, 0.65]] },
  rate3:   { kind: "touch", loud: 0.4, secs: 1.5, buzz: [14, 40, 24], notes: () => [[440, 0, 0.5], [587.33, 0.08, 0.6], [880, 0.16, 0.75], [1174.66, 0.26, 0.5]] },
  sweet:   { kind: "touch", loud: 0.3, secs: 1.3, buzz: 22, notes: c => [[tuned(c), 0, 0.6], [semi(tuned(c), 7), 0.03, 0.4]] },
  ghost:   { kind: "alert", loud: 0.56, secs: 2.2, buzz: [40, 80, 40], notes: c => { const r = tuned(c); return [[semi(r, 12), 0, 0.35], [semi(r, 7), 0.16, 0.45], [r, 0.34, 0.7]]; } },
  error:   { kind: "touch", loud: 0.4, secs: 0.6, buzz: [30, 40, 30], notes: () => [[220, 0, 0.9, true], [207.65, 0.13, 0.9, true]] }
};
// Renders a sound to one channel of samples: strikes, a little room, then an even loudness.
function soundSamples(id, voice, c) {
  const D = SOUNDS[id], buf = new Float32Array(Math.round(D.secs * RATE));
  for (const [hz, at, vel, short] of D.notes(c)) noteInto(buf, voice, hz, at, vel, short);
  if (D.secs > 0.5) { // four quiet echoes at uneven gaps, each fed back a little: a small tiled room
    for (const [gap, g] of [[0.0297, 0.22], [0.0371, 0.2], [0.0531, 0.15], [0.0893, 0.12]]) { const n = Math.round(gap * RATE); for (let i = n; i < buf.length; i++) buf[i] += buf[i - n] * g * 0.55; }
  }
  let peak = 0; for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
  const k = peak ? D.loud * (VOICES[voice] && !VOICES[voice].modes ? 0.7 : 1) / peak : 0, // square waves sound louder than their size
    tail = Math.round(D.secs > 0.5 ? buf.length * 0.3 : 0.03 * RATE); // long-ringing glass fades out rather than stopping
  for (let i = 0; i < buf.length; i++) buf[i] *= k * Math.min(1, (buf.length - 1 - i) / tail);
  return buf;
}

// ---- Playing ----
// Browsers only let a page make sound after a tap, so any tap on the page wakes the sound up.
const A = { ctx: null, out: null, cache: new Map(), playing: 0 };
const AudioCtor = () => typeof AudioContext === "function" ? AudioContext : typeof webkitAudioContext === "function" ? webkitAudioContext : null;
const canChime = () => !!AudioCtor();
const gainNow = () => S.mute ? 0 : Math.pow(S.vol / 100, 1.6); // ears hear loudness on a curve; this makes the slider feel even
function audio() {
  if (A.ctx || !canChime()) return A.ctx;
  try {
    const c = new (AudioCtor())(); A.ctx = c;
    if (c.addEventListener) c.addEventListener("statechange", render);
    A.out = c.createGain(); A.out.gain.value = gainNow();
    // Two sounds on top of each other can't crackle: a limiter sits between the page and the speaker
    let last = c.destination;
    if (c.createDynamicsCompressor) { const l = c.createDynamicsCompressor(); l.threshold.value = -4; l.knee.value = 3; l.ratio.value = 16; l.attack.value = 0.002; l.release.value = 0.12; l.connect(c.destination); last = l; }
    A.out.connect(last);
  } catch (e) { A.ctx = null; }
  return A.ctx;
}
const wantKind = kind => !S.mute && S.vol > 0 && (kind === "touch" ? S.touchSound : S.alertSound);
const wantSound = () => wantKind("alert") || wantKind("touch");
function unlockSound() {
  if (!wantSound()) return;
  const c = audio();
  if (c && c.state !== "running") { try { Promise.resolve(c.resume()).then(render, () => {}); } catch (e) {} }
}
// A sound is wanted but the browser is still waiting for a tap
const soundLocked = () => wantKind("alert") && !!A.ctx && A.ctx.state !== "running";
function soundBuffer(id, c) {
  const D = SOUNDS[id], key = id + "|" + S.voice + (D.notes.length ? "|" + Math.round(D.kind === "touch" && id === "click" ? c * 1.8 : tuned(c)) : "");
  let b = A.cache.get(key);
  if (!b) {
    const s = soundSamples(id, S.voice, c); b = A.ctx.createBuffer(1, s.length, RATE);
    if (b.copyToChannel) b.copyToChannel(s, 0); else b.getChannelData(0).set(s);
    if (A.cache.size > 140) A.cache.delete(A.cache.keys().next().value);
    A.cache.set(key, b);
  }
  return b;
}
function playNow(id, c) {
  try {
    const src = A.ctx.createBufferSource(); src.buffer = soundBuffer(id, c);
    A.out.gain.value = gainNow(); src.connect(A.out); src.start();
  } catch (e) {}
}
// The one way anything makes a sound. force: a preview you asked for, whatever the switches say (volume still counts).
function sound(id, c = S.target != null ? S.target : BM.REF, force = false) {
  const D = SOUNDS[id]; if (!D) return;
  if (S.haptic) buzz(D.buzz);
  if (!force && !wantKind(D.kind)) return;
  const x = audio(); if (!x) return;
  if (x.state === "running") { playNow(id, c); return; }
  const asked = now();
  // Late is worse than never: if the browser only lets the sound through on a tap much later, skip it
  try { Promise.resolve(x.resume()).then(() => { if (x.state === "running" && now() - asked < 1500) playNow(id, c); }, () => {}); } catch (e) {}
}
// One click of the dial. Turning fast would machine-gun, so clicks closer than 28 ms are skipped.
// Passing the middle of your sweet spot rings instead of clicks, so you can find it without looking.
let detentAt = 0, detentC = null;
function detent(c) {
  const t = now(), was = detentC, spot = sweet().peak; detentC = c;
  if (spot != null && was != null && !same(was, spot) && (same(c, spot) || (was < spot) !== (c < spot)) && t - detentAt < 5000) { detentAt = t; sound("sweet", spot); return; }
  if (t - detentAt < 28) return; detentAt = t; sound("click", c);
}

function setVol(v, final) { S.vol = clamp(Math.round(+v), 0, 100); store.set(KEY.vol, S.vol); if (A.out) A.out.gain.value = gainNow(); if (S.vol > 0 && S.mute) setMute(false); if (final) sound("step", undefined, true); render(); }
function setMute(on) { S.mute = !!on; store.set(KEY.mute, on ? "1" : "0"); if (A.out) A.out.gain.value = gainNow(); if (!on) { unlockSound(); if (!S.vol) S.vol = 50; } render(); }
function toggleMute() { setMute(!S.mute); if (!S.mute) sound("tap"); toast(S.mute ? "Sounds off. You still get the buzzes." : "Sounds on.", 2000); }
function setVoice(id) { if (!VOICES[id]) return; S.voice = id; store.set(KEY.voice, id); unlockSound(); sound("ready", undefined, true); render(); }
// What "Hear them" in Settings offers, in the order a session plays them
const PREVIEWS = [["heat", "Heater on"], ["ready", "Ready"], ["step", "Step"], ["keep", "Keep going"], ["bowl", "Bowl done"], ["ghost", "Ghost moved"], ["warn", "1 minute left"], ["last", "20 seconds left"], ["off", "Shut itself off"], ["full", "Charged"]];
