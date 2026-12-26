/* Service Worker nhẹ cho PWA Lịch rảnh — ưu tiên dữ liệu luôn mới */
const CACHE_NAME = "lich-ranh-pwa-v28";

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./app.css?v=2",
  "./phase2.css",
  "./phase3.css?v=3",
  "./phase4.css",
  "./mascot3d.css?v=8",
  "./pwa.css?v=3",
  "./scrolly3d.css?v=11",
  "./vendor/gsap/gsap.min.js",
  "./vendor/gsap/ScrollTrigger.min.js",
  "./vendor/gsap/ScrollToPlugin.min.js",
  "./liquid-menu.css?v=6",
  "./liquid-menu.js?v=6",
  "./scrolly3d.bundle.js?v=18",
  "./push.js?v=3",
  "./mascot3d.js?v=6",
  "./gacha.js?v=2",
  "./members.js",
  "./calendar.js?v=7",
  "./gallery.js?v=9",
  "./book.js?v=9",
  "./dock.js",
  "./navigation.js?v=5",
  "./photo-title.js",
  "./click.mp3",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png",
  "./fonts/baloo-2-vietnamese-wght-normal.woff2",
  "./fonts/baloo-2-latin-wght-normal.woff2",
  "./fonts/be-vietnam-pro-vietnamese-400-normal.woff2",
  "./fonts/be-vietnam-pro-vietnamese-500-normal.woff2",
  "./fonts/be-vietnam-pro-vietnamese-600-normal.woff2",
  "./fonts/be-vietnam-pro-vietnamese-700-normal.woff2",
  "./fonts/be-vietnam-pro-latin-400-normal.woff2",
  "./fonts/be-vietnam-pro-latin-500-normal.woff2",
  "./fonts/be-vietnam-pro-latin-600-normal.woff2",
  "./fonts/be-vietnam-pro-latin-700-normal.woff2"
];

const IMMUTABLE_EXT_RE = /\.(woff2|woff|mp3|png|jpg|jpeg|webp|svg|ico)$/i;
const SHELL_CODE_EXT_RE = /\.(html|css|js|mjs|webmanifest)$/i;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        SHELL_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: "no-cache" })).catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("lich-ranh-pwa-") && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function putIfCacheable(request, response) {
  if (!response || !response.ok || response.type !== "basic") return response;
  const copy = response.clone();
  caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
  return response;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Không bao giờ cache API ngoài (Cloudflare KV, Google Drive bridge, ảnh Drive...)
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/api/") !== -1) return;

  // Điều hướng trang: ưu tiên mạng để nhận bản cập nhật mới từ GitHub Pages
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(new Request(req.url, { cache: "no-cache" }))
        .then((res) => putIfCacheable(req, res))
        .catch(() =>
          caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("./index.html"))
        )
    );
    return;
  }

  // Tài nguyên tĩnh (font, icon, âm thanh): cache-first cho tốc độ mở app mượt
  if (IMMUTABLE_EXT_RE.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => putIfCacheable(req, res));
      })
    );
    return;
  }

  // Mã nguồn HTML/CSS/JS/manifest: network-first có fallback cache khi offline
  if (SHELL_CODE_EXT_RE.test(url.pathname)) {
    event.respondWith(
      fetch(new Request(req.url, { cache: "no-cache" }))
        .then((res) => putIfCacheable(req, res))
        .catch(() => caches.match(req))
    );
  }
});

/* Nhận Web Push hằng tuần (tối Chủ nhật 20:00) */
self.addEventListener("push", (event) => {
  let data = {};
  if (event.data) {
    try { data = event.data.json(); } catch { data = { body: event.data.text() }; }
  }
  const title = data.title || "Điền lịch tuần sau thôi!";
  const options = {
    body: data.body || "Tối Chủ nhật rồi! Vào chọn ngày rảnh tuần tới để cả hội chốt kèo nha.",
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    tag: data.tag || "lich-ranh-weekly",
    renotify: true,
    silent: false,
    vibrate: [200, 100, 200, 100, 200],
    timestamp: Date.now(),
    data: { url: data.url || "./#lich-ranh" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "./#lich-ranh";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((winList) => {
      for (const client of winList) {
        if ("focus" in client) {
          client.focus();
          if (targetUrl.includes("#") && "navigate" in client) {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      return clients.openWindow(targetUrl);
    })
  );
});
