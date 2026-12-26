/* ============================================================
   CHAW COFFEE — سامانه تم‌های برنامه
   تنها منبع حقیقت برای فهرست تم‌ها، طرح رنگ (روشن/تیره) و اعمال آن‌ها
   قالب: { id, label, sub, scheme, meta, swatches[] }
   ============================================================ */

import { icon } from './components.js';

export const THEMES = [
  {
    id: 'light', label: 'کرم کلاسیک', sub: 'روشن · اسپرسو و کرم', scheme: 'light', meta: '#F8F6F1',
    swatches: ['#F8F6F1', '#F3EBDD', '#211713', '#C69B52'],
  },
  {
    id: 'dark', label: 'شبانه اسپرسو', sub: 'تیره · مناسب کار طولانی', scheme: 'dark', meta: '#16100D',
    swatches: ['#16100D', '#2B1E18', '#120C0A', '#D2AA64'],
  },
  {
    id: 'glass-green', label: 'شیشه‌ای سبز', sub: 'تیره · پنل‌های مات و زمردی', scheme: 'dark', meta: '#0A1A12',
    swatches: ['#08160F', '#17331F', '#06120C', '#34D399'],
  },
  {
    id: 'bento-grid', label: 'شبکه‌ای مدرن', sub: 'تیره · کارت‌های درشت بنتو', scheme: 'dark', meta: '#0C1210',
    swatches: ['#0C1210', '#1E2A25', '#0A0F0D', '#4ADE80'],
  },
  {
    id: 'minimal', label: 'مینیمال روشن', sub: 'روشن · خطوط نازک و آرام', scheme: 'light', meta: '#FAFAFA',
    swatches: ['#FAFAFA', '#F1F3F4', '#1F2937', '#111827'],
  },
  {
    id: 'classic', label: 'کلاسیک شرکتی', sub: 'روشن · سرمه‌ای و رسمی', scheme: 'light', meta: '#F2F5F9',
    swatches: ['#F2F5F9', '#E8EEF6', '#12263F', '#2B5AA6'],
  },
  {
    id: 'neumorphism', label: 'نرم و برجسته', sub: 'روشن · نئومورفیسم نرم', scheme: 'light', meta: '#E7E9EC',
    swatches: ['#E7E9EC', '#DFE3E7', '#42566B', '#54677D'],
  },
  {
    id: 'apple-white', label: 'سفید اپل', sub: 'روشن · سفید و شیشه‌ای', scheme: 'light', meta: '#EEF2F9',
    swatches: ['#EEF2F9', '#E9EFF8', '#FFFFFF', '#159B62'],
  },
  {
    id: 'dark-premium', label: 'تیره لوکس', sub: 'تیره · زغال و طلا', scheme: 'dark', meta: '#0A0A0C',
    swatches: ['#0A0A0C', '#1E1E22', '#101013', '#C9A24B'],
  },
  {
    id: 'swiss-modern', label: 'سوئیسی مدرن', sub: 'روشن · هندسی و تیزگوشه', scheme: 'light', meta: '#FFFFFF',
    swatches: ['#FFFFFF', '#F2F2F2', '#000000', '#111111'],
  },
  {
    id: 'botanical', label: 'طبیعت سبز', sub: 'روشن · مریم‌گلی و خاکی', scheme: 'light', meta: '#F3F5EE',
    swatches: ['#F3F5EE', '#E7EDDB', '#2F4A3E', '#52796F'],
  },
  {
    id: 'apple-crystal-glass', label: 'شیشه‌ای کریستالی سه‌بعدی', sub: 'روشن · Premium Glass، نئومورفیسم سه‌بعدی', scheme: 'light', meta: '#DCE9FA',
    swatches: ['#DCE9FA', '#F8FBFF', '#2679DB', '#9A83ED'],
  },
];

export const THEME_IDS = THEMES.map((t) => t.id);
export const DEFAULT_THEME = 'light';

export const isTheme = (id) => THEME_IDS.includes(id);
export const themeInfo = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

/** تم فعال روی <html> */
export function currentTheme() {
  const t = document.documentElement.dataset.theme;
  return isTheme(t) ? t : DEFAULT_THEME;
}

/** تم بعدی برای جابه‌جایی بین خانوادهٔ روشن و تیره */
export function oppositeSchemeTheme(id = currentTheme()) {
  const scheme = themeInfo(id).scheme;
  if (scheme === 'dark') return 'light';
  return 'dark';
}

/**
 * اعمال تم: نام تم (رنگ‌ها) + طرح (روشن/تیره) + رنگ نوار مرورگر + آیکون دکمه
 * تغییر فقط از طریق همین تابع انجام می‌شود تا همهٔ نقاط هم‌زمان هماهنگ بمانند.
 */
export function applyTheme(theme, { persist = true } = {}) {
  const t = isTheme(theme) ? theme : DEFAULT_THEME;
  const info = themeInfo(t);
  const root = document.documentElement;
  root.dataset.theme = t;
  root.dataset.scheme = info.scheme;
  root.style.colorScheme = info.scheme;

  const meta = document.getElementById('metaThemeColor');
  if (meta) meta.setAttribute('content', info.meta);

  const btn = document.getElementById('themeBtn');
  if (btn) {
    btn.innerHTML = icon(info.scheme === 'dark' ? 'sun' : 'moon', 17);
    btn.setAttribute('aria-label', `تم فعلی: ${info.label} — تغییر تم`);
    btn.title = `${info.label} (${info.scheme === 'dark' ? 'تیره' : 'روشن'})`;
  }

  if (persist) {
    try { localStorage.setItem('chaw-theme', t); } catch { /* ignore */ }
  }
  document.dispatchEvent(new CustomEvent('themechange', { detail: { theme: t, scheme: info.scheme, label: info.label } }));
  return t;
}
