/* ============================================================
   CHAW COFFEE — ابزار سنجش واقعی مرورگر (اختیاری، خارج از npm test)
   مرورگر headless را بالا می‌آورد، داده نمونه می‌ریزد و اندازه‌گیری
   چیدمان انجام می‌دهد. این فایل بخشی از تست‌های همیشگی نیست چون
   به Chromium نیاز دارد؛ راهنمای نصب در tests/browser/README.md است.
   ============================================================ */

import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

export const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..', '..');
export const BASE = process.env.CHAW_BASE || 'http://127.0.0.1:8080/index.html';

/** دستگاه‌های هدف: ۳۲۰ تا ۱۹۲۰ */
export const DEVICES = [
  { name: 'mobile-320', w: 320, h: 568, mobile: true },
  { name: 'mobile-375', w: 375, h: 812, mobile: true },
  { name: 'mobile-393', w: 393, h: 852, mobile: true },
  { name: 'mobile-430', w: 430, h: 932, mobile: true },
  { name: 'tablet-768', w: 768, h: 1024, mobile: true },
  { name: 'laptop-1366', w: 1366, h: 768, mobile: false },
  { name: 'desktop-1440', w: 1440, h: 900, mobile: false },
  { name: 'wide-1920', w: 1920, h: 1080, mobile: false },
];

/** همهٔ مسیرهای برنامه */
export const ROUTES = [
  '#/dashboard', '#/sales', '#/sales/new', '#/sales/wholesale', '#/sales/retail', '#/sales/proformas',
  '#/sales/invoices', '#/sales/returns', '#/products', '#/products/new', '#/products/categories',
  '#/products/brands', '#/products/packaging', '#/products/pricing', '#/purchases', '#/purchases/new',
  '#/purchases/returns', '#/purchases/suppliers', '#/warehouse', '#/warehouse/moves', '#/warehouse/transfer',
  '#/warehouse/count', '#/warehouse/batches', '#/warehouse/alerts', '#/equipment', '#/equipment/parts',
  '#/equipment/warranties', '#/equipment/service', '#/customers', '#/customers/wholesale', '#/customers/retail',
  '#/customers/loyalty', '#/customers/ledger', '#/accounting', '#/accounting/cash', '#/accounting/banks',
  '#/accounting/receipt', '#/accounting/payment', '#/accounting/cheques', '#/accounting/expenses',
  '#/accounting/incomes', '#/accounting/journal', '#/accounting/ledger', '#/accounting/trial',
  '#/accounting/balance-sheet', '#/accounting/accounts', '#/reports', '#/reports/sales-daily',
  '#/reports/profit-loss', '#/reports/inventory', '#/reports/customer-performance', '#/reports/trial-balance',
  '#/settings', '#/settings/business', '#/settings/users', '#/settings/invoice', '#/settings/warehouse',
  '#/settings/accounting', '#/settings/theme', '#/settings/backup',
];

/** استخراج مینیمال tar (برای libهای بستهٔ @sparticuz/chromium) */
function untar(buffer, dest) {
  let offset = 0;
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512);
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '').trim();
    if (!name) break;
    const size = parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim() || '0', 8);
    const type = String.fromCharCode(header[156] || 48);
    const dataStart = offset + 512;
    const target = join(dest, name);
    if (type === '0' || type === '\0' || type === '') {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, buffer.subarray(dataStart, dataStart + size));
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
}

/** آماده‌سازی Chromium: از بستهٔ @sparticuz یا مسیر سیستمی */
async function resolveChromium() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    return { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH, args: [], env: process.env };
  }
  try {
    const mod = await import('@sparticuz/chromium');
    const chromium = mod.default || mod;
    const executablePath = await chromium.executablePath();
    const env = { ...process.env };
    // این بسته فایل‌های libnss/libnspr را در al2023.tar.br دارد؛ در سیستم‌های
    // Debian بدون nss باید همان‌ها در LD_LIBRARY_PATH قرار بگیرند.
    const libArchive = resolve(dirname(executablePath), '..', 'node_modules/@sparticuz/chromium/bin/al2023.tar.br');
    const candidates = [
      libArchive,
      resolve(ROOT, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br'),
    ];
    const found = candidates.find((p) => existsSync(p));
    if (found) {
      const dest = join(mkdtempSync(join(tmpdir(), 'chaw-libs-')), 'lib');
      untar(brotliDecompressSync(await (await import('node:fs/promises')).readFile(found)), dirname(dest));
      env.LD_LIBRARY_PATH = [join(dirname(dest), 'lib'), env.LD_LIBRARY_PATH].filter(Boolean).join(':');
    }
    return { executablePath, args: chromium.args || [], env };
  } catch {
    return null;
  }
}

/** راه‌اندازی مرورگر؛ در نبود وابستگی‌ها پیام روشن می‌دهد */
export async function launch() {
  let puppeteer;
  try {
    puppeteer = (await import('puppeteer-core')).default || (await import('puppeteer-core'));
  } catch {
    try {
      puppeteer = (await import('puppeteer')).default;
    } catch {
      throw new Error('puppeteer-core نصب نیست. راهنما: tests/browser/README.md');
    }
  }
  const chromium = await resolveChromium();
  if (!chromium) throw new Error('Chromium پیدا نشد. PUPPETEER_EXECUTABLE_PATH را تنظیم کنید یا @sparticuz/chromium را نصب کنید.');
  return puppeteer.launch({
    executablePath: chromium.executablePath,
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
    env: chromium.env,
    headless: true,
  });
}

/** داده نمونه + رندر دوبارهٔ مسیر جاری (idempotent: اگر داده نمونه هست، تکرار نمی‌کند) */
export async function seed(page) {
  await page.evaluate(async () => {
    const db = await import('/js/core/db.js');
    await db.loadAll();
    const settings = await import('/js/services/settings.js');
    await settings.ensureBaseData();
    const demo = await import('/js/services/demo.js');
    if (demo.demoStatus().hasDemo) return;
    await demo.seedDemoData();
  });
  await new Promise((r) => setTimeout(r, 900));
  await page.evaluate(async () => {
    const app = await import('/js/app.js');
    await app.renderRoute();
  });
  await new Promise((r) => setTimeout(r, 700));
}

export async function goto(page, hash) {
  await page.evaluate((h) => { window.location.hash = h; }, hash);
  await new Promise((r) => setTimeout(r, 320));
}

/** سنجش سرریز افقی، عناصر بیرون‌زده، هدف‌های لمسی و متن ریز */
export async function measure(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const vw = doc.clientWidth;
    const view = document.getElementById('view') || document.body;
    const offenders = [];
    const seen = new Set();
    const inScroller = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === 'auto' || ox === 'scroll') return true;
      }
      return false;
    };
    let scrollers = 0;
    for (const el of view.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (getComputedStyle(el).position === 'fixed') continue;
      if (r.right > vw + 1.5 || r.left < -1.5) {
        if (inScroller(el)) { scrollers += 1; continue; }
        const key = `${el.tagName}.${String(el.className).slice(0, 40)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        offenders.push({ tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 50), left: Math.round(r.left), right: Math.round(r.right) });
      }
    }
    const touch = [...view.querySelectorAll('button, a.btn, .icon-btn, select, .chip')]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 32; })
      .map((el) => ({ cls: String(el.className).slice(0, 40), h: Math.round(el.getBoundingClientRect().height) }));
    return {
      vw,
      overflow: Math.max(doc.scrollWidth, document.body.scrollWidth) - vw,
      offenders: offenders.slice(0, 6),
      tinyTargets: touch.length,
      tinySample: touch.slice(0, 3),
      scrollers,
    };
  });
}
