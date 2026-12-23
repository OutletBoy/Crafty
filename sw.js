// Crafty Remote: the small helper ("service worker") that lets the app open with no internet.
// The build fills in BUILD and HASH from the app page this file ships with. Don't edit the copy on the site by hand;
// edit src-r25/web/sw.js and rebuild.
//
// What it does:
//   - When it's installed it saves app.html, the app's name card and its icons on the phone.
//   - After that it answers for those files from the phone, so the app opens instantly and with no internet.
//   - It answers for nothing else. The older builds and the build list go to the network as if this file didn't exist.
//   - A tap on one of the app's pop-up alerts brings the app back to the front.
//   - A newer version is downloaded in the background, checked, and then takes over by itself. Pages that are open don't
//     notice: the app is one file, so they keep running as they were, a connected Crafty included. The next time the
//     app opens, or on a refresh, it is the new version. (Up to r24 it waited for a tap on Update, and a refresh alone
//     kept showing the old version. This also gets phones that are still on those.)
//   - An older version never replaces a newer one, in case the website hands out an old copy for a while. To go back
//     to an older page, give it a new, higher build number.
// It saves app.html only if it is byte for byte the page this file was built with (HASH is that page's SHA-256). The
// website can hand out a new sw.js a few minutes before the new app.html; without the check, the old page would be
// saved under the new name and stick. With it, the install is simply tried again the next time the app opens.
"use strict";
const BUILD = "r25", HASH = "b492dc10f62022bcb051bbac9dd4105df76a336344a9a158842cf98a91954193";
const CACHE = "crafty-" + BUILD + "-" + HASH.slice(0, 12);
const PAGE = "app.html";
const SHELL = [PAGE, "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png"];
const BASE = new URL("./", self.location.href);
const fresh = name => new Request(new URL(name, BASE).href, { cache: "reload" }); // straight from the site, not the browser's own copy

const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
const number = s => +(/^(?:crafty-)?r(\d+)/.exec(s) || [])[1] || 0;
async function save() {
  for (const k of await caches.keys()) if (k.startsWith("crafty-r") && number(k) > number(BUILD)) throw new Error("a newer version is already here");
  const cache = await caches.open(CACHE);
  try {
    for (const name of SHELL) {
      const res = await fetch(fresh(name));
      if (!res.ok) throw new Error(name + " answered " + res.status);
      if (name === PAGE) {
        const sum = hex(await crypto.subtle.digest("SHA-256", await res.clone().arrayBuffer()));
        if (sum !== HASH) throw new Error(PAGE + " isn't the page this helper was built with yet");
      }
      await cache.put(new URL(name, BASE).href, res);
    }
  } catch (e) {
    await caches.delete(CACHE); // never leave half a copy behind
    throw e;
  }
}
self.addEventListener("install", e => e.waitUntil(save().then(() => self.skipWaiting()))); // only after everything is saved and checked

self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("crafty-") && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== BASE.origin || !url.pathname.startsWith(BASE.pathname)) return;
  const name = url.pathname.slice(BASE.pathname.length);
  if (!SHELL.includes(name)) return;
  // The saved copy first (anything after a ? in the address is ignored); the network only if the copy is gone
  e.respondWith(caches.open(CACHE).then(c => c.match(new URL(name, BASE).href)).then(hit => hit || fetch(req)));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const page = list.find(c => c.url.startsWith(BASE.href) && "focus" in c);
    return page ? page.focus() : self.clients.openWindow(new URL(PAGE, BASE).href);
  }));
});
