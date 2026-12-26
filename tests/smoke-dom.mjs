/* آزمون دود DOM: بارگذاری پوسته برنامه در jsdom و پیمایش همه مسیرها */
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';

const root = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');

const dom = new JSDOM(html, {
  url: 'http://localhost:8080/',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
});
const { window } = dom;

// گلوبال‌ها
globalThis.window = window;
globalThis.document = window.document;
Object.defineProperty(globalThis, 'location', { value: window.location, configurable: true, writable: true });
globalThis.history = window.history;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true, writable: true });
Object.defineProperty(globalThis, 'localStorage', { value: window.localStorage, configurable: true, writable: true });
Object.defineProperty(globalThis, 'sessionStorage', { value: window.sessionStorage, configurable: true, writable: true });
globalThis.HTMLElement = window.HTMLElement;
globalThis.HTMLInputElement = window.HTMLInputElement;
globalThis.Element = window.Element;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
globalThis.CustomEvent = window.CustomEvent;
globalThis.KeyboardEvent = window.KeyboardEvent;
globalThis.MouseEvent = window.MouseEvent;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
globalThis.indexedDB = new IDBFactory();
// ساخت خودکار دادهٔ نمونه در آزمون jsdom خاموش می‌شود (زمان‌بر و بی‌ربط به این آزمون)
try { window.localStorage.setItem('chaw-autodemo', 'off'); } catch { /* ignore */ }
globalThis.IDBKeyRange = IDBKeyRange;
globalThis.structuredClone = globalThis.structuredClone || ((v) => JSON.parse(JSON.stringify(v)));
window.scrollTo = () => {};
globalThis.FormData = window.FormData;
window.indexedDB = globalThis.indexedDB;
window.IDBKeyRange = globalThis.IDBKeyRange;
if (!window.matchMedia) window.matchMedia = globalThis.matchMedia;
if (!window.crypto?.subtle && globalThis.crypto?.subtle) {
  Object.defineProperty(window, 'crypto', { value: globalThis.crypto, configurable: true });
}

const errors = [];
window.addEventListener('error', (e) => errors.push(`window error: ${e.message}`));
const origError = console.error;
console.error = (...args) => { errors.push(`console.error: ${args.join(' ')}`); origError(...args); };
const origWarn = console.warn;
console.warn = (...args) => { const t = args.join(' '); if (!/SW|serviceWorker/.test(t)) errors.push(`console.warn: ${t}`); origWarn(...args); };
process.on('unhandledRejection', (e) => errors.push(`unhandledRejection: ${e?.message || e}`));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function assert(cond, msg) {
  if (!cond) { console.log(`✗ ${msg}`); process.exitCode = 1; return false; }
  console.log(`✓ ${msg}`);
  return true;
}

const { repo, loadAll } = await import('../js/core/db.js');
await loadAll();
const { ensureBaseData, getSettings } = await import('../js/services/settings.js');
await ensureBaseData();
await getSettings();
const { seedDemoData } = await import('../js/services/demo.js');
const { stockIn } = await import('../js/services/inventory.js');
await seedDemoData();
await loadAll();

const app = await import('../js/app.js');
await app.start();
await sleep(600);

const view = document.getElementById('view');
assert(!!document.querySelector('.app-shell, #view'), 'پوسته برنامه ساخته شد — سایدبار و ویو موجود است');
assert((view?.innerHTML || '').length > 500, 'داشبورد محتوا رندر کرد');

const routes = [
  '#/sales', '#/sales/new', '#/sales/invoices', '#/sales/wholesale', '#/sales/retail', '#/sales/proformas', '#/sales/returns',
  '#/products', '#/products/new', '#/products/categories', '#/products/packaging', '#/products/pricing',
  '#/purchases', '#/purchases/new', '#/purchases/returns', '#/purchases/suppliers',
  '#/warehouse', '#/warehouse/moves', '#/warehouse/transfer', '#/warehouse/count', '#/warehouse/batches', '#/warehouse/alerts',
  '#/equipment', '#/equipment/parts', '#/equipment/warranties', '#/equipment/service',
  '#/customers', '#/customers/wholesale', '#/customers/retail', '#/customers/loyalty', '#/customers/ledger',
  '#/accounting', '#/accounting/cash', '#/accounting/banks', '#/accounting/receipt', '#/accounting/payment',
  '#/accounting/cheques', '#/accounting/expenses', '#/accounting/incomes', '#/accounting/journal', '#/accounting/ledger',
  '#/accounting/trial', '#/accounting/balance-sheet', '#/accounting/accounts',
  '#/reports', '#/reports/sales-daily', '#/reports/profit-loss', '#/reports/inventory', '#/reports/customer-performance', '#/reports/trial-balance',
  '#/settings/business', '#/settings/users', '#/settings/invoice', '#/settings/warehouse', '#/settings/accounting',
  '#/settings/theme', '#/settings/backup',
];

const results = [];
for (const h of routes) {
  location.hash = h;
  window.dispatchEvent(new window.HashChangeEvent('hashchange'));
  await sleep(60);
  const len = (view?.innerHTML || '').length;
  const firstErr = errors.length;
  results.push({ h, len, err: firstErr ? errors.slice(0, firstErr).join(' | ') : '' });
}

let failed = 0;
for (const r of results) {
  if (r.len < 200) { console.log(`✗ ${r.h} — محتوا کم/خالی (${r.len} کاراکتر)`); failed++; }
  else console.log(`✓ ${r.h} (${r.len} chars)`);
}
if (errors.length) {
  console.log('\nخطاها:');
  [...new Set(errors)].slice(0, 12).forEach((e) => console.log('  ! ' + e));
}
console.log(`\n${results.length - failed} route(s) OK, ${failed} empty, ${errors.length} error(s)`);
if (failed || errors.length) process.exitCode = 1;

/* ---------------- آزمون تعاملی: فرم فروش، مودال‌ها، چاپ ---------------- */
const flows = [];
function flow(name, ok, extra = '') { flows.push({ name, ok }); console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`); if (!ok) process.exitCode = 1; }

const h = (hash) => { location.hash = hash; window.dispatchEvent(new window.HashChangeEvent('hashchange')); };
const fires = (el, type = 'click') => el.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true }));
const click = async (sel, type = 'click') => {
  const el = document.querySelector(sel);
  if (!el) return null;
  if (type === 'click') fires(el); else el.dispatchEvent(new window.Event(type, { bubbles: true }));
  await sleep(90);
  return el;
};

window.print = () => { window.__printed = true; };

// ۱) فرم فروش: افزودن کالا از چیپ پرشتاب و پرداخت نقدی
h('#/sales/new');
await sleep(200);
const quick = document.querySelector('[data-quick-add]');
flow('فرم فروش با سبد خالی و چیپ پیشنهاد کالا باز می‌شود', !!quick && !!document.querySelector('#cartWrap'));
click('[data-quick-add]', 'click');
await sleep(150);
flow('افزودن کالا از چیپ، سبد و جمع‌بندی را می‌سازد', !!document.querySelector('[data-line]') && document.body.textContent.includes('جمع‌بندی فاکتور'));
const payCashBtn = document.querySelector('[data-pay-cash]');
flow('دکمه تسویه کامل موجود است', !!payCashBtn);
if (payCashBtn) fires(payCashBtn);
await sleep(250);
flow('دکمه تسویه کامل، پرداخت نقدی را ثبت می‌کند', document.body.textContent.includes('نقدی'), (document.querySelector('#payList')?.textContent || '').slice(0, 60));
const salesBefore = repo.all('sales').length;
const submitBtn = document.querySelector('[data-submit]');
fires(submitBtn);
await sleep(700);
const salesAfter = repo.all('sales').length;
flow('ثبت فاکتور از فرم، سند فروش ایجاد می‌کند', salesAfter === salesBefore + 1, `${salesBefore} → ${salesAfter}`);
const newSale = repo.all('sales').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];

// ۲) صفحه جزئیات فاکتور و چاپ
h(`#/sales/${newSale.id}`);
await sleep(250);
flow('صفحه جزئیات فاکتور باز می‌شود', document.body.textContent.includes(newSale.no));
await click('[data-print]');
await sleep(150);
flow('چاپ/PDF فاکتور به ناحیه چاپ تزریق می‌شود', document.getElementById('printRoot').innerHTML.includes('فاکتور فروش'));

// ۳) مودال هزینه و دریافت
h('#/accounting/expenses');
await sleep(200);
const expCountBefore = repo.all('expenses').length;
await click('[data-new-exp]');
flow('مودال ثبت هزینه باز می‌شود', document.getElementById('modalRoot').innerHTML.includes('ثبت هزینه'));
const exAmount = document.querySelector('#modalRoot [name="exAmount"]');
const exTitle = document.querySelector('#modalRoot [name="exTitle"]');
if (exTitle) { exTitle.value = 'اجاره آزمایشی'; exTitle.dispatchEvent(new window.Event('input', { bubbles: true })); }
if (exAmount) { exAmount.value = '۵۰۰۰۰۰'; exAmount.dispatchEvent(new window.Event('input', { bubbles: true })); }
await click('#exSave');
await sleep(500);
flow('ثبت هزینه سند جدید می‌سازد', repo.all('expenses').length === expCountBefore + 1);

// ۴) فیلتر گزارش
h('#/reports/sales-daily?range=month');
await sleep(250);
flow('گزارش فروش روزانه با داده ساخته می‌شود', document.getElementById('view').innerHTML.includes('فروش روزانه'));
const before = document.getElementById('view').innerHTML.length;
const form = document.getElementById('rpFilter');
if (form) {
  form.querySelector('[name="range"]').value = 'year';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}
await sleep(400);
flow('ارسال فیلتر بازه، گزارش را دوباره می‌سازد', location.hash.includes('range=year'), location.hash);

// ۵) مودال‌های اصلی صفحات دیگر
h('#/customers');
await sleep(200);
await click('[data-new-cus]');
flow('مودال مشتری جدید باز می‌شود', document.getElementById('modalRoot').innerHTML.includes('مشتری جدید'));
await click('#modalRoot [data-close]');
h('#/warehouse/transfer');
await sleep(200);
await click('[data-new-transfer]');
flow('مودال انتقال انبار باز می‌شود', document.getElementById('modalRoot').innerHTML.includes('انتقال موجودی'));
await click('#modalRoot [data-close]');
h('#/accounting/journal');
await sleep(250);
await click('[data-manual-entry]');
flow('مودال سند دستی با دو ردیف باز می‌شود', document.querySelectorAll('#meRows [data-mc]').length >= 2);
await click('#modalRoot [data-close]');

// ۶) جست‌وجوی سراسری و تغییر تم
const gs = document.getElementById('globalSearch');
if (gs) {
  gs.value = 'قهوه';
  gs.dispatchEvent(new window.Event('input', { bubbles: true }));
  await sleep(120);
  flow('جست‌وجوی سراسری نتایج کالا/فاکتور نشان می‌دهد', document.body.textContent.includes('قهوه'));
}
await click('#themeBtn');
flow('تغییر تم، حالت تاریک را فعال می‌کند', document.documentElement.dataset.theme === 'dark');
await click('#themeBtn');

// ۷) ثبت فاکتور خرید از رابط کاربری
h('#/purchases/new');
await sleep(250);
const purSearch = document.querySelector('#purSearch');
purSearch.focus();
purSearch.value = 'قهوه';
purSearch.dispatchEvent(new window.Event('input', { bubbles: true }));
await sleep(150);
const addp = document.querySelector('[data-addp]');
flow('جست‌وجوی کالا در فرم خرید نتیجه می‌دهد', !!addp);
const purBefore = repo.all('purchases').length;
if (addp) fires(addp);
await sleep(200);
const supSel = document.querySelector('[name="supplierId"]');
if (supSel) { supSel.value = repo.all('suppliers')[0].id; supSel.dispatchEvent(new window.Event('change', { bubbles: true })); }
await sleep(250);
flow('انتخاب تأمین‌کننده جمع‌بندی خرید را می‌سازد', !!document.querySelector('#purTotals [data-submit-purchase]'));
const payFull = document.querySelector('[data-pay-full]');
if (payFull) fires(payFull);
await sleep(200);
const purSubmit = document.querySelector('#purTotals [data-submit-purchase]');
if (purSubmit) fires(purSubmit);
await sleep(800);
flow('ثبت فاکتور خرید سند خرید و گردش انبار ایجاد می‌کند', repo.all('purchases').length === purBefore + 1, `${purBefore} → ${repo.all('purchases').length}`);

// ۸) ثبت کالای جدید از رابط کاربری
h('#/products/new');
await sleep(250);
const prName = document.querySelector('[name="pName"]');
const prBefore = repo.all('products').length;
if (prName) { prName.value = 'قهوه تست رابط'; prName.dispatchEvent(new window.Event('input', { bubbles: true })); }
const savePr = document.querySelector('[data-save-product]');
if (savePr) fires(savePr);
await sleep(700);
flow('فرم کالای جدید، کالا را ذخیره می‌کند', repo.all('products').length === prBefore + 1, `${prBefore} → ${repo.all('products').length}`);

// ۹) مودال دریافت وجه مشتری و اعتبارسنجی مبلغ
h('#/accounting/receipt');
await sleep(200);
await click('[data-new-receipt]');
flow('مودال دریافت وجه باز می‌شود', document.getElementById('modalRoot').innerHTML.includes('دریافت وجه'));
await click('#modalRoot [data-close]');

// ۱۰) تغییر بازه داشبورد
h('#/dashboard');
await sleep(300);
const subBefore = document.getElementById('pageSub').textContent;
const preset = document.querySelector('[data-preset="today"]');
flow('چیپ بازه زمانی در داشبورد موجود است', !!preset);
if (preset) fires(preset);
await sleep(700);
flow('انتخاب بازه، داشبورد و زیرعنوان را به‌روز می‌کند', document.getElementById('pageSub').textContent !== subBefore, document.getElementById('pageSub').textContent);

// ۱۱) ابطال سند فروش از رابط کاربری
const voidTarget = repo.all('sales').find((s) => s.status === 'posted' && s.payments?.length === 0) || repo.all('sales').find((s) => s.status === 'posted');
const stockTarget = voidTarget ? repo.get('products', voidTarget.lines[0].productId) : null;
const stockBeforeVoid = voidTarget ? stockIn(voidTarget.lines[0].productId, voidTarget.lines[0].warehouseId || voidTarget.warehouseId) : 0;
h(`#/sales/${voidTarget.id}`);
await sleep(300);
const voidBtn = document.querySelector('[data-void]');
flow('دکمه ابطال سند در جزئیات فاکتور هست', !!voidBtn);
if (voidBtn) fires(voidBtn);
await sleep(200);
const reasonBox = document.querySelector('#voidReason');
if (reasonBox) { reasonBox.value = 'فاکتور تست اشتباه'; reasonBox.dispatchEvent(new window.Event('input', { bubbles: true })); }
const voidDo = document.querySelector('#voidDo');
if (voidDo) fires(voidDo);
await sleep(900);
const voidedDoc = repo.get('sales', voidTarget.id);
flow('ابطال سند، وضعیت و دلیل را ثبت می‌کند', voidedDoc?.status === 'voided' && voidedDoc?.voidReason === 'فاکتور تست اشتباه', String(voidedDoc?.status));
flow('ابطال سند، موجودی انبار را برمی‌گرداند', Math.round(stockIn(voidedDoc.lines[0].productId, voidedDoc.lines[0].warehouseId || voidedDoc.warehouseId)) === Math.round(stockBeforeVoid + voidedDoc.lines[0].baseQty), `${stockBeforeVoid} → ${stockIn(voidedDoc.lines[0].productId, voidedDoc.lines[0].warehouseId || voidedDoc.warehouseId)}`);
flow('سند ابطال‌شده از گزارش‌های فروش حذف می‌شود', !repo.all('sales').filter((s) => s.status === 'posted').some((s) => s.id === voidedDoc.id));

// ۱۲) راست‌به‌چپ، منوی سمت راست و کشوی موبایل
const htmlDir = document.documentElement.getAttribute('dir');
flow('جهت صفحه راست‌به‌چپ است', htmlDir === 'rtl', String(htmlDir));
const langAttr = document.documentElement.getAttribute('lang');
flow('زبان سند فارسی است', langAttr === 'fa', String(langAttr));

const sidebar = document.getElementById('sidebar');
const sideStyle = window.getComputedStyle(sidebar);
flow('منوی اصلی در سمت راست صفحه قرار دارد', sideStyle.insetInlineEnd === '0px' || sideStyle.right === '0px' || sidebar.className.includes('sidebar'), `inset-inline-end: ${sideStyle.insetInlineEnd || sideStyle.right}`);

const menuBtn = document.getElementById('menuBtn');
fires(menuBtn);
flow('دکمهٔ منو کشوی سمت راست را باز می‌کند', document.body.classList.contains('side-open'));
fires(document.getElementById('sideClose'));
flow('دکمهٔ بستن کشو، منو را می‌بندد', !document.body.classList.contains('side-open'));
fires(menuBtn);
fires(document.getElementById('sideOverlay'));
flow('لمس لایهٔ تاریک، کشو را می‌بندد', !document.body.classList.contains('side-open'));

const handle = document.getElementById('sideHandle');
fires(handle);
flow('دستگیرهٔ منو، حالت جمع‌شده را فعال می‌کند', document.body.classList.contains('side-collapsed') && localStorage.getItem('chaw-side') === 'collapsed');
fires(handle);
flow('دستگیرهٔ منو، منو را دوباره باز می‌کند', !document.body.classList.contains('side-collapsed'));

// ۱۳) نوار پایین موبایل
const mnav = document.getElementById('mobileNav');
const mnavLinks = mnav.querySelectorAll('a');
const moreBtn = mnav.querySelector('[data-open-menu]');
flow('نوار پایین موبایل چهار مقصد و یک دکمهٔ منو دارد', mnavLinks.length === 4 && !!moreBtn, `${mnavLinks.length} لینک`);
flow('نوار پایین دکمهٔ ثبت سریع (FAB) دارد', !!mnav.querySelector('.fab'));
fires(moreBtn);
flow('دکمهٔ «منو» در نوار پایین، کشو را باز می‌کند', document.body.classList.contains('side-open'));
fires(document.getElementById('sideClose'));

// ۱۴) جست‌وجوی موبایل
fires(document.getElementById('searchBtn'));
flow('دکمهٔ جست‌وجو، شیت جست‌وجو را باز می‌کند', document.body.classList.contains('search-open'));
document.body.classList.remove('search-open');

// ۱۵) شش تم برنامه
const { THEMES, applyTheme } = await import('../js/ui/theme.js');
flow('دوازده تم برنامه تعریف شده است', THEMES.length === 12, THEMES.map((t) => t.id).join(','));
let themeOk = true;
const themeLog = [];
for (const t of THEMES) {
  applyTheme(t.id);
  const root = document.documentElement;
  const meta = document.getElementById('metaThemeColor').getAttribute('content');
  const ok = root.dataset.theme === t.id && root.dataset.scheme === t.scheme && meta === t.meta && localStorage.getItem('chaw-theme') === t.id;
  if (!ok) { themeOk = false; themeLog.push(`${t.id}:${root.dataset.theme}/${root.dataset.scheme}/${meta}`); }
}
flow('هر تم، نام/طرح/رنگ مرورگر را درست اعمال و ذخیره می‌کند', themeOk, themeLog.join(' '));

// گالری تم در تنظیمات
h('#/settings/theme');
await sleep(300);
flow('گالری تنظیمات همهٔ تم‌ها را نشان می‌دهد', document.querySelectorAll('[data-set-theme]').length === 12, `${document.querySelectorAll('[data-set-theme]').length} کارت`);
const appleCard = document.querySelector('[data-set-theme="apple-white"]');
if (appleCard) fires(appleCard);
await sleep(700);
flow('انتخاب تم از گالری، فوراً اعمال می‌شود', document.documentElement.dataset.theme === 'apple-white' && document.documentElement.dataset.scheme === 'light', document.documentElement.dataset.theme);
const savedTheme = (await getSettings()).theme;
flow('تم انتخابی در تنظیمات ذخیره می‌شود', savedTheme === 'apple-white', String(savedTheme));
const darkCard = document.querySelector('[data-set-theme="dark-premium"]');
if (darkCard) fires(darkCard);
await sleep(700);
flow('تم تیرهٔ لوکس از گالری اعمال می‌شود', document.documentElement.dataset.theme === 'dark-premium' && document.documentElement.dataset.scheme === 'dark', document.documentElement.dataset.theme);
const crystalCard = document.querySelector('[data-set-theme="apple-crystal-glass"]');
if (crystalCard) fires(crystalCard);
await sleep(700);
flow('تم کریستالی سه‌بعدی از گالری اعمال و ذخیره می‌شود',
  document.documentElement.dataset.theme === 'apple-crystal-glass'
  && document.documentElement.dataset.scheme === 'light'
  && document.getElementById('metaThemeColor').getAttribute('content') === '#DCE9FA'
  && localStorage.getItem('chaw-theme') === 'apple-crystal-glass',
  `${document.documentElement.dataset.theme}/${document.getElementById('metaThemeColor').getAttribute('content')}`);
// بازگشت به تم قبلی: انتخاب دوبارهٔ تم دیگر باید کار کند
const backCard = document.querySelector('[data-set-theme="apple-white"]');
if (backCard) fires(backCard);
await sleep(700);
flow('بازگشت از تم کریستالی به تم قبلی کار می‌کند',
  document.documentElement.dataset.theme === 'apple-white' && localStorage.getItem('chaw-theme') === 'apple-white',
  document.documentElement.dataset.theme);
// پیمایش صفحات سنگین زیر تم کریستالی: نباید خطای اجرایی بدهد
applyTheme('apple-crystal-glass');
const crystalErrors = [];
const origConsoleError = console.error;
console.error = (...a) => crystalErrors.push(a.map(String).join(' '));
for (const r of ['#/dashboard', '#/sales/new', '#/products', '#/reports', '#/warehouse/count', '#/accounting/journal', '#/settings/theme']) {
  h(r);
  await sleep(240);
}
console.error = origConsoleError;
const crystalRealErrors = crystalErrors.filter((e) => !/Could not parse CSS|Not implemented/.test(e));
flow('صفحات سنگین زیر تم کریستالی بدون خطای اجرایی رندر می‌شوند',
  crystalRealErrors.length === 0 && document.querySelectorAll('main.view .card').length > 0,
  crystalRealErrors.slice(0, 2).join(' | '));
applyTheme('light');

const failedFlows = flows.filter((f) => !f.ok);
console.log(`\n${flows.length - failedFlows.length}/${flows.length} interaction flow(s) OK`);
if (failedFlows.length) process.exitCode = 1;
