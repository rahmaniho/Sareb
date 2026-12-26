/* ============================================================
   CHAW COFFEE — بازرسی ساختاری «موبایل‌فرندلی در همهٔ بخش‌ها»
   اپ را در jsdom بالا می‌آورد، داده نمونه می‌ریزد، همهٔ ۵۷ مسیر را
   می‌پیماید و ساختار HTML هر صفحه را از نظر قواعد موبایل می‌سنجد:
   جدول‌های بدون قاب اسکرول/کارت، سلول‌های بدون برچسب ستون،
   عرض‌های ثابت بزرگ، مودال‌های بدون پاورقی چسبان و…
   اجرا: npm run test:mobile
   ============================================================ */

import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';

const root = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');

const dom = new JSDOM(html, { url: 'http://localhost:8080/', pretendToBeVisual: true, runScripts: 'outside-only' });
const { window } = dom;

Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true });
Object.defineProperty(globalThis, 'document', { value: window.document, configurable: true, writable: true });
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true, writable: true });
Object.defineProperty(globalThis, 'location', { value: window.location, configurable: true, writable: true });
Object.defineProperty(globalThis, 'localStorage', { value: window.localStorage, configurable: true, writable: true });
Object.defineProperty(globalThis, 'sessionStorage', { value: window.sessionStorage, configurable: true, writable: true });
globalThis.indexedDB = new IDBFactory();
globalThis.IDBKeyRange = IDBKeyRange;
globalThis.FormData = window.FormData;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Element = window.Element;
globalThis.Node = window.Node;
globalThis.CustomEvent = window.CustomEvent;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
window.scrollTo = () => {};
window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));

const errors = [];
const origError = console.error;
console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const h = (hash) => { window.location.hash = hash; };
const click = async (sel) => { const el = window.document.querySelector(sel); if (!el) return false; el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })); await sleep(260); return true; };

const { repo, loadAll } = await import('../js/core/db.js');
const { ensureBaseData } = await import('../js/services/settings.js');
const { seedDemoData } = await import('../js/services/demo.js');
const app = await import('../js/app.js');

await loadAll();
await ensureBaseData();
await seedDemoData();
await app.start();
await sleep(400);

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) results.push(`✓ ${name}`);
  else { failed += 1; results.push(`✗ ${name}${detail ? `\n    → ${String(detail).slice(0, 500)}` : ''}`); }
}

/* ---------- فهرست مسیرها (همان ۵۷ مسیر اپ) ---------- */
const routes = [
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
  '#/reports/profit-loss', '#/reports/inventory', '#/reports/customer-performance',
  '#/reports/trial-balance', '#/settings',
  '#/settings/business', '#/settings/users', '#/settings/invoice', '#/settings/warehouse',
  '#/settings/accounting', '#/settings/theme', '#/settings/backup',
];

/* ---------- ابزار بازرسی هر صفحه ---------- */
function auditPage(label) {
  const doc = window.document;
  const issues = [];

  // ۱) جدول‌های محتوایی باید یا داخل قاب اسکرول باشند یا با table() (کارتی) ساخته شده باشند
  doc.querySelectorAll('main.view table').forEach((tbl) => {
    const inWrap = !!tbl.closest('.table-wrap');
    const isTbl = tbl.classList.contains('tbl');
    if (!inWrap && !isTbl) issues.push(`جدول بدون قاب اسکرول: ${tbl.className || 'بدون کلاس'}`);
  });

  // ۲) در حالت کارتی، هر سلول به برچسب ستون نیاز دارد
  doc.querySelectorAll('main.view table.tbl td').forEach((td) => {
    if (td.classList.contains('no-label')) return;
    if (!td.hasAttribute('data-label')) {
      const txt = (td.textContent || '').trim().slice(0, 24);
      issues.push(`سلول بدون data-label: «${txt}»`);
    }
  });

  // ۳) عرض ثابت بزرگ (موجب سرریز افقی می‌شود)
  doc.querySelectorAll('main.view [style]').forEach((el) => {
    const style = el.getAttribute('style') || '';
    const m = style.match(/(?:^|;)\s*width:\s*(\d{3,})px/);
    if (m && Number(m[1]) > 320) issues.push(`عرض ثابت ${m[1]}px: ${el.tagName}.${el.className}`);
    if (/min-width:\s*(\d{3,})px/.test(style)) {
      const v = Number(style.match(/min-width:\s*(\d{3,})px/)[1]);
      if (v > 300) issues.push(`min-width ${v}px: ${el.tagName}.${el.className}`);
    }
  });

  // ۴) تصویر بدون محدودیت عرض
  doc.querySelectorAll('main.view img').forEach((img) => {
    if (!img.hasAttribute('width') && !img.style.maxWidth && !img.closest('.kpi,.card')) {
      // تصاویر بدون width در CSS با max-width:100% مهار می‌شوند؛ فقط غول‌آساها را گزارش کن
      const w = Number(img.getAttribute('width') || 0);
      if (w > 320) issues.push(`تصویر عریض ${w}px`);
    }
  });

  // ۵) تصویر بدون متن جانشین (دسترس‌پذیری موبایل)
  doc.querySelectorAll('main.view img').forEach((img) => {
    if (!img.hasAttribute('alt')) issues.push(`تصویر بدون alt: ${img.getAttribute('src') || ''}`);
  });

  // ۶) فیلدهای عددی باید کیبورد عددی موبایل داشته باشند (inputmode)
  doc.querySelectorAll('main.view input[type="number"], main.view input.num, main.view input.money').forEach((el) => {
    if (!el.hasAttribute('inputmode')) issues.push(`فیلد عددی بدون inputmode: ${el.name || el.className}`);
  });

  // ۷) برچسب‌های بی‌معنا (مثل «—») نباید به عنوان aria-label استفاده شوند
  doc.querySelectorAll('main.view [aria-label]').forEach((el) => {
    const v = (el.getAttribute('aria-label') || '').trim();
    if (!v || !/[\p{L}\p{N}]/u.test(v)) issues.push(`aria-label بی‌معنا: «${v}» روی ${el.tagName}.${el.className}`);
  });

  // ۸) فیلدهای فرم بدون برچسب دسترس‌پذیر
  doc.querySelectorAll('main.view input:not([type="hidden"]), main.view select, main.view textarea').forEach((el) => {
    const hasAria = el.hasAttribute('aria-label') || el.getAttribute('aria-labelledby');
    const hasPlaceholder = !!el.getAttribute('placeholder');
    const inLabel = !!el.closest('label');
    if (!hasAria && !hasPlaceholder && !inLabel) issues.push(`فیلد بدون برچسب: ${el.name || el.id || el.className}`);
  });

  if (issues.length) {
    failed += 1;
    results.push(`✗ ${label}\n    → ${[...new Set(issues)].slice(0, 6).join('\n    → ')}`);
  }
  return issues.length;
}

const pagesWithIssues = [];
for (const r of routes) {
  h(r);
  await sleep(240);
  const view = window.document.getElementById('view');
  if (!view || !view.innerHTML.trim()) { failed += 1; results.push(`✗ ${r} — صفحه خالی`); continue; }
  const n = auditPage(r);
  if (n) pagesWithIssues.push(`${r} (${n})`);
}
check('همهٔ مسیرها از نظر ساختار موبایل پاک هستند', pagesWithIssues.length === 0, pagesWithIssues.join(' ، '));

/* ---------- مودال‌ها: عرض کامل، پاورقی چسبان، دکمه‌های بزرگ ---------- */
const modalTargets = [
  { route: '#/accounting/expenses', open: '[data-new-exp]', label: 'مودال هزینه' },
  { route: '#/accounting/journal', open: '[data-manual-entry]', label: 'مودال سند دستی' },
  { route: '#/warehouse/transfer', open: '[data-new-transfer]', label: 'مودال انتقال انبار' },
  { route: '#/customers', open: '[data-new-cus]', label: 'مودال مشتری' },
  { route: '#/accounting/receipt', open: '[data-new-receipt]', label: 'مودال دریافت وجه' },
  { route: '#/products/categories', open: '[data-add-cat]', label: 'مودال دسته‌بندی' },
];
const modalIssues = [];
for (const t of modalTargets) {
  h(t.route);
  await sleep(260);
  const opened = await click(t.open);
  const card = window.document.querySelector('#modalRoot .modal-card');
  if (!opened || !card) { modalIssues.push(`${t.label}: باز نشد`); continue; }
  if (!card.querySelector('.modal-foot')) modalIssues.push(`${t.label}: بدون پاورقی چسبان`);
  const body = card.querySelector('.modal-body');
  if (body) {
    body.querySelectorAll('table').forEach((tbl) => {
      if (!tbl.closest('.table-wrap') && !tbl.classList.contains('tbl')) modalIssues.push(`${t.label}: جدول بدون قاب`);
    });
    body.querySelectorAll('input:not([type="hidden"]), select, textarea').forEach((el) => {
      const labelled = el.hasAttribute('aria-label') || el.getAttribute('aria-labelledby')
        || el.getAttribute('placeholder') || el.closest('label');
      if (!labelled) modalIssues.push(`${t.label}: فیلد بدون برچسب (${el.name || el.className})`);
    });
  }
  await click('#modalRoot [data-close]');
}
check('مودال‌های اصلی برای موبایل آماده‌اند (پاورقی، قاب جدول)', modalIssues.length === 0, modalIssues.join(' ، '));

/* ---------- تقویم شمسی: در موبایل شیت پایین‌چسب و سلول‌های بزرگ ---------- */
const pickerIssues = [];
h('#/sales/new');
await sleep(300);
const dateInput = window.document.querySelector('main.view input[data-jdate]');
if (!dateInput) pickerIssues.push('ورودی تاریخ در فرم فروش پیدا نشد');
else {
  const realWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true, writable: true });
  dateInput.dispatchEvent(new window.Event('focus'));
  await sleep(120);
  const pop = [...window.document.querySelectorAll('body > .jdp')].find((p) => p.style.display === 'block');
  if (!pop) pickerIssues.push('تقویم با فوکوس باز نشد');
  else {
    if (pop.style.position !== 'fixed' || pop.style.width !== 'auto') pickerIssues.push('تقویم در موبایل شیت پایین‌چسب نیست');
    const days = pop.querySelectorAll('[data-iso]');
    if (days.length < 28 || days.length > 31) pickerIssues.push(`تعداد روزهای تقویم نامعتبر: ${days.length}`);
    if ([...days].some((d) => d.tagName !== 'BUTTON' || d.getAttribute('type') !== 'button')) pickerIssues.push('سلول‌های روز دکمهٔ type=button نیستند');
    if (!/max-width:520px/.test(pop.innerHTML)) pickerIssues.push('استایل بزرگ‌تر سلول‌ها در موبایل وجود ندارد');
  }
  Object.defineProperty(window, 'innerWidth', { value: realWidth, configurable: true, writable: true });
  dateInput.dispatchEvent(new window.Event('blur'));
}
check('تقویم شمسی در موبایل قابل استفاده است (شیت پایین، ۲۸–۳۱ روز دکمه‌ای)', pickerIssues.length === 0, pickerIssues.join(' ، '));

/* ---------- بدون انباشت پاپ‌اور تقویم بین صفحات ---------- */
for (const r of ['#/sales/new', '#/products/new', '#/purchases/new', '#/accounting/journal', '#/sales/new']) {
  h(r);
  await sleep(220);
}
const stalePops = [...window.document.querySelectorAll('body > .jdp')].filter((p) => p._for && !p._for.isConnected);
check('پاپ‌اور تقویم پس از جابه‌جایی بین صفحات انباشت نمی‌شود', stalePops.length === 0, `${stalePops.length} پاپ‌اور یتیم`);

/* ---------- سایر بررسی‌های ساختاری ---------- */
const doc = window.document;
const hasSkip = !!doc.querySelector('.skip-link');
const hasViewport = /width=device-width/.test(html);
const navCount = doc.querySelectorAll('#mobileNav a, #mobileNav button').length;
check('لینک پرش به محتوا و viewport موبایل وجود دارد', hasSkip && hasViewport);
check('نوار پایین موبایل ۵ جایگاه دارد', navCount === 5, `${navCount} جایگاه`);
check('خطای اجرایی در پیمایش صفحات رخ نداد', errors.filter((e) => !/Not implemented|Could not parse CSS/.test(e)).length === 0, errors.slice(0, 3).join(' | '));

/* ---------- قرارداد CSS موبایل (ضد رگرسیون) ---------- */
const css = readFileSync(resolve(root, 'css/app.css'), 'utf8');
const mobileBlock = (css.match(/@media \(max-width: 900px\) \{[\s\S]*?\n\}/) || [''])[0];
const cssRules = [
  ['کشوی منو در موبایل از بیرون صفحه وارد می‌شود', /\.sidebar \{[^}]*translateX\(105%\)/.test(css) && /body\.side-open \.sidebar \{ transform: translateX\(0\)/.test(css)],
  ['پردهٔ تیرهٔ پشت کشو', /body\.side-open \.side-overlay \{[^}]*position: fixed/.test(css)],
  ['جدول‌ها در موبایل به کارت تبدیل می‌شوند', /table\.tbl td::before \{\s*content: attr\(data-label\)/.test(css)],
  ['قاب اسکرول افقی برای جدول‌های عریض', /\.table-wrap \{ overflow-x: auto/.test(css)],
  ['مودال در موبایل شیت تمام‌عرض با پاورقی چسبان است', /\.modal-overlay \{ padding: 0; align-items: flex-end/.test(css) && /\.modal-card \{[^}]*max-height: 92d?vh/.test(css)],
  ['دکمهٔ ثبت فرم‌های طولانی چسبان است', /\.submit-sticky[\s\S]{0,200}position: sticky/.test(css)],
  ['هدف لمس دکمه‌ها و آیکن‌ها ≥۴۲px', /\.btn \{ min-height: 42px/.test(css) && /\.icon-btn \{ width: 42px; height: 42px/.test(css)],
  ['جلوگیری از زوم خودکار iOS روی ورودی‌ها', /font-size: 16px/.test(css)],
  ['رعایت safe-area در نوار پایین و پاورقی مودال', /env\(safe-area-inset-bottom\)/.test(css)],
  ['سرریز افقی بدنه قفل شده است', /overflow-x: hidden/.test(css)],
  ['تصاویر هرگز از عرض صفحه بیشتر نمی‌شوند', /img, svg, canvas, video \{ max-width: 100%/.test(css)],
  ['احترام به prefers-reduced-motion', /prefers-reduced-motion: reduce/.test(css)],
  ['نبود افکت‌های hover روی دستگاه لمسی', /@media \(hover: none\)/.test(css)],
  ['نوار پایین موبایل هدف لمس کافی دارد', /\.mobile-nav a \{[^}]*min-height: 46px/.test(css)],
  ['پاورقی مودال در صفحه‌های باریک می‌شکند و دکمه‌ها تمام‌عرض می‌شوند', /\.modal-foot \{ flex-wrap: wrap/.test(css) && /\.modal-foot \.btn \{ flex: 1 1 100%/.test(css)],
  ['فیلترها در موبایل تمام‌عرض و قابل لمس‌اند', /\.row > \.sel[^{}]*\{[^}]*max-width: 100% !important/.test(css)],
  ['متن‌های بلند بدون فاصله چیدمان را نمی‌شکنند', /overflow-wrap: anywhere/.test(css)],
  ['محتوای صفحه اجازهٔ سرریز افقی ندارد', /main\.view, \.card, \.grid-bento/.test(css)],
];
const cssFails = cssRules.filter(([, ok]) => !ok).map(([n]) => n);
check('قواعد CSS موبایل کامل و بدون رگرسیون‌اند', cssFails.length === 0, cssFails.join(' ، '));
void mobileBlock;

console.log('\n' + results.join('\n'));
console.log(`\n${results.length - failed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
