// ---- The app: install, no-internet use, updates ----
// On the website the page comes with three small companions: manifest.webmanifest (name and icons, which is what lets
// Chrome install it to the home screen), sw.js (keeps a copy of app.html on the phone so it opens with no internet)
// and the icons. A saved copy of this file opened on its own has none of them and simply works as a plain page.
// Newer versions come by themselves. sw.js downloads one in the background, checks it and puts it in place, so the next
// time the app opens, or on any refresh, it's the new one. The page that's open keeps running as it was. If nothing is
// going on (see free()) it restarts itself on the spot; otherwise it says a newer one is ready and never presses on.
const APP = { prompt: null, installed: false, sw: "none", reg: null, update: false, reloading: false, checkedAt: 0, touchedAt: 0, offerT: null };
const hosted = () => location.protocol === "https:" && !!navigator.serviceWorker;
const appPage = () => /\/app\.html$/.test(location.pathname || ""); // the address the installed app opens
const standalone = () => { try { return typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches; } catch (e) { return false; } };

function startApp() {
  // Chrome offers this once the page can be installed; holding on to it lets our own Install button show the prompt
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); APP.prompt = e; render(); });
  window.addEventListener("appinstalled", () => { APP.prompt = null; APP.installed = true; toast("Installed. Crafty Remote is on your home screen.", 5000); render(); });
  if (!hosted()) return;
  const sw = navigator.serviceWorker;
  APP.sw = "starting"; APP.checkedAt = now();
  // Another helper took charge of this page: a newer version is in place. On a first visit there was none before, and
  // it's only the first one starting work. A build opened under its own number (crafty-rN.html) always stays that build.
  let had = !!sw.controller;
  sw.addEventListener("controllerchange", () => { if (had && appPage()) newerInPlace(); had = true; });
  let done;
  try { done = sw.register("sw.js"); } catch (e) { APP.sw = "failed"; return; }
  done.then(reg => {
    APP.reg = reg;
    return sw.ready;
  }).then(() => { APP.sw = "ready"; render(); }, () => { APP.sw = "failed"; render(); });
}
function newerInPlace() { APP.update = true; if (!restartIfFree()) offerUpdate(); render(); }
// Nothing a restart would cost: no Crafty connected, being connected or waited for, no demo, no page open, no message
// that has to be read, and no finger on the screen in the last few seconds.
function free(justNow) {
  if (S.connected || S.connecting || S.reconnecting || S.seeking || S.demo || openSheets.length) return false;
  if (S.device && !S.userDisc && !S.remembered) return false; // it dropped out: this page can get it back without the list, a fresh one can't
  if (!$("toast").hidden && / err/.test($("toast").className)) return false;
  return justNow || now() - APP.touchedAt > 4000;
}
// At most one restart by itself every five minutes, so a site that is halfway through changing can't make the page
// blink over and over.
function restartIfFree(justNow) {
  if (!APP.update || APP.reloading || !free(justNow)) return false;
  try { if (now() - (+sessionStorage.getItem("crafty-restarted") || 0) < 300000) return false; sessionStorage.setItem("crafty-restarted", String(now())); } catch (e) { return false; }
  restart(); return true;
}
function restart() { if (APP.reloading) return; APP.reloading = true; render(); location.reload(); }
// Says so once, as soon as no other message is up. Not while a Crafty is connected: a restart would drop it, and the new
// version is there the next time anyway.
function offerUpdate() {
  clearTimeout(APP.offerT);
  if (!APP.update || APP.reloading) return;
  if (!$("toast").hidden || (S.connected && !S.demo) || S.connecting) { APP.offerT = setTimeout(offerUpdate, 3000); return; }
  toast("A newer version is ready.", 12000, "", { label: "Update", run: restart }); // also under Settings > App
}
// The browser looks for a new version each time the app opens. An app left open for days asks again when you return.
function checkForUpdate() {
  if (!APP.reg || now() - APP.checkedAt < CFG.updateEvery) return;
  APP.checkedAt = now();
  try { Promise.resolve(APP.reg.update()).catch(() => {}); } catch (e) {}
}
async function installApp() {
  const p = APP.prompt; if (!p) return;
  APP.prompt = null; render(); // Chrome lets each offer be shown once
  try { await p.prompt(); } catch (e) {}
}

function drawApp() {
  const inst = standalone() || APP.installed, can = !!APP.prompt && !inst;
  put($("installBtn"), "hidden", !can);
  put($("installBtn2"), "hidden", !can);
  let line;
  if (!hosted()) line = "To install this as an app and use it with no internet, open it from your site in Chrome.";
  else if (!appPage() && !inst) line = "This is one saved build. The app that installs and works with no internet is the top link on the build list.";
  else {
    const off = APP.sw === "ready" ? "It opens with no internet." : APP.sw === "failed" ? "No-internet use couldn't be set up; it works online." : "Setting up no-internet use…";
    line = APP.update ? "A newer version is ready. You'll have it the next time you open the app, or now if you tap Update now. That restarts the app and lets go of a connected Crafty." : inst ? `Installed as an app. ${off}` : can ? `Not installed yet. ${off}` : `To install: open Chrome's ⋮ menu and tap Add to Home screen. ${off}`;
  }
  put($("appLine"), "text", line);
  put($("updateBtn"), "hidden", !APP.update);
}
