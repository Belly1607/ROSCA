
const CACHE_NAME = "ubc-rosca-static-v1";

const STATIC_FILES = [
  "/",
  "/manifest.webmanifest"
];

// Install service worker
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_FILES);
    })
  );

  self.skipWaiting();
});

// Activate service worker
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );

  self.clients.claim();
});

// Handle requests
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Only handle requests from this application
  if (url.origin !== self.location.origin) return;

  // Never cache API requests or sensitive application data
  if (
    url.pathname.startsWith("/api") ||
    url.pathname.includes("/login") ||
    url.pathname.includes("/logout")
  ) {
    return;
  }

  // Network-first navigation
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("/"))
    );
  }
});
