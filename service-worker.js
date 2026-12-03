const CACHE = 'management-shell-v113-material-menu-20261031-r2';
const ASSETS = ['./material-issue.js','./shipment-inspection-v1.js?v=2.3.1','./shipment-fifo-v2.js', './identification-labels-v1.js?v=2.3.1', './vendor/qrcode-generator-1.4.4.js', './print-layout-v2_3.js', './', './favicon-32.png', './apple-touch-icon.png', './icon-192.png', './icon-512.png', './icon-512-maskable.png', './og-image.png', './og-image-bp-one-v83.png', './manifest.json', './login-background-bluepine.png', './login-background-pinefrozen.png', './logo-bluepine.png', './logo-pinefrozen.png', './logistics-history-2026-hwain.json', './logistics-allocation-v187.js', './logistics-allocation-v187.css'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(()=>{}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

// Only cache same-origin app-shell requests. Never intercept calls to the
// Google Apps Script backend or downloadable installers. APK requests must
// always go directly to the network so a stale HTML/404 response cannot be
// cached under the installer URL.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (e.request.method !== 'GET') return;
  if (/\.(?:apk|exe|msix|zip)$/i.test(url.pathname)) return;

  const isPage = e.request.mode === 'navigate' || /(?:\/|index\.html)$/.test(url.pathname);
  if (isPage) {
    // 앱 본문은 최신 버전을 우선 확인합니다.
    e.respondWith(fetch(e.request).then((res) => {
      if(res && res.ok) caches.open(CACHE).then(c=>c.put(e.request,res.clone()));
      return res;
    }).catch(()=>caches.match(e.request)));
  } else {
    // 아이콘·배경 같은 고정 파일은 캐시에서 즉시 표시합니다.
    e.respondWith(caches.match(e.request).then(cached=>cached||fetch(e.request).then(res=>{
      if(res && res.ok) caches.open(CACHE).then(c=>c.put(e.request,res.clone()));
      return res;
    })));
  }
});
