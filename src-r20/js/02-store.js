// ---- Saved choices ----
// Only the °F/°C choice is saved, on this phone. The key is the same one older builds used, so the choice carries over.
// Blocked or full storage never stops the page: it just doesn't remember.
const KEY = { unit: "crafty-unit" };
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
};
