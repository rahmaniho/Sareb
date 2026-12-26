/* ============================================================
   آزمون قرارداد Service Worker
   هدف: جلوگیری از باگ «نسخهٔ قدیمی برای همیشه کش می‌شود»
   - VERSION در sw.js باید با version در package.json هم‌خوان باشد (با پیشوند chaw-v)
   - همهٔ SHELL_ASSETS باید روی دیسک موجود باشند (وگرنه نصب کش ناقص می‌شود)
   - کش runtime باید بر کش shell مقدم باشد (وگرنه آپدیت هرگز به کاربر نمی‌رسد)
   - ناوبری باید شبکه‌اول باشد و صفحهٔ آفلاین داشته باشد
   - صفحهٔ آموزش (docs/training.html) نباید در پیش‌کش باشد (حجم)
   ============================================================ */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

let pass = 0;
const fails = [];
const ok = (cond, msg) => { if (cond) { pass++; console.log(`✓ ${msg}`); } else fails.push(msg); };

const versionMatch = sw.match(/const VERSION = '([^']+)'/);
const version = versionMatch ? versionMatch[1] : null;
ok(!!version, 'نسخهٔ کش در sw.js تعریف شده است');
ok(version === `chaw-v${pkg.version}`, `نسخهٔ کش sw.js با package.json هم‌خوان است (${version} ↔ ${pkg.version})`);

// فهرست دارایی‌های پیش‌کش
const shellBlock = sw.match(/const SHELL_ASSETS = \[([\s\S]*?)\];/);
ok(!!shellBlock, 'فهرست SHELL_ASSETS در sw.js هست');
const assets = [...(shellBlock ? shellBlock[1] : '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
ok(assets.length >= 25, `پیش‌کش پوسته کامل است (${assets.length} فایل)`);

const missing = assets.filter((a) => {
  if (a === './') return !fs.existsSync(path.join(ROOT, 'index.html'));
  return !fs.existsSync(path.join(ROOT, a.replace(/^\.\//, '')));
});
ok(missing.length === 0, `همهٔ SHELL_ASSETS روی دیسک موجودند${missing.length ? ` (ناموجود: ${missing.join(', ')})` : ''}`);

// مسیرهای بحرانی رابط باید در پیش‌کش باشند
for (const critical of ['./js/app.js', './css/app.css', './index.html']) {
  ok(assets.includes(critical), `${critical} در پیش‌کش هست`);
}

// راهبرد دارایی‌ها: runtime قبل از shell
const assetFetch = sw.slice(sw.indexOf("const isAsset"));
ok(/runtime\.match\(req\)/.test(assetFetch), 'کش runtime در جست‌وجوی دارایی‌ها اول بررسی می‌شود');
ok(/\|\|\s*\(?await caches\.match\(req, \{ cacheName: SHELL_CACHE \}\)/.test(assetFetch), 'کش shell به‌عنوان پشتیبان دوم استفاده می‌شود');

// ناوبری: شبکه‌اول + آفلاین
ok(/req\.mode === 'navigate'/.test(sw), 'ناوبری صفحه به‌صورت جداگانه مدیریت می‌شود');
ok(/offline\.html/.test(sw), 'صفحهٔ آفلاین در راهبرد ناوبری وجود دارد');
ok(/skipWaiting/.test(sw) && /clients\.claim/.test(sw), 'فعال‌سازی نسخهٔ جدید بلافاصله انجام می‌شود');
ok(/keys\.filter\(\(k\) => !k\.startsWith\(VERSION\)\)/.test(sw), 'کش‌های نسخهٔ قدیمی هنگام فعال‌سازی پاک می‌شوند');

// صفحهٔ آموزش: نباید پیش‌کش شود (۶ مگابایت تصویر)
ok(!assets.some((a) => a.includes('training')), 'صفحهٔ آموزش در پیش‌کش نیست (حجم پوسته حفظ می‌شود)');

// صفحهٔ آموزش باید خودش در مخزن باشد و به تصاویر نسبی اشاره کند
const docPath = path.join(ROOT, 'docs/training.html');
ok(fs.existsSync(docPath), 'فایل docs/training.html موجود است');
if (fs.existsSync(docPath)) {
  const doc = fs.readFileSync(docPath, 'utf8');
  const imgs = [...doc.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]);
  const brokenImgs = imgs.filter((src) => !/^https?:/.test(src) && !fs.existsSync(path.join(ROOT, 'docs', src)));
  ok(imgs.length > 0 && brokenImgs.length === 0, `تصاویر آموزش سالم‌اند (${imgs.length} تصویر، ناموجود: ${brokenImgs.length})`);
  ok(!/https?:\/\/(?!localhost)/.test(doc.replace(/<a [^>]*>/g, '')), 'صفحهٔ آموزش هیچ منبع خارجی/CDN ندارد');
}

// لینک آموزش در برنامه وجود دارد
const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
ok(app.includes('docs/training.html'), 'لینک آموزش در پوستهٔ برنامه هست');
ok(/target="_blank"/.test(app) && /rel="noopener"/.test(app), 'لینک آموزش در تب جدید و ایمن باز می‌شود');

// به‌روزرسانی خودکار پس از فعال‌شدن نسخهٔ جدید
ok(/controllerchange/.test(app) && /hadController/.test(app), 'پس از به‌روزرسانی پوسته، صفحه یک بار تازه می‌شود');

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { fails.forEach((f) => console.log(`✗ ${f}`)); process.exit(1); }
