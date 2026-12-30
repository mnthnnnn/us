/* eslint-disable no-restricted-globals */
const CACHE_NAME = "us-app-shell-v3";
const APP_SHELL_URLS = [
  "/",
  "/for-saee.html",
  "/download.html",
  "/manifest.webmanifest",
  "/offline.html",
  "/icons/icon-192.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_URLS)).catch(() => {}),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function isPrivateOrDynamicRequest(url) {
  if (url.hostname.endsWith(".convex.cloud") || url.hostname.endsWith(".convex.site")) {
    return true;
  }
  if (url.hostname.includes("r2.cloudflarestorage.com")) {
    return true;
  }
  if (url.search.includes("X-Amz-Signature")) {
    return true;
  }
  if (url.origin !== self.location.origin) {
    return true;
  }
  return false;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never cache private API calls, Convex responses, or signed R2 URLs.
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
    return;
  }
  if (isPrivateOrDynamicRequest(url)) {
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => {
        const cached = await caches.match("/");
        return cached || (await caches.match("/offline.html"));
      }),
    );
    return;
  }

  // Stale-while-revalidate ONLY for same-origin static UI assets
  if (
    url.pathname.startsWith("/_expo/") ||
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/splash/") ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      }),
    );
  }
});

// Web Push: every push MUST display a user-visible notification (iOS Safari requirement).
self.addEventListener("push", (event) => {
  let payload = {
    title: "Us",
    body: "Something new in Us.",
    route: "/",
    badgeCount: 0,
    isCall: false,
    tag: undefined,
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text() || payload.body;
    }
  }

  const updateBadge = async () => {
    if (!self.navigator) return;
    if (typeof payload.badgeCount === "number" && payload.badgeCount > 0 && typeof self.navigator.setAppBadge === "function") {
      await self.navigator.setAppBadge(payload.badgeCount).catch(() => {});
    } else if (payload.badgeCount === 0 && typeof self.navigator.clearAppBadge === "function") {
      await self.navigator.clearAppBadge().catch(() => {});
    }
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title || "Us", {
        body: payload.body || "Something new in Us.",
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        tag: payload.isCall ? "us-incoming-call" : payload.tag,
        vibrate:
          payload.tag === "us-heartbeat"
            ? [42, 125, 32, 220, 42, 125, 32]
            : undefined,
        requireInteraction: Boolean(payload.isCall),
        data: { route: payload.route || "/" },
      }),
      updateBadge(),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetRoute = (event.notification.data && event.notification.data.route) || "/";
  const targetUrl = new URL(targetRoute, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          await client.focus();
          client.postMessage({ type: "US_NAVIGATE", route: targetRoute });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        client.postMessage({ type: "US_PUSH_ROTATION_NEEDED" });
      }
    }),
  );
});
