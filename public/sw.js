const CACHE_NAME = "sproutine-shell-v1";
const APP_SHELL_URLS = [
  "/",
  "/habits",
  "/collection",
  "/stats",
  "/settings",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon.svg",
];

const STATIC_DESTINATIONS = new Set(["script", "style", "font", "image"]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(APP_SHELL_URLS.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function shouldBypassCache(url) {
  if (url.origin !== self.location.origin) return true;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return true;
  if (url.pathname === "/g" || url.pathname.startsWith("/g/")) return true;
  if (url.pathname === "/share" || url.pathname.startsWith("/share/")) return true;
  if (url.pathname.startsWith("/_next/webpack-hmr")) return true;
  return false;
}

async function safeCachePut(cache, key, response) {
  if (response.status !== 200) return;
  try {
    await cache.put(key, response.clone());
  } catch {
    // Ignore quota or unsupported response caching failures; never drop live network responses.
  }
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_ASSETS" || !Array.isArray(data.urls)) return;

  const sameOriginStaticUrls = data.urls.filter((raw) => {
    if (typeof raw !== "string") return false;
    try {
      const parsed = new URL(raw, self.location.origin);
      return (
        parsed.origin === self.location.origin &&
        (parsed.pathname.startsWith("/_next/static/") ||
          parsed.pathname.startsWith("/icons/"))
      );
    } catch {
      return false;
    }
  });

  if (sameOriginStaticUrls.length === 0) return;
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(sameOriginStaticUrls.map((assetUrl) => cache.add(assetUrl))),
      ),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (shouldBypassCache(url)) return;

  // Network-first for page navigations, falling back to cached shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          const cache = await caches.open(CACHE_NAME);
          await safeCachePut(cache, url.pathname, response);
          return response;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match(url.pathname)) ||
            (await cache.match("/")) ||
            Response.error()
          );
        }
      })(),
    );
    return;
  }

  // Network-first for Next.js App Router RSC payloads so client navigation works offline.
  if (request.headers.get("RSC") === "1") {
    const rscCacheKey = `${url.pathname}::__rsc`;
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          const cache = await caches.open(CACHE_NAME);
          await safeCachePut(cache, rscCacheKey, response);
          return response;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match(rscCacheKey, { ignoreVary: true })) || Response.error()
          );
        }
      })(),
    );
    return;
  }

  // Stale-while-revalidate for static assets, scripts, styles, fonts, and icons.
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest" ||
    STATIC_DESTINATIONS.has(request.destination)
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) {
          fetch(request)
            .then((response) => safeCachePut(cache, request, response))
            .catch(() => {});
          return cached;
        }

        try {
          const response = await fetch(request);
          await safeCachePut(cache, request, response);
          return response;
        } catch {
          return Response.error();
        }
      })(),
    );
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            return client.focus();
          }
        }
        return self.clients.openWindow("/");
      }),
  );
});
