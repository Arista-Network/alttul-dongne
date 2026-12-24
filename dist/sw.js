/* 동네콕(구 공공모아) service worker — 앱 셸 오프라인 캐시 (dongnekok-v4-0).
   V4.0(15px 기본 글자) 셸 자산을 프리캐시한다.
   화면(navigation)은 네트워크 우선, 실패하면 캐시된 index.html.
   앱 셸(html·css·js·폰트·아이콘·로컬 Leaflet)은 캐시 우선 + 뒤에서 갱신.
   데이터(.json)와 하위 앱(goodprice·public-facilities·local-events)은 캐시하지 않고 네트워크로 바로 보낸다.
   4xx·5xx 오류 응답은 캐시에 넣지 않는다.
   https 배포에서만 등록된다(js/start.js 참고). */
const CACHE = "dongnekok-v4-0";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./v4.css",
  "./js/boot.js",
  "./js/util.js",
  "./js/store.js",
  "./js/data.js",
  "./js/ui.js",
  "./js/screens-core.js",
  "./js/screens-nearby.js",
  "./js/screens-content.js",
  "./js/app.js",
  "./js/start.js",
  "./vendor/leaflet/leaflet.js",
  "./vendor/leaflet/leaflet.css",
  "./fonts/Pretendard-Regular.woff2",
  "./fonts/Pretendard-Bold.woff2",
  "./goodprice/icon-192.png",
  "./goodprice/icon-512.png",
  "./goodprice/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          }
          return res;
        })
        .catch(() => caches.match("./index.html").then((hit) => hit || Response.error()))
    );
    return;
  }

  const scope = new URL(self.registration.scope);
  const url = new URL(req.url);
  if (url.origin !== scope.origin) return;
  if (!url.pathname.startsWith(scope.pathname)) return;
  const rel = "./" + url.pathname.slice(scope.pathname.length);
  if (!ASSETS.includes(rel) || rel === "./" || rel === "./index.html") return;

  event.respondWith(
    caches.match(rel).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(rel, copy));
          }
          return res;
        })
        .catch(() => hit || Response.error());
      return hit || network;
    })
  );
});
