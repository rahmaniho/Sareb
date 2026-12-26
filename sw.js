/* ============================================================
   CHAW COFFEE — Service Worker
   راهبرد: پیش‌کش پوسته برنامه، پاسخ آفلاین از کش، شبکه‌اول برای داده‌های پویا
   ============================================================ */

const VERSION = 'chaw-v1.3.1';
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;

const SHELL_ASSETS = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/core/utils.js',
  './js/core/jalaali.js',
  './js/core/db.js',
  './js/core/money.js',
  './js/core/accounts.js',
  './js/ui/components.js',
  './js/ui/theme.js',
  './js/ui/charts.js',
  './js/ui/excel.js',
  './js/pages/dashboard.js',
  './js/pages/sales.js',
  './js/pages/products.js',
  './js/pages/purchases.js',
  './js/pages/warehouse.js',
  './js/pages/equipment.js',
  './js/pages/customers.js',
  './js/pages/accounting.js',
  './js/pages/reports.js',
  './js/pages/settings.js',
  './vendor/exceljs.min.js',
  './assets/fonts/Vazirmatn[wght].woff2',
  './assets/fonts/Vazirmatn-Regular.woff2',
  './assets/fonts/Vazirmatn-Bold.woff2',
  './assets/img/hero-beans.jpg',
  './assets/img/cat-coffee.jpg',
  './assets/img/cat-equipment.jpg',
  './assets/img/cat-consumables.jpg',
  './assets/img/icons/logo.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(SHELL_ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => null)));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // ناوبری: شبکه اول، سپس کش، سپس صفحه آفلاین
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(RUNTIME_CACHE);
        cache.put(req, res.clone());
        return res;
      } catch {
        const cached = await caches.match(req);
        return cached || caches.match('./offline.html') || new Response('آفلاین', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
    })());
    return;
  }

  // دارایی‌های استاتیک: کش اول با به‌روزرسانی پس‌زمینه
  // مهم: کش «runtime» (که در هر درخواست با شبکه تازه می‌شود) بر کش «shell» مقدم است؛
  // وگرنه نسخهٔ قدیمی پوسته همیشه برنده می‌شود و برنامه هرگز به‌روز نمی‌شود.
  const isAsset = /\.(?:js|css|woff2?|png|jpe?g|svg|webmanifest)$/.test(url.pathname);
  if (isAsset) {
    event.respondWith((async () => {
      const runtime = await caches.open(RUNTIME_CACHE);
      const cached = (await runtime.match(req)) || (await caches.match(req, { cacheName: SHELL_CACHE }));
      if (cached) {
        fetch(req).then((res) => caches.open(RUNTIME_CACHE).then((c) => c.put(req, res))).catch(() => null);
        return cached;
      }
      try {
        const res = await fetch(req);
        const cache = await caches.open(RUNTIME_CACHE);
        cache.put(req, res.clone());
        return res;
      } catch {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    try {
      return await fetch(req);
    } catch {
      return (await caches.match(req)) || new Response('', { status: 504 });
    }
  })());
});
