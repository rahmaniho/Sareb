/* ============================================================
   آزمون دادهٔ نمونه در مرورگر واقعی (Chromium)
   هدف: مطمئن شویم «دادهٔ فرضی» واقعاً همهٔ بخش‌ها را پر می‌کند،
   اسناد حسابداری متوازن‌اند، موجودی منفی نداریم و حذف داده کامل است.

   اجرا:  npm run test:demo   (نیازمند سرور روی :8080 — همان npm start)
   ============================================================ */

import { launch, BASE } from './lib.mjs';

const results = [];
const check = (ok, msg, extra = '') => {
  results.push({ ok, msg });
  console.log(`${ok ? '✓' : '✗'} ${msg}${extra ? ` — ${extra}` : ''}`);
};
const fail = (msg) => check(false, msg);

const browser = await launch();
const page = await browser.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(`console: ${m.text().slice(0, 120)}`); });
await page.setViewport({ width: 1440, height: 900 });
await page.goto(`${BASE}#/dashboard`, { waitUntil: 'networkidle2' });
await new Promise((r) => setTimeout(r, 1600));

/* ---------- ۱) وضعیت خالی: دعوت به بارگذاری ---------- */
const empty = await page.evaluate(() => ({
  startCard: !!document.querySelector('.demo-start'),
  seedBtn: !!document.querySelector('[data-seed-demo]'),
  banner: !!document.querySelector('.demo-banner'),
}));
check(empty.startCard && empty.seedBtn, 'سامانهٔ خالی، کارت «شروع با داده نمونه» را نشان می‌دهد');
check(!empty.banner, 'در حالت خالی، نوار «داده نمونه فعال» وجود ندارد');

/* ---------- ۱ب) کارت داده نمونه در تنظیمات ---------- */
await page.evaluate(() => { location.hash = '#/settings/business'; });
await new Promise((r) => setTimeout(r, 900));
const settingsBox = await page.evaluate(() => ({
  seed: !!document.querySelector('[data-seed]'),
  seedDisabled: !!document.querySelector('[data-seed]')?.disabled,
  purgeDisabled: !!document.querySelector('[data-purge]')?.disabled,
}));
check(settingsBox.seed && !settingsBox.seedDisabled, 'دکمهٔ «بارگذاری نمونه» در تنظیمات روی سامانهٔ خالی فعال است');
check(settingsBox.purgeDisabled, 'دکمهٔ «حذف داده نمونه» تا پیش از بارگذاری غیرفعال است');
await page.evaluate(() => { location.hash = '#/dashboard'; });
await new Promise((r) => setTimeout(r, 600));

/* ---------- ۲) ساخت دادهٔ نمونه از مسیر واقعی سرویس ---------- */
const seed = await page.evaluate(async () => {
  const db = await import('/js/core/db.js');
  const settings = await import('/js/services/settings.js');
  const demo = await import('/js/services/demo.js');
  await db.loadAll();
  await settings.ensureBaseData();
  const t0 = performance.now();
  const steps = [];
  const res = await demo.seedDemoData({ onProgress: (m) => steps.push(m) });
  const ms = Math.round(performance.now() - t0);
  await db.loadAll();
  const { renderRoute } = await import('/js/app.js');
  renderRoute();
  return { res, ms, steps: steps.length };
});
check(!seed.res.error, 'دادهٔ نمونه بدون خطا ساخته شد', seed.res.error || `${seed.ms}ms`);
check(seed.ms < 25000, 'ساخت دادهٔ نمونه سریع است (<۲۵ ثانیه)', `${seed.ms}ms`);
check(seed.steps >= 8, 'پیشرفت ساخت داده در چند مرحله گزارش می‌شود', `${seed.steps} مرحله`);

/* ---------- ۳) پوشش همهٔ بخش‌ها ---------- */
const cov = await page.evaluate(async () => {
  const { repo } = await import('/js/core/db.js');
  const inv = await import('/js/services/inventory.js');
  const n = (s) => { try { return repo.all(s).length; } catch { return -1; } };
  const journal = repo.all('journal');
  const dr = journal.reduce((a, r) => a + (r.debit || 0), 0);
  const cr = journal.reduce((a, r) => a + (r.credit || 0), 0);
  const count = (rows, fn) => rows.reduce((a, r) => { const k = fn(r); a[k] = (a[k] || 0) + 1; return a; }, {});
  const sales = repo.all('sales');
  const coffee = repo.all('products').filter((p) => p.kind === 'coffee');
  return {
    products: n('products'), categories: n('categories'), brands: n('brands'),
    customers: n('customers'), suppliers: n('suppliers'),
    sales: sales.length, purchases: n('purchases'), transfers: n('transfers'), counts: n('counts'),
    tickets: n('serviceTickets'), incomes: n('incomes'), expenses: n('expenses'), cheques: n('cheques'),
    payments: n('payments'), equipment: n('equipmentUnits'), batches: n('batches'),
    salesReturns: n('salesReturns'), purchaseReturns: n('purchaseReturns'),
    proformaStatus: count(repo.all('proformas'), (p) => p.status),
    chequeStatus: count(repo.all('cheques'), (c) => c.status),
    ticketStatus: count(repo.all('serviceTickets'), (t) => t.status),
    journal: { entries: journal.length, balanced: Math.abs(dr - cr) < 1 },
    negatives: inv.negativeStockProducts().length,
    lowStock: inv.lowStockProducts().length,
    expiring: inv.expiringBatches(45).length,
    inventoryValue: inv.inventoryValue(),
    coffeeWithStock: coffee.filter((p) => p.stock > 1000).length,
    coffeeTotal: coffee.length,
    avgInvoice: Math.round(sales.reduce((a, s) => a + s.total, 0) / (sales.length || 1)),
    totalSales: sales.reduce((a, s) => a + s.total, 0),
    revenueByMonth: [...new Set(sales.map((s) => s.date.slice(0, 7)))].length,
  };
});

const thresholds = [
  ['products', 40, 'کالا'], ['categories', 15, 'دسته‌بندی'], ['brands', 8, 'برند'],
  ['customers', 25, 'مشتری'], ['suppliers', 8, 'تأمین‌کننده'],
  ['sales', 300, 'فاکتور فروش'], ['purchases', 20, 'فاکتور خرید'],
  ['transfers', 8, 'انتقال انبار'], ['counts', 1, 'انبارگردانی'],
  ['tickets', 5, 'سند خدمات'], ['incomes', 2, 'درآمد'], ['expenses', 20, 'هزینه'],
  ['cheques', 10, 'چک'], ['payments', 100, 'دریافت/پرداخت'], ['equipment', 1, 'دستگاه'],
  ['batches', 20, 'بچ'], ['salesReturns', 1, 'برگشت فروش'], ['purchaseReturns', 1, 'برگشت خرید'],
];
for (const [key, min, label] of thresholds) {
  check(cov[key] >= min, `${label}: ${cov[key]} (حداقل ${min})`, String(cov[key]));
}
check(Object.keys(cov.proformaStatus).length >= 2, 'پیش‌فاکتور در چند وضعیت', JSON.stringify(cov.proformaStatus));
check(Object.keys(cov.chequeStatus).length >= 3, 'چک در وضعیت‌های وصول/در جریان/برگشتی', JSON.stringify(cov.chequeStatus));
check((cov.ticketStatus.open || 0) >= 1 && (cov.ticketStatus.done || 0) >= 1, 'اسناد خدمات باز و بسته', JSON.stringify(cov.ticketStatus));

/* ---------- ۴) سلامت داده ---------- */
check(cov.journal.balanced, 'دفتر روزنامه متوازن است (بدهکار = بستانکار)', `${cov.journal.entries} سند`);
check(cov.negatives === 0, 'هیچ کالایی موجودی منفی ندارد', `${cov.negatives} قلم`);
check(cov.lowStock >= 1, 'هشدار کمبود موجودی داده دارد', `${cov.lowStock} قلم`);
check(cov.expiring >= 1, 'بچ نزدیک انقضا وجود دارد', `${cov.expiring} بچ`);
check(cov.inventoryValue > 0, 'ارزش انبار محاسبه شده است');
check(cov.coffeeWithStock === cov.coffeeTotal, 'همهٔ اقلام قهوه موجودی دارند', `${cov.coffeeWithStock}/${cov.coffeeTotal}`);
check(cov.avgInvoice > 2000000, 'میانگین مبلغ فاکتور واقع‌نماست', `${cov.avgInvoice} تومان`);
check(cov.revenueByMonth >= 3, 'داده در چند ماه توزیع شده است', `${cov.revenueByMonth} ماه`);
check(cov.sales > 0 && cov.totalSales > 0, 'جمع فروش غیرصفر است');

/* ---------- ۵) رابط کاربری با دادهٔ نمونه ---------- */
await new Promise((r) => setTimeout(r, 600));
const ui = await page.evaluate(() => ({
  banner: !!document.querySelector('.demo-banner'),
  startCard: !!document.querySelector('.demo-start'),
  kpiCount: document.querySelectorAll('.kpi').length,
  firstKpi: document.querySelector('.kpi')?.innerText.replace(/\n+/g, ' | '),
  charts: document.querySelectorAll('.chart svg, svg.chart').length,
}));
check(ui.banner && !ui.startCard, 'نوار «دادهٔ نمونه فعال» جای کارت شروع را گرفت');
check(ui.kpiCount >= 15, 'کارت‌های آماری داشبورد پر شده‌اند', `${ui.kpiCount} کارت`);
check(/[۱-۹]/.test(ui.firstKpi || ''), 'کارت «فروش امروز» عدد دارد', ui.firstKpi);

/* ---------- ۵ب) تنظیمات پس از بارگذاری ---------- */
await page.evaluate(() => { location.hash = '#/settings/business'; });
await new Promise((r) => setTimeout(r, 900));
const settingsAfter = await page.evaluate(() => ({
  seedDisabled: !!document.querySelector('[data-seed]')?.disabled,
  purgeDisabled: !!document.querySelector('[data-purge]')?.disabled,
}));
check(settingsAfter.seedDisabled && !settingsAfter.purgeDisabled, 'پس از بارگذاری: بارگذاری غیرفعال و حذف فعال می‌شود');

/* ---------- ۶) همهٔ مسیرها با داده پر، بدون خطا ---------- */
const routes = [
  '#/dashboard', '#/sales/invoices', '#/sales/new', '#/sales/returns', '#/sales/proformas',
  '#/products', '#/products/pricing', '#/purchases', '#/purchases/suppliers',
  '#/warehouse', '#/warehouse/moves', '#/warehouse/transfer', '#/warehouse/count', '#/warehouse/batches', '#/warehouse/alerts',
  '#/equipment', '#/equipment/warranties', '#/equipment/service', '#/customers', '#/customers/ledger',
  '#/accounting', '#/accounting/journal', '#/accounting/cheques', '#/accounting/expenses',
  '#/reports', '#/reports/profit-loss', '#/reports/sales-daily', '#/settings/business',
];
const errBefore = pageErrors.length;
const empties = [];
for (const r of routes) {
  await page.evaluate((h) => { location.hash = h; }, r);
  await new Promise((res) => setTimeout(res, 260));
  const info = await page.evaluate(() => {
    const view = document.querySelector('#view');
    return { text: (view?.innerText || '').trim().length, cards: view?.querySelectorAll('.card, .kpi, table').length || 0 };
  });
  if (info.text < 80 || info.cards === 0) empties.push(r);
}
check(empties.length === 0, `${routes.length} مسیر با داده نمونه پر و بی‌خطا رندر می‌شود`, empties.join(' '));
check(pageErrors.length === errBefore, 'هیچ خطای اجرایی در پیمایش صفحات نبود', pageErrors.slice(0, 2).join(' | '));

/* ---------- ۷) حذف کامل دادهٔ نمونه ---------- */
const purge = await page.evaluate(async () => {
  const demo = await import('/js/services/demo.js');
  const db = await import('/js/core/db.js');
  const res = await demo.purgeDemoData();
  await db.loadAll();
  const { repo } = await import('/js/core/db.js');
  const left = ['sales', 'purchases', 'journal', 'products', 'customers', 'suppliers', 'transfers', 'counts', 'serviceTickets', 'cheques']
    .reduce((a, s) => a + repo.all(s).filter((r) => r.isDemo).length, 0);
  const { renderRoute } = await import('/js/app.js');
  location.hash = '#/dashboard';
  renderRoute();
  return { removed: Object.values(res).reduce((a, b) => a + b, 0), left };
});
check(purge.left === 0, 'پس از حذف، هیچ سند نمونه‌ای باقی نمی‌ماند', `${purge.removed} سند حذف شد`);
await new Promise((r) => setTimeout(r, 800));
const after = await page.evaluate(() => ({
  banner: !!document.querySelector('.demo-banner'),
  startCard: !!document.querySelector('.demo-start'),
}));
check(!after.banner && after.startCard, 'داشبورد به حالت خالی و کارت شروع برگشت');

/* ---------- جمع‌بندی ---------- */
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} بررسی دادهٔ نمونه OK`);
if (failed.length) {
  failed.forEach((f) => console.log(`✗ ${f.msg}`));
  process.exit(1);
}
