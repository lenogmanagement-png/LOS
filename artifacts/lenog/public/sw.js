// Lenog Portal on the phone. Its only job is the "You are offline" page.
// It never stores portal pages, API answers, files or pictures, so no company data stays on the phone.
const CACHE = "lenog-offline-v1";
const OFFLINE_PAGE = "/offline.html";

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.add(new Request(OFFLINE_PAGE, { cache: "reload" })))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name !== CACHE).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const { request } = event;
  // Only opening a portal page is handled. Sign-in between systems (/api/oidc) and every data call go straight to the network.
  if (request.mode !== "navigate" || request.method !== "GET") return;
  if (new URL(request.url).pathname.startsWith("/api")) return;
  event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE_PAGE)) ?? Response.error()));
});
