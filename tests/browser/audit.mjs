/* ============================================================
   CHAW COFFEE — بازرسی واقعی چیدمان در مرورگر
   همهٔ مسیرها × ۸ اندازهٔ دستگاه (۳۲۰×۵۶۸ … ۱۹۲۰×۱۰۸۰) را
   در Chromium هدلس می‌پیماید و می‌سنجد:
   سرریز افقی، عناصر بیرون از ویوپورت، هدف‌های لمسی کوچک،
   خطاهای کنسول و اسکرین‌شات اختیاری هر دستگاه.
   اجرا: npm run audit:responsive   (نیازمند Chromium — tests/browser/README.md)
   ============================================================ */

import { launch, seed, goto, measure, BASE, DEVICES, ROUTES } from './lib.mjs';
import { mkdirSync } from 'node:fs';

const onlyDevice = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : null;
const withShots = process.argv.includes('--shots');
const shotDir = process.env.CHAW_SHOTS || 'tests/browser/shots';

const browser = await launch();
const report = [];
let failures = 0;

for (const device of DEVICES) {
  if (onlyDevice && !device.name.includes(onlyDevice)) continue;
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.setViewport({ width: device.w, height: device.h, deviceScaleFactor: 1, isMobile: device.mobile, hasTouch: device.mobile });
  await page.goto(`${BASE}#/dashboard`, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 1400));
  await seed(page);
  errors.length = 0; // خطاهای خالی‌بودن اولیه پیش از داده نمونه مهم نیستند

  const rows = [];
  for (const route of ROUTES) {
    await goto(page, route);
    const m = await measure(page);
    rows.push({ route, ...m });
    if (withShots) {
      mkdirSync(`${shotDir}/${device.name}`, { recursive: true });
      await page.screenshot({ path: `${shotDir}/${device.name}/${route.replace(/[#/]/g, '_') || 'root'}.png` });
    }
  }
  const bad = rows.filter((r) => r.overflow > 1 || r.offenders.length);
  // هدف لمسی فقط در دستگاه‌های لمسی معنا دارد
  const tiny = device.mobile ? rows.filter((r) => r.tinyTargets > 0) : [];
  failures += bad.length + errors.length;
  report.push({ device: device.name, size: `${device.w}×${device.h}`, bad, tiny, errors: [...new Set(errors)] });
  await page.close();
}
await browser.close();

for (const d of report) {
  const ok = !d.bad.length && !d.errors.length;
  console.log(`\n${ok ? '✓' : '✗'} ${d.device} (${d.size}) — صفحات مشکل‌دار: ${d.bad.length}/${ROUTES.length}`);
  for (const b of d.bad) {
    console.log(`   · ${b.route} overflow=${b.overflow}px offenders=${b.offenders.length}`);
    for (const o of b.offenders.slice(0, 2)) console.log(`      ${o.tag}.${o.cls} [${o.left}..${o.right}]`);
  }
  for (const e of d.errors.slice(0, 4)) console.log(`   ! ${e}`);
  const tinyTotal = d.tiny.reduce((a, r) => a + r.tinyTargets, 0);
  if (tinyTotal) console.log(`   · هدف لمسی <32px: ${tinyTotal} مورد در ${d.tiny.length} صفحه`);
}
console.log(`\nخلاصه: ${report.length} اندازه × ${ROUTES.length} مسیر — ${failures ? `${failures} مشکل` : 'بدون مشکل'}\n`);
process.exit(failures ? 1 : 0);
