// Together service worker: makes the home-screen app open instantly.
// - App files (hashed, never change) come from the cache.
// - The page itself is shown from the cache right away and refreshed in the background,
//   so a new version appears on the next open.
// - Google requests (sign-in, the Sheet) are never cached: household data stays in Google.
const CACHE = "together-v2";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add("/")).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  // Sign-in (/api/auth/...) must always reach the network: it sets the stay-signed-in cookie.
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match("/");
        const fresh = fetch(req).then((res) => { if (res.ok) cache.put("/", res.clone()); return res; });
        return cached ?? fresh;
      }),
    );
    return;
  }

  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
  }
});
