/* ============================================================
   CHAW COFFEE — سامانه تم‌های برنامه
   تنها منبع حقیقت برای فهرست تم‌ها، طرح رنگ (روشن/تیره) و اعمال آن‌ها
   قالب: { id, label, sub, scheme, meta, swatches[] }
   ============================================================ */

import { icon } from './components.js';

export const THEMES = [
  {
    id: 'light', label: 'کرم کلاسیک', sub: 'روشن · اسپرسو و کرم', scheme: 'light', meta: '#F8F6F1',
    swatches: ['#F8F6F1', '#F3EBDD', '#3B241B', '#C69B52'],
  },
  {
    id: 'dark', label: 'شبانه اسپرسو', sub: 'تیره · مناسب کار طولانی', scheme: 'dark', meta: '#16100D',
    swatches: ['#16100D', '#2B1E18', '#F3EBDD', '#D2AA64'],
  },
  {
    id: 'latte', label: 'لاته', sub: 'روشن · شیری و کاراملی', scheme: 'light', meta: '#FDF9F3',
    swatches: ['#FDF9F3', '#F6EBDA', '#3B241B', '#B9814A'],
  },
  {
    id: 'gold', label: 'قهوه طلایی', sub: 'روشن · طلایی پررنگ', scheme: 'light', meta: '#FAF4E6',
    swatches: ['#FAF4E6', '#F2E3C4', '#2A1A11', '#C08A2E'],
  },
  {
    id: 'mocha', label: 'موکا', sub: 'تیره · کاکائویی گرم', scheme: 'dark', meta: '#1A1110',
    swatches: ['#1A1110', '#311F1B', '#F6EAE0', '#D9A566'],
  },
  {
    id: 'cold-brew', label: 'کلد برو', sub: 'روشن · خنک و آرام', scheme: 'light', meta: '#F1F4F6',
    swatches: ['#F1F4F6', '#E7EDF1', '#17303A', '#3E7C86'],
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
