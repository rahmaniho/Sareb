/* ============================================================
   CHAW COFFEE — قرارداد طراحی تم «Apple Crystal Glass — 3D Neumorphism»
   تم شیشه‌ای کریستالی نباید فقط «رنگ عوض‌شده» باشد؛ این تست تضمین می‌کند
   زبان طراحی (شیشه، بلور، نئومورفیسم، عمق، نور لبه) واقعاً در CSS هست و
   هیچ‌کدام از محافظت‌ها (سقوط بدون backdrop-filter، چاپ، کاهش حرکت) جا نیفتاده.
   اجرا: npm run test:glass
   ============================================================ */

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(resolve(root, 'css/app.css'), 'utf8');
const themeJs = readFileSync(resolve(root, 'js/ui/theme.js'), 'utf8');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const settingsJs = readFileSync(resolve(root, 'js/pages/settings.js'), 'utf8');

const T = 'apple-crystal-glass';
const q = `\\[data-theme='${T}'\\]`;

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) results.push(`✓ ${name}`);
  else { failed += 1; results.push(`✗ ${name}${detail ? `\n    → ${String(detail).slice(0, 400)}` : ''}`); }
}
/** بدنهٔ همهٔ قواعد این تم (برای جست‌وجوی ویژگی‌ها) */
const themeCss = [...css.matchAll(new RegExp(`${q}[^{]*\\{([\\s\\S]*?)\\}`, 'g'))].map((m) => m[1]).join('\n');
const tokenBlock = (css.match(new RegExp(`${q}\\s*\\{([\\s\\S]*?)\\}`)) || [, ''])[1];

/* ---------- ۱) ثبت در موتور تم ---------- */
check('تم در فهرست تم‌ها با شناسهٔ apple-crystal-glass ثبت شده',
  new RegExp(`id: '${T}'[^}]*scheme: 'light'[^}]*meta: '#DCE9FA'`).test(themeJs));
check('نام فارسی و توضیح فارسی دارد',
  /id: 'apple-crystal-glass'[^}]*label: 'شیشه‌ای کریستالی سه‌بعدی'[^}]*sub: '[^']*سه‌بعدی'/.test(themeJs));
check('حداقل چهار رنگ نمونه (swatches) برای کارت گالری دارد',
  (themeJs.match(/id: 'apple-crystal-glass'[\s\S]*?swatches: \[([^\]]*)\]/) || [, ''])[1].split(',').length >= 4);
check('نقشهٔ پیش از رندر index.html تم را می‌شناسد (طرح + رنگ مرورگر)',
  /'apple-crystal-glass': 'light'/.test(html) && /'apple-crystal-glass': '#DCE9FA'/.test(html));
check('پیش‌نمایش اختصاصی کارت تم در CSS تعریف شده', /\[data-preview='apple-crystal-glass'\]/.test(css));
check('گالری تنظیمات از فهرست تم‌ها کارت می‌سازد (بدون فهرست دستی)', /THEMES\.filter\(\(t\) => t\.scheme === 'light'\)/.test(settingsJs));

/* ---------- ۲) بلوک توکن و سیستم شیشه ---------- */
const tokenVars = ['--glass-bg', '--glass-bg-strong', '--glass-bg-soft', '--glass-border', '--glass-blur', '--glass-shadow'];
check('توکن‌های سیستم شیشه در بلوک تم تعریف شده‌اند', tokenVars.every((v) => tokenBlock.includes(`${v}:`)), tokenVars.filter((v) => !tokenBlock.includes(`${v}:`)).join(','));
check('پس‌زمینهٔ کریستالی آبی (Crystal Blue) در توکن‌هاست', /--bg:\s*#DCE9FA/.test(tokenBlock));
check('آبی اپل لهجهٔ اصلی و بنفش نرم لهجهٔ دوم است',
  /--gold:\s*#1E63B4/.test(tokenBlock) && /--apple-blue:\s*#2679DB/.test(tokenBlock) && themeCss.includes('#9A83ED'));
check('پالت کامل طراحی (آبی، بنفش، صورتی، فیروزه‌ای، نعنا) به‌عنوان متغیر تعریف شده',
  ['--crystal-blue: #DCE9FA', '--apple-blue: #2679DB', '--soft-violet: #9A83ED',
    '--crystal-pink: #E6A7D0', '--aqua: #58C9D8', '--mint: #67CDA5'].every((v) => tokenBlock.includes(v)));
check('پالت در نمودارها هم استفاده می‌شود',
  ['#9A83ED', '#58C9D8', '#E6A7D0'].every((c) => themeCss.includes(c) || tokenBlock.includes(c)));
check('شعاع و سایهٔ اختصاصی تم تعریف شده', /--radius:\s*20px/.test(tokenBlock) && /--shadow-lg:/.test(tokenBlock));

/* ---------- ۳) پس‌زمینهٔ چندلایه ---------- */
check('پس‌زمینه چند گرادیان (هالهٔ بنفش/فیروزه‌ای/صورتی) دارد',
  new RegExp(`${q} body \\{[^}]*radial-gradient[^}]*radial-gradient[^}]*linear-gradient`).test(css));

/* ---------- ۴) شیشه در همهٔ سطوح ---------- */
const blurSelectors = [
  ['کارت‌ها', `${q} \\.card`],
  ['سایدبار', `${q} \\.sidebar`],
  ['هدر', `${q} \\.topbar`],
  ['مودال', `${q} \\.modal-card`],
  ['جداول', `${q} \\.table-wrap`],
  ['نوار پایین موبایل', `${q} \\.mobile-nav`],
];
const noBlur = blurSelectors.filter(([, sel]) => !new RegExp(`${sel}[^{]*\\{[^}]*backdrop-filter`).test(css)).map(([n]) => n);
check('همهٔ سطوح اصلی blur و شیشهٔ واقعی دارند (با پیشوند webkit)', noBlur.length === 0, noBlur.join(','));
check('پیشوند -webkit-backdrop-filter برای سافاری استفاده شده', /-webkit-backdrop-filter:\s*blur/.test(themeCss));
check('شفافیت واقعی: پس‌زمینه‌های rgba با آلفا زیر ۱', /background:\s*linear-gradient\([^)]*rgba\(255, 255, 255, 0\.[4-8]/.test(themeCss));

/* ---------- ۵) نئومورفیسم سه‌بعدی ---------- */
check('کارت‌ها برجسته‌اند (سایهٔ شیشه + هایلایت داخلی)',
  new RegExp(`${q} \\.card \\{[^}]*box-shadow: var\\(--glass-shadow\\)`).test(css)
  && /--glass-shadow: 0 12px 32px rgba\(47, 75, 125, 0\.12\), inset 0 1px 1px rgba\(255, 255, 255, 0\.9\)/.test(tokenBlock));
check('ورودی‌ها فرورفته‌اند (inset glass)', new RegExp(`${q} \\.inp[^{]*\\{[^}]*inset 0 2px`).test(css));
check('حلقهٔ فوکوس آبی برای فیلدها هست', new RegExp(`${q} \\.inp:focus[^{]*\\{[^}]*rgba\\(38, 121, 219`).test(css));
check('دکمه‌ها سه‌بعدی‌اند: برجستگی در hover و فشردگی در active',
  new RegExp(`${q} \\.btn:hover \\{[^}]*translateY\\(-1px\\)`).test(css) && new RegExp(`${q} \\.btn:active \\{[^}]*scale\\(0\\.99\\)`).test(css));
check('دکمهٔ اصلی گرادیان آبی اپل دارد', new RegExp(`${q} \\.btn-primary \\{[^}]*linear-gradient\\(150deg, #2E79D6, #1B5AA6\\)`).test(css));

/* ---------- ۶) سایدبار، ناوبری و آیکون‌ها ---------- */
check('آیتم فعال منو پنل شیشه‌ای روشن‌تر با هایلایت داخلی است',
  new RegExp(`${q} \\.nav-link\\.active \\{[^}]*inset 0 1px 1px`).test(css));
check('آیتم‌های منو در hover کمی برجسته می‌شوند', new RegExp(`${q} \\.nav-link:hover[^{]*\\{[^}]*translateY\\(-1px\\)`).test(css));
check('آیکون‌های آماری گرادیان براق + سایهٔ درونی دارند',
  new RegExp(`${q} \\.kpi-ico[^{]*\\{[^}]*inset 0 -3px 6px`).test(css));
check('حداقل چهار تن رنگی متفاوت برای آیکون/کارت‌ها تعریف شده',
  (css.match(new RegExp(`${q} \\.kpi\\[data-tone='[a-z]+'\\]`, 'g')) || []).length >= 4);

/* ---------- ۷) جدول، مودال، چیپ ---------- */
check('هدر جدول شیشه‌ای است', new RegExp(`${q} table\\.tbl th \\{[^}]*linear-gradient`).test(css));
check('ردیف‌های جدول hover ملایم دارند', new RegExp(`${q} table\\.tbl tbody tr:hover \\{[^}]*rgba\\(255, 255, 255`).test(css));
check('مودال پنل شیشه‌ای شناور است (پردهٔ بلور + سایهٔ عمیق)', new RegExp(`${q} \\.modal-overlay \\{[^}]*backdrop-filter`).test(css) && new RegExp(`${q} \\.modal-card \\{[^}]*0 34px 84px`).test(css));
check('چیپ/تب‌های فعال گرادیان آبی دارند', new RegExp(`${q} \\.chip\\.active \\{[^}]*linear-gradient`).test(css));
check('هیرو داشبورد به شیشهٔ آبی-بنفش تبدیل شده', new RegExp(`${q} \\.hero \\{[^}]*rgba\\(154, 131, 237`).test(css));

/* ---------- ۸) محافظت‌ها ---------- */
check('بدون backdrop-filter، شیشهٔ مات جایگزین می‌شود (با احترام به -webkit)',
  new RegExp(`@supports not \\(backdrop-filter: blur\\(1px\\)\\) \\{[\\s\\S]{0,120}@supports not \\(-webkit-backdrop-filter: blur\\(1px\\)\\) \\{[\\s\\S]{0,400}${q} \\.card`).test(css));
check('در prefers-reduced-motion حرکت‌ها خاموش می‌شوند', new RegExp(`@media \\(prefers-reduced-motion: reduce\\) \\{[\\s\\S]{0,600}${q} \\.card:hover`).test(css));
check('در چاپ، شیشه و شفافیت حذف و کاغذ سفید می‌شود',
  new RegExp(`@media print \\{[\\s\\S]{0,900}${q} body \\{ background: #FFFFFF !important`).test(css)
  && new RegExp(`${q} \\.card,[\\s\\S]{0,1200}backdrop-filter: none !important`).test(css));
check('در موبایل نوار پایین و کشو شیشه‌ای می‌مانند', new RegExp(`@media screen and \\(max-width: 900px\\)[\\s\\S]{0,900}${q} \\.mobile-nav`).test(css));
check('تم‌های دیگر دست‌نخورده‌اند (۱۲ تم، ۱۱ تم قبلی موجود)',
  ['light', 'dark', 'glass-green', 'bento-grid', 'minimal', 'classic', 'neumorphism', 'apple-white', 'dark-premium', 'swiss-modern', 'botanical']
    .every((id) => themeJs.includes(`id: '${id}'`)) && (themeJs.match(/\{\s*id: '/g) || []).length === 12);

console.log('\n' + results.join('\n'));
console.log(`\n${results.length - failed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
