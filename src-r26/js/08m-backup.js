// ---- Backup and restore ----
// Everything the app remembers lives in this one browser, so it's gone if Chrome's data is cleared or the phone is lost.
// A backup is one small file, made and read on this phone. A file is checked piece by piece with the same rules used
// when the app opens; nothing in it is trusted, and restoring can be undone.
const BACKUP_KEYS = Object.keys(KEY).filter(k => k !== "device"); // which Crafty Chrome knows only means something on this phone
const BACKUP_CHECK = { bowl: bowlParse, log: logParse, plans: planParse, jars: jarsParse, care: careParse, ghost: v => /^\d{12,14}$/.test(v), unit: v => v === "F" || v === "C", look: v => !!LOOKS[v], voice: v => !!VOICES[v], vol: v => v !== "" && isFinite(+v), batt: v => { try { return JSON.parse(v).v === 1; } catch (e) { return false; } } };
// A backup made before r26 knows nothing of these, so restoring one leaves what the phone has of them alone
const SINCE_26 = ["ask", "ghost", "care", "jars"];
let restoreData = null;
const snapshot = () => { const d = {}; for (const k of BACKUP_KEYS) { const v = store.get(KEY[k]); if (v != null) d[k] = v; } return d; };
function backupSave() {
  if (S.demo) { toast("Leave the demo first, so the backup holds your own sessions.", 4000); return; }
  bowlSave(true); logSave(true);
  saveFile(new Blob([JSON.stringify({ app: "crafty-remote", v: 1, build: BUILD, at: now(), data: snapshot() })], { type: "application/json" }), `crafty-backup-${dayKey(now())}.json`);
  toast("Backup saved to your downloads.", 3500);
}
function backupParse(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return null; }
  if (!o || o.app !== "crafty-remote" || !o.data || typeof o.data !== "object") return null;
  const data = {};
  for (const k of BACKUP_KEYS) { const v = o.data[k]; if (typeof v !== "string" || v.length > 3e6) continue; const ok = BACKUP_CHECK[k] || (x => x === "0" || x === "1"); let good = false; try { good = !!ok(v); } catch (e) {} if (good) data[k] = v; }
  return Object.keys(data).length ? { at: isNum(o.at, 1e11, 1e14) ? o.at : null, data, keep: SINCE_26.filter(k => +String(o.build).replace(/^r/, "") < 26 && data[k] == null) } : null;
}
async function backupPick(file) {
  if (!file) return;
  let r = null; try { if (file.size < 1e7) r = backupParse(await file.text()); } catch (e) {}
  if (!r) { fail("That file isn't a Crafty Remote backup."); return; }
  restoreData = r;
  const log = r.data.log ? logParse(r.data.log) : null, bowl = r.data.bowl ? bowlParse(r.data.bowl) : null, n = log ? log.list.length : 0, m = bowl ? bowl.taps.filter(t => t.k === "done").length : 0;
  put($("restoreText"), "text", `This backup${r.at ? " from " + dayName(r.at) : ""} holds ${n} session${n === 1 ? "" : "s"} and ${m} learned bowl${m === 1 ? "" : "s"}. Restoring replaces what's in the app now.`);
  put($("restoreAsk"), "hidden", false);
}
function restoreEnd() { restoreData = null; put($("restoreAsk"), "hidden", true); $("restoreFile").value = ""; }
function writeAll(data, keep = []) { let ok = true; for (const k of BACKUP_KEYS) { if (keep.includes(k)) continue; if (data[k] != null) ok = store.set(KEY[k], data[k]) && ok; else store.del(KEY[k]); } loadChoices(); planLoad(); reloadLearned(); applyLook(); return ok; }
function restoreGo() {
  if (!restoreData) return;
  if (liveNow() && heaterOn()) { toast("Stop heating first, so the session in progress isn't lost.", 4000); return; }
  if (bowlDirty) bowlSave(true); logSave(true);
  const was = snapshot(), ok = writeAll(restoreData.data, restoreData.keep); restoreEnd(); render();
  if (!ok) { writeAll(was); render(); fail("There wasn't room to restore it, so nothing was changed."); return; }
  toast("Restored.", 10000, "", { label: "Undo", run: () => { writeAll(was); render(); } });
}
