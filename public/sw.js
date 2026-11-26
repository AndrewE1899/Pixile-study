const version = "pixile-static-v1",
  assets = [
    "/",
    "/style.css",
    "/app.js",
    "/icons.js",
    "/model.js",
    "/icon.svg",
    "/manifest.webmanifest",
    "/art/study-landscape.png",
    "/art/focus-tomato.png",
  ];
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(assets))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("pixile-static-") && k !== version)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    u.origin !== location.origin ||
    !assets.includes(u.pathname) ||
    e.request.method !== "GET"
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) {
          let copy = r.clone();
          e.waitUntil(caches.open(version).then((c) => c.put(e.request, copy)));
        }
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
