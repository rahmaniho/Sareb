/* ============================================================
   CHAW COFFEE — بازرسی راست‌به‌چپ، منوی راست و موبایل‌فرندلی
   این تست استاتیک تضمین می‌کند شکننده‌های چیدمان به‌صورت فیزیکی
   (left/right) نوشته نشوند و هماهنگی تم‌ها بین CSS و JS حفظ شود.
   اجرا: npm run test:rtl
   ============================================================ */

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

const css = read('css/app.css');
const html = read('index.html');
const themeJs = read('js/ui/theme.js');

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) results.push(`✓ ${name}`);
  else { failed += 1; results.push(`✗ ${name}${detail ? `\n    → ${detail}` : ''}`); }
}

/* ---------- ۱) سند: راست‌به‌چپ و فارسی ---------- */
check('<html> جهت راست‌به‌چپ دارد', /<html[^>]*dir="rtl"/.test(html), 'dir="rtl" یافت نشد');
check('<html> زبان فارسی دارد', /<html[^>]*lang="fa"/.test(html), 'lang="fa" یافت نشد');
check('viewport موبایل با safe-area', /viewport[^>]*width=device-width/.test(html) && /viewport-fit=cover/.test(html));
check('پوستهٔ منوی راست در سند وجود دارد', /id="sidebar"/.test(html) && /id="mobileNav"/.test(html));
check('کشو دکمهٔ بستن و لایهٔ تاریک دارد', /id="sideClose"/.test(html) && /id="sideOverlay"/.test(html));
check('دکمهٔ جست‌وجوی موبایل در هدر هست', /id="searchBtn"/.test(html));

/* ---------- ۲) چیدمان منو در سمت راست (منطقی، نه فیزیکی) ---------- */
const sidebarBlock = (css.match(/\.sidebar \{[\s\S]*?\}/) || [''])[0];
// در RTL لبهٔ راست = inline-start؛ استفاده از inline-end منو را اشتباهاً به چپ می‌برد
check('سایدبار با inset-inline-start به لبهٔ راست چسبیده', /inset-inline-start:\s*0/.test(sidebarBlock), sidebarBlock.slice(0, 120));
check('سایدبار هرگز با inset-inline-end (لبهٔ چپ در RTL) بسته نمی‌شود', !/inset-inline-end:\s*0/.test(sidebarBlock));
check('پوسته با margin-inline-start جای منو را باز می‌کند', /\.shell \{[\s\S]*?margin-inline-start:\s*var\(--sidebar-w\)/.test(css));
check('حالت جمع‌شدهٔ منو هم سمت درست را نگه می‌دارد', /body\.side-collapsed \.shell \{ margin-inline-start: var\(--sidebar-w-collapsed\)/.test(css));
check('کشو در RTL به راست (مقدار مثبت) پنهان می‌شود', /transform:\s*translateX\(105%\)/.test(css) && !/\[dir='rtl'\] \.sidebar \{ transform: translateX\(-/.test(css));

/* ---------- ۳) ممنوعیت ویژگی‌های فیزیکی در CSS ---------- */
const physical = [
  { re: /(?:^|[^-])(?:margin|padding|border)-(?:left|right)\s*:/, label: 'margin/padding/border-left|right' },
  { re: /text-align:\s*(?:left|right)/, label: 'text-align: left|right' },
];
const lines = css.split('\n');
const violations = [];
lines.forEach((line, i) => {
  if (/translateX\(|--pv-|background-position|box-shadow/.test(line)) return;
  for (const p of physical) if (p.re.test(line)) violations.push(`خط ${i + 1}: ${p.label} → ${line.trim().slice(0, 80)}`);
  // left:/right: تنها در قالب‌های فیزیکی مجاز (اسلایدر/پیش‌نمایش) — فعلاً هیچ‌کدام مجاز نیست
  if (/(?:^|[;{\s])(?:left|right)\s*:/.test(line) && !/translateX|--pv-/.test(line)) {
    violations.push(`خط ${i + 1}: left/right فیزیکی → ${line.trim().slice(0, 80)}`);
  }
});
check('هیچ ویژگی فیزیکی left/right در CSS نیست', violations.length === 0, violations.slice(0, 6).join('\n    '));

/* ---------- ۴) موبایل‌فرندلی بودن ---------- */
check('نوار پایین موبایل تعریف شده است', /\.mobile-nav\s*\{/.test(css));
check('نوار پایین فقط در عرض ≤۹۰۰px نمایش داده می‌شود', /@media \(max-width: 900px\)[\s\S]{0,8000}?\.mobile-nav \{[\s\S]{0,200}?display: flex/.test(css));
check('کشو فقط در عرض ≤۹۰۰px باز می‌شود', /@media \(max-width: 900px\)[\s\S]{0,4000}?body\.side-open \.sidebar/.test(css));
check('فاصلهٔ ایمن پایین صفحه (safe-area) رعایت شده', (css.match(/env\(safe-area-inset-bottom\)/g) || []).length >= 3);
check('ورودی‌ها در موبایل ۱۶px هستند (ضد زوم iOS)', /@media \(max-width: 900px\)[\s\S]{0,6000}?font-size: 16px/.test(css));
check('هدف لمس دکمه‌ها در موبایل ≥۴۲px است', /@media \(max-width: 900px\)[\s\S]{0,3000}?\.btn \{ min-height: 42px/.test(css));
check('جدول‌ها در موبایل کارتی می‌شوند', /table\.tbl td::before/.test(css));
check('مودال در موبایل شیت پایین است', /\.modal-overlay \{ padding: 0; align-items: flex-end; \}/.test(css));
check('سرریز افقی صفحه مهار شده', /body \{[\s\S]{0,400}?overflow-x: hidden/.test(css));
check('تصاویر و نمودارها از عرض بیشتر نمی‌شوند', /img, svg, canvas, video \{ max-width: 100%/.test(css));
check('حالت لمسی، افکت‌های hover را خنثی می‌کند', /@media \(hover: none\)/.test(css));

/* ---------- ۵) تم‌های برنامه: هماهنگی JS و CSS ---------- */
const ids = [...themeJs.matchAll(/\{\s*id:\s*'([a-z-]+)'/g)].map((m) => m[1]);
check('در JS دوازده تم تعریف شده است', ids.length === 12, ids.join(','));
check('تم‌های پایهٔ روشن و تیره در فهرست هستند', ids.includes('light') && ids.includes('dark'), ids.join(','));
check('تم سفید اپل فقط روشن است', /id: 'apple-white'[^}]*scheme: 'light'/.test(themeJs));
check('تم کریستالی سه‌بعدی روشن و در فهرست تم‌هاست', /id: 'apple-crystal-glass'[^}]*label: '[^']+'[^}]*scheme: 'light'/.test(themeJs));
const missingCss = ids.filter((id) => !new RegExp(`\\[data-theme='${id}'\\]`).test(css));
check('برای هر تم، بلوک CSS وجود دارد', missingCss.length === 0, missingCss.join(','));
const previews = ids.filter((id) => !new RegExp(`\\[data-preview='${id}'\\]`).test(css));
check('برای هر تم، پیش‌نمایش گالری رنگ دارد', previews.length === 0, previews.join(','));
check('طرح رنگ (روشن/تیره) با data-scheme مدیریت می‌شود', /html\[data-scheme='dark'\]/.test(css) && /dataset\.scheme/.test(themeJs));
const withoutSchemeAlias = css.replace(/^\s*\[data-theme='(?:light|dark)'\] \{ color-scheme: .*\}$/gm, '');
check('همهٔ قواعد ظاهری بر اساس data-scheme نوشته شده‌اند', !/\[data-theme='dark'\]/.test(withoutSchemeAlias), 'قاعدهٔ وابسته به نام تم باقی مانده');
check('رنگ نوار مرورگر (theme-color) برای هر تم تعریف شده', ids.every((id) => new RegExp(`id: '${id}'[^}]*meta: '#[0-9A-Fa-f]{6}'`).test(themeJs)));
check('محافظت از تم نامعتبر وجود دارد', /isTheme\(theme\) \? theme : DEFAULT_THEME/.test(themeJs));
// نقشهٔ تم پیش از رندر (index.html) باید با theme.js یکی باشد
const schemeBlock = (html.match(/var SCHEME = \{([\s\S]*?)\};/) || ['', ''])[1];
const schemeMap = [...schemeBlock.matchAll(/'?([a-z-]+)'?\s*:\s*'(light|dark)'/g)].map((m) => [m[1], m[2]]);
const jsPairs = [...themeJs.matchAll(/id: '([a-z-]+)'[^}]*scheme: '(light|dark)'/g)].map((m) => [m[1], m[2]]);
const missingScheme = jsPairs.filter(([id, scheme]) => !schemeMap.some(([i2, s2]) => i2 === id && s2 === scheme));
check('نقشهٔ تم در index.html با theme.js هماهنگ است', missingScheme.length === 0 && schemeMap.length === jsPairs.length,
  missingScheme.map((x) => x.join(':')).join(','));

const metaBlock = (html.match(/var META = \{([\s\S]*?)\};/) || ['', ''])[1];
const metaMap = [...metaBlock.matchAll(/'?([a-z-]+)'?\s*:\s*'(#[0-9A-Fa-f]{6})'/g)].map((m) => [m[1], m[2].toUpperCase()]);
const jsMeta = [...themeJs.matchAll(/id: '([a-z-]+)'[^}]*meta: '(#[0-9A-Fa-f]{6})'/g)].map((m) => [m[1], m[2].toUpperCase()]);
const missingMeta = jsMeta.filter(([id, meta]) => !metaMap.some(([i2, m2]) => i2 === id && m2 === meta));
check('رنگ نوار مرورگر در index.html با theme.js هماهنگ است', missingMeta.length === 0,
  missingMeta.map((x) => x.join(':')).join(','));

/* ---------- گزارش ---------- */
console.log('\n' + results.join('\n'));
console.log(`\n${results.length - failed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
