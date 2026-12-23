// ---- Talking to the Crafty ----
// The Crafty takes one operation at a time. Taps jump ahead of background reads, a read that's already waiting
// isn't queued twice, and nothing waits forever: a stuck operation times out and the next one runs.
const ERR = (name, message = "") => Object.assign(new Error(message), { name });
const withTimeout = (p, ms) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(ERR("TimeoutError", "the Crafty didn't answer")), ms);
  p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
});
const ops = []; let opBusy = false;
function gatt(fn, o = {}) {
  if (o.key) { const q = ops.find(x => x.key === o.key); if (q) return q.p; }
  const op = { fn, key: o.key || null, prio: !!o.prio, timeout: o.timeout || CFG.opTimeout };
  op.p = new Promise((res, rej) => { op.res = res; op.rej = rej; });
  if (op.prio) { const i = ops.findIndex(x => !x.prio); i < 0 ? ops.push(op) : ops.splice(i, 0, op); } else ops.push(op);
  pump();
  return op.p;
}
async function pump() {
  if (opBusy) return;
  const op = ops.shift(); if (!op) return;
  opBusy = true;
  try { op.res(await withTimeout(Promise.resolve().then(op.fn), op.timeout)); } catch (e) { op.rej(e); }
  opBusy = false; pump();
}
const flushOps = () => { for (const op of ops.splice(0)) op.rej(ERR("NetworkError", "the connection dropped")); };
const has = k => !!S.chars[k];
const rawRead = k => S.chars[k].readValue();
const rawWrite = (k, buf) => { const c = S.chars[k]; return (c.writeValueWithResponse || c.writeValue).call(c, buf); };
const read = k => has(k) ? gatt(() => rawRead(k), { key: "r:" + k }) : Promise.resolve(null);
const write = (k, buf) => has(k) ? gatt(() => rawWrite(k, buf), { prio: true }) : Promise.reject(new Error("your Crafty doesn't offer this over Bluetooth"));
// Read, change and write back one value as a single step, so nothing can slip in between.
const update = (k, change) => has(k) ? gatt(async () => { const v = u16(await rawRead(k)); const n = change(v); await rawWrite(k, enc16(n)); return n; }, { prio: true })
                                      : Promise.reject(new Error("your Crafty doesn't offer this over Bluetooth"));
