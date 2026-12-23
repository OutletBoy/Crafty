// ---- The app: install, no-internet use, updates ----
// On the website the page comes with three small companions: manifest.webmanifest (name and icons, which is what lets
// Chrome install it to the home screen), sw.js (keeps a copy of app.html on the phone so it opens with no internet)
// and the icons. A saved copy of this file opened on its own has none of them and simply works as a plain page.
// A newer version never swaps in by itself mid-session: the page says one is ready and you tap Update.
const APP = { prompt: null, installed: false, sw: "none", reg: null, update: null, reloading: false, checkedAt: 0 };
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
  sw.addEventListener("controllerchange", () => { if (APP.reloading) location.reload(); });
  let done;
  try { done = sw.register("sw.js"); } catch (e) { APP.sw = "failed"; return; }
  done.then(reg => {
    APP.reg = reg;
    // A new version that's downloaded and waiting. On a first visit nothing is in charge yet, so there's nothing to update.
    const waiting = w => { if (w && sw.controller && APP.update !== w) { APP.update = w; offerUpdate(); } };
    waiting(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing; if (!w) return;
      w.addEventListener("statechange", () => { if (w.state === "installed") waiting(w); });
    });
    return sw.ready;
  }).then(() => { APP.sw = "ready"; render(); }, () => { APP.sw = "failed"; render(); });
}
function offerUpdate() {
  if ($("toast").hidden) toast("A newer version is ready.", 12000, "", { label: "Update", run: applyUpdate }); // also under Settings > App
  render();
}
// Swaps the new version in and restarts the page. Bluetooth drops with the restart, so it's only ever done on a tap.
function applyUpdate() {
  if (!APP.update || APP.reloading) return;
  APP.reloading = true; render();
  try { APP.update.postMessage({ type: "skip-waiting" }); } catch (e) {}
  setTimeout(() => location.reload(), 4000); // if the swap never reports back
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
    line = inst ? `Installed as an app. ${off}` : can ? `Not installed yet. ${off}` : `To install: open Chrome's ⋮ menu and tap Add to Home screen. ${off}`;
  }
  put($("appLine"), "text", line);
  put($("updateBtn"), "hidden", !APP.update);
  put($("updateBtn"), "text", APP.reloading ? "Updating…" : "Update now");
  put($("updateBtn"), "disabled", APP.reloading);
}
