const CACHE_NAME = "sebis-sight-reader-v3";
const BASE_URL = new URL("./", self.registration.scope).pathname;
const OFFLINE_URLS = [`${BASE_URL}`, `${BASE_URL}index.html`, `${BASE_URL}manifest.webmanifest`];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(OFFLINE_URLS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

const putInCache = (request, response) => {
  if (!response || response.status !== 200 || response.type !== "basic") return;
  const responseClone = response.clone();
  caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
};

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  // The app's update check: always ask the network, never cache.
  if (url.searchParams.has("update-check")) return;
  // Pages: network first so new deploys (new hashed asset URLs) are picked up; cache when offline.
  const isPage =
    event.request.mode === "navigate" || url.pathname === BASE_URL || url.pathname === `${BASE_URL}index.html`;
  if (isPage) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          putInCache(event.request, response);
          return response;
        })
        .catch(() => caches.match(event.request).then((cached) => cached || caches.match(`${BASE_URL}index.html`))),
    );
    return;
  }
  // Everything else (hashed assets, fonts, images): cache first.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        putInCache(event.request, response);
        return response;
      });
    }),
  );
});
