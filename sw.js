// Service worker: precarga todo y responde desde caché (cache-first). Sin red tras la primera visita.
const CACHE_VERSION = 'previsor-v5';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/styles.css',
  './js/config.js', './js/db.js', './js/calc.js', './js/barcode.js', './js/scan.js', './js/map.js', './js/qr.js', './js/sync.js', './js/app.js',
  './vendor/qrcode/qrcode.js', './vendor/zxing/zxing.min.js',
  './data/checklists.js', './data/guides.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-64.png',
];
// Lector de fechas (OCR, ~12 MB). Se precarga aparte: si falla, la app sigue instalándose.
const OCR_ASSETS = [
  './vendor/tesseract/tesseract.min.js', './vendor/tesseract/worker.min.js',
  './vendor/tesseract/tesseract-core-lstm.wasm.js', './vendor/tesseract/tesseract-core-simd-lstm.wasm.js',
  './vendor/tesseract/lang/eng.traineddata',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_VERSION).then(async (c) => {
    await c.addAll(ASSETS);
    await c.addAll(OCR_ASSETS).catch(() => {});
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok && new URL(e.request.url).origin === location.origin) {
        const copy = res.clone(); caches.open(CACHE_VERSION).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
