/* ============================================================
   CHAW COFFEE — بازرسی «واکنش‌گرایی» (Responsive Contract)
   این تست استاتیک قرارداد چیدمان در موبایل/تبلت/دسکتاپ را قفل می‌کند:
   نقاط شکست، ستون‌بندی صفحات کاری، سبد موبایل (نوار + کشو)،
   جدول→کارت، هدف لمسی، نمودارهای متناسب با عرض، مودال‌های امن،
   کیبورد مناسب موبایل و نبود چیدمان ستونیِ درون‌خطی که با
   media query قابل بازنویسی نیست.
   اجرا: npm run test:responsive
   ============================================================ */

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

const css = read('css/app.css');
const charts = read('js/ui/charts.js');
const components = read('js/ui/components.js');
const dashboard = read('js/pages/dashboard.js');
const sales = read('js/pages/sales.js');
const purchases = read('js/pages/purchases.js');
const products = read('js/pages/products.js');
const accounting = read('js/pages/accounting.js');
const customers = read('js/pages/customers.js');
const warehouse = read('js/pages/warehouse.js');
const html = read('index.html');

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) results.push(`✓ ${name}`);
  else { failed += 1; results.push(`✗ ${name}${detail ? `\n    → ${detail}` : ''}`); }
}
const mediaBlock = (query) => {
  const i = css.indexOf(`@media ${query}`);
  if (i < 0) return '';
  let depth = 0;
  let j = css.indexOf('{', i);
  const start = j;
  for (; j < css.length; j += 1) {
    if (css[j] === '{') depth += 1;
    else if (css[j] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(start, j + 1);
    }
  }
  return '';
};

/* ---------- ۱) نقاط شکست ---------- */
check('نقاط شکست اصلی CSS موجودند (۱۲۸۰/۱۰۸۰/۹۰۰/۶۰۰/۴۲۰)',
  ['(max-width: 1280px)', '(max-width: 1080px)', '(max-width: 900px)', '(max-width: 600px)', '(max-width: 420px)']
    .every((q) => css.includes(`@media ${q}`)));
check('حالت جمع‌شدهٔ منو فقط از ۹۰۱px به بالا فعال است', css.includes('@media (min-width: 901px)'));
check('نوار پایین فقط در موبایل با safe-area فاصله می‌گیرد',
  /\.mobile-nav \{[\s\S]*?env\(safe-area-inset-bottom\)/.test(css));

/* ---------- ۲) صفحات کاری: ۲ ستون دسکتاپ → ۱ ستون موبایل ---------- */
const splitUsed = [sales, purchases, products, accounting, customers].every((f) => f.includes('class="grid split'));
check('صفحات فروش/خرید/کالا/حسابداری/مشتریان از کلاس .split استفاده می‌کنند', splitUsed);
check('.split در دسکتاپ دو ستونی با متغیر نسبت است',
  /\.split \{\s*\n?\s*grid-template-columns: minmax\(0, var\(--split-a, 1\.6fr\)\) minmax\(0, var\(--split-b, 300px\)\)/.test(css));
check('.split در ≤۹۰۰px تک‌ستونی می‌شود',
  /@media \(max-width: 900px\)[\s\S]*?\.split \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(css));
check('چیدمان چندستونیِ درون‌خطی صفحات باقی نمانده (قابل بازنویسی با media query)',
  ![sales, purchases, products, accounting, customers, warehouse]
    .some((f) => /style="[^"]*grid-template-columns:\s*(repeat\(|minmax\(|[^"]*1fr [^"]*1fr)/.test(f)),
  'چیدمان چندستونی باید در CSS باشد تا media query بتواند بازنویسی کند');

/* ---------- ۳) شبکهٔ آماری: تبلت ۲ ستون، موبایل ۱ ستون ---------- */
check('.grid-bento در تبلت دو ستون می‌شود',
  /@media \(max-width: 1080px\)[\s\S]*?\.grid-bento \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/.test(css));
check('.grid-bento گزینه‌های span را در تبلت آزاد می‌کند',
  /\.grid-bento > \* \{ grid-column: auto !important; \}/.test(css));
check('در ≤۶۰۰px شبکه‌های ۲ ستونی تک‌ستونی می‌شوند',
  /@media \(max-width: 600px\)[\s\S]*?\.grid-2, \.grid-bento \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(css));
check('فرم‌ها در تبلت دو ستونی و در موبایل تک‌ستونی می‌شوند',
  /@media \(max-width: 900px\)[\s\S]*?\.form-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/.test(css) &&
  /@media \(max-width: 600px\)[\s\S]*?\.form-grid, \.form-grid-2, \.form-grid-3 \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(css));
check('کارت آماری در موبایل فشرده و افقی است',
  /@media \(max-width: 600px\)[\s\S]*?\.kpi \{[\s\S]*?flex-direction: row[\s\S]*?\}/.test(css));

/* ---------- ۴) سبد فروش موبایل: نوار شناور + کشوی پایین ---------- */
check('نوار سبد و کشو در قالب سبد فروش ساخته می‌شوند',
  sales.includes('class="pos-bar"') && sales.includes('class="pos-sheet"') && sales.includes('class="pos-scrim"'));
check('کشوی سبد در موبایل از پایین باز می‌شود',
  /\.pos-sheet \{[\s\S]*?position: fixed[\s\S]*?inset-block-end: 0[\s\S]*?transform: translateY\(105%\)/.test(css));
check('کشو با body.cart-open نمایان می‌شود و اسکرول صفحه قفل است',
  css.includes('body.cart-open .pos-sheet { transform: none; visibility: visible; }') && css.includes('body.cart-open { overflow: hidden; }'));
check('کشوی سبد در دسکتاپ وجود ندارد (display: contents)', /\.pos-sheet \{ display: contents; \}/.test(css));
check('نوار سبد بالای نوار ناوبری می‌نشیند (بدون تداخل با FAB)',
  /\.pos-bar \{[\s\S]*?inset-block-end: calc\(82px \+ env\(safe-area-inset-bottom\)\)/.test(css));
check('نوار سبد تعداد و مبلغ را نشان می‌دهد',
  sales.includes('pos-bar-count') && sales.includes('pos-bar-total') && sales.includes('data-cart-toggle'));
check('کشو با دکمهٔ بستن، Escape و کلیک بیرون بسته می‌شود',
  sales.includes('data-cart-close') && sales.includes("e.key === 'Escape'") && sales.includes('classList.remove(\'cart-open\')'));
check('پس از هر بازسازی فرم، حالت کشو پاک می‌شود', /function rerenderForm\(\) \{\s*\n\s*if \(!formRoot\) return;\s*\n\s*document\.body\.classList\.remove\('cart-open'\);/.test(sales));
check('محتوای صفحهٔ فروش زیر نوار سبد پنهان نمی‌شود', /:has\(#saleGrid\) \{ padding-bottom: calc\(152px/.test(css));

/* ---------- ۵) جست‌وجو و نوار ابزار فروش در موبایل ---------- */
check('جست‌وجوی کالا در موبایل تمام‌عرض است', /\.sale-search \{ flex-direction: column; align-items: stretch; \}/.test(css));
check('دستهٔ کالا در موبایل تمام‌عرض و بزرگ است',
  /\.sale-search \.sale-cat \{ max-width: none; width: 100%; min-height: 44px; \}/.test(css));
check('تب‌های موبایل قابل اسکرول افقی با اسکرول‌بار پنهان هستند',
  /\.tabs \{[\s\S]*?overflow-x: auto[\s\S]*?\}/.test(css) && css.includes('.tabs::-webkit-scrollbar { display: none; }'));
check('نوار ابزار فروش در موبایل شبکهٔ دو ستونی هم‌اندازه است',
  /\.sale-toolbar \{ display: grid; grid-template-columns: 1fr 1fr; gap: 8px; \}/.test(css));

/* ---------- ۶) جدول‌ها: کارت در موبایل، جدول کامل در دسکتاپ ---------- */
check('جدول‌ها در موبایل به کارت تبدیل می‌شوند', /table\.tbl thead \{ display: none; \}/.test(css));
check('هر سلول کارت، برچسب ستون را از data-label می‌گیرد',
  css.includes("content: attr(data-label)"));
check('جدول در دسکتاپ اسکرول افقی کنترل‌شده دارد', /\.table-wrap \{ overflow-x: auto;/.test(css));

/* ---------- ۷) هدف لمسی و خوانایی ---------- */
check('ردیف‌های چک‌باکس حداقل ۴۴px ارتفاع دارند', /\.check \{ min-height: 44px;/.test(css));
check('چک‌باکس‌ها در موبایل ۲۰px و رنگ‌دار هستند', /input\[type='checkbox'\], input\[type='radio'\] \{ width: 20px; height: 20px; accent-color: var\(--gold\)/.test(css));
check('برچسب‌های ریز داشبورد بزرگ‌تر شده‌اند', /\.alert-group \{ font-size: 11px; \}/.test(css));
check('فونت ورودی‌ها در موبایل ۱۶px است (بدون زوم iOS)', /\.inp, \.sel, textarea\.inp[\s\S]*?font-size: 16px;/.test(css));

/* ---------- ۸) فیلتر بازه در موبایل ---------- */
check('ورودی‌های تاریخ کلاس مشترک دارند (نه عرض درون‌خطی)',
  components.includes('class="inp range-date"') && dashboard.includes('class="inp range-date"'));
check('تاریخ‌ها در موبایل کنار هم و با ارتفاع لمسی می‌آیند',
  /\.row > \.inp\[data-jdate\], \.range-date \{ flex: 1 1 120px; min-width: 110px; width: auto; min-height: 42px; \}/.test(css));

/* ---------- ۹) نمودارها: متناسب با عرض صفحه ---------- */
check('نمودارها عرض بوم را از اندازهٔ صفحه می‌گیرند', charts.includes('function chartW(') && /const W = chartW\(640\);/.test(charts));
check("برچسب محور عمودی در RTL داخل ناحیهٔ برچسب می‌ماند", /x="\$\{W - pad\.right \+ 4\}"/.test(charts) && charts.includes("const AXIS_FS"));
check('تعداد برچسب‌های محور افقی در موبایل کم می‌شود', charts.includes('W < 420 ? 4 : 8'));
check('مقدار وسط دونات در موبایل کوچک‌تر می‌شود', /font-size="\$\{String\(centerValue\)\.length > 9 \? 12 : 17\}"/.test(charts));

/* ---------- ۱۰) مودال و PWA ---------- */
check('مودال در موبایل شیت پایین با ارتفاع امن است',
  /\.modal-card \{[\s\S]*?width: 100%; max-height: 92vh;/.test(css));
check('پاورقی مودال جای safe-area دارد', /\.modal-foot \{ padding-bottom: calc\(13px \+ env\(safe-area-inset-bottom\)\); \}/.test(css));
check('کیبورد عددی برای فیلدهای تاریخ در موبایل تنظیم می‌شود',
  components.includes("input[data-jdate]:not([inputmode])") && components.includes("setAttribute('inputmode', 'numeric')"));
check('انتخاب‌گر جست‌وجوپذیر کیبورد search دارد', /inputmode="search"/.test(components));
check('manifest و theme-color در سند هستند',
  /rel="manifest"/.test(html) && /name="theme-color"/.test(html) && /viewport-fit=cover/.test(html));

/* ---------- ۱۱) تم‌ها نباید چیدمان را بشکنند ---------- */
check('تم‌ها هیچ عرض ثابت صفحه‌ای تحمیل نمی‌کنند',
  !/\[data-theme='[a-z-]+'\][^{}]*(main|\.shell|\.view|\.grid|\.modal-card|\.sidebar)[^{}]*\{[^}]*width: \d{3,}px/.test(css));
check('کاهش حرکت در همهٔ ترنزیشن‌های جدید رعایت شده',
  /@media \(prefers-reduced-motion: reduce\)/.test(css));

/* ---------- گزارش ---------- */
console.log('\n' + results.join('\n'));
console.log(`\n${results.length - failed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
