/* ============================================================
   CHAW COFFEE — ابزارهای عمومی
   ارقام فارسی، اعداد و مبالغ، شناسه، تاریخ، متن و کمکی‌ها
   ============================================================ */

const FA = '۰۱۲۳۴۵۶۷۸۹';
const AR = '٠١٢٣٤٥٦٧٨٩';

/** ارقام لاتین → فارسی */
export function toFa(v) {
  return String(v ?? '').replace(/[0-9]/g, (d) => FA[+d]).replace(/[٠-٩]/g, (d) => FA[AR.indexOf(d)]);
}

/** ارقام فارسی/عربی → لاتین */
export function toEn(v) {
  return String(v ?? '')
    .replace(/[۰-۹]/g, (d) => String(FA.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)));
}

/** عدد از ورودی کاربر (پشتیبانی از ارقام فارسی و جداکننده‌ها) */
export function num(v, fallback = 0) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  if (v == null || v === '') return fallback;
  const s = toEn(v).replace(/[,٬\s\u00a0]/g, '').replace(/٫/g, '.').replace(/−/g, '-');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : fallback;
}

/** گرد کردن به تومان (عدد صحیح) */
export function toman(n) {
  return Math.round(num(n, 0));
}

/** درصد ایمن */
export function pct(part, whole) {
  const w = num(whole, 0);
  if (!w) return 0;
  return (num(part, 0) / w) * 100;
}

export const round2 = (n) => Math.round(num(n) * 100) / 100;

/** قالب‌بندی عدد با جداکننده سه‌رقمی و ارقام فارسی */
export function fmt(n, digits = 0) {
  const v = num(n, 0);
  const neg = v < 0;
  const abs = Math.abs(v);
  const s = abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (neg ? '−' : '') + toFa(s);
}

/** مبلغ تومان با ارقام فارسی */
export function money(n) {
  return fmt(Math.round(num(n, 0)));
}

/** مبلغ با واحد */
export function moneyT(n) {
  return money(n) + ' تومان';
}

/** مقدار کالا (تا سه رقم اعشار، بدون صفر انتهایی) */
export function qty(n) {
  const v = num(n, 0);
  const fixed = round2(v);
  const digits = Number.isInteger(fixed) ? 0 : String(fixed).split('.')[1].length;
  return fmt(fixed, digits);
}

/** درصد با یک رقم اعشار */
export function fmtPct(n) {
  return toFa((Math.round(num(n) * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 })) + '٪';
}

/** قالب‌بندی زنده ورودی مبلغ */
export function formatMoneyInput(v) {
  let s = toEn(v).replace(/[,٬\s\u00a0]/g, '').replace(/٫/g, '.');
  if (s === '' || s === '-') return s;
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  const [i, d] = s.split('.');
  const int = (i || '').replace(/\D/g, '');
  return (neg ? '−' : '') + toFa(int ? (+int).toLocaleString('en-US') : '') + (d != null ? '٫' + toFa(d.replace(/\D/g, '')) : '');
}

/** شناسه یکتا */
export function uid(prefix = 'id') {
  const rnd = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

/** شناسه امن برای داده‌های نمونه */
export function hashId(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** نرمال‌سازی متن برای جست‌وجو */
export function normalize(s) {
  return toEn(s ?? '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim().toLowerCase();
}

export const sum = (arr, pick = (x) => x) => (arr || []).reduce((s, x) => s + num(pick(x), 0), 0);
export const groupBy = (arr, key) => {
  const out = {};
  for (const it of arr || []) {
    const k = typeof key === 'function' ? key(it) : it[key];
    (out[k] ||= []).push(it);
  }
  return out;
};
export const sortBy = (arr, pick, dir = 1) => [...(arr || [])].sort((a, b) => {
  const x = pick(a), y = pick(b);
  if (typeof x === 'string' || typeof y === 'string') return String(x ?? '').localeCompare(String(y ?? ''), 'fa') * dir;
  return ((x ?? 0) - (y ?? 0)) * dir;
});
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const unique = (arr) => [...new Set(arr)];

/* ---------- تاریخ (ذخیره: ISO میلادی YYYY-MM-DD) ---------- */
export function dateISO(d = new Date()) {
  const t = d instanceof Date ? d : new Date(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`;
}
export function todayISO() {
  return dateISO(new Date());
}
export function addDays(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return dateISO(dt);
}
export function diffDays(a, b) {
  const pa = String(a).split('-').map(Number);
  const pb = String(b).split('-').map(Number);
  const da = Date.UTC(pa[0], pa[1] - 1, pa[2]);
  const db = Date.UTC(pb[0], pb[1] - 1, pb[2]);
  return Math.round((db - da) / 86400000);
}
export function inRange(iso, from, to) {
  const v = String(iso || '');
  if (from && v < from) return false;
  if (to && v > to) return false;
  return true;
}
export function nowStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${dateISO(d)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
export const monthKey = (iso) => String(iso || '').slice(0, 7);
export const yearKey = (iso) => String(iso || '').slice(0, 4);

/* ---------- دانلود فایل ---------- */
export function download(filename, content, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** CSV با BOM برای اکسل فارسی */
export function toCSV(rows) {
  const cell = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/** خطای تجاری با پیام فارسی */
export class BizError extends Error {
  constructor(message, code = 'BIZ') {
    super(message);
    this.name = 'BizError';
    this.code = code;
  }
}

export function assert(cond, message) {
  if (!cond) throw new BizError(message);
}

/** پیمایش ماه‌های شمسی بین دو تاریخ ISO → آرایه کلید «۱۴۰۵-۰۹» */
export function jalaliMonthsBetween(fromISO, toISO, jalaliFns) {
  const out = [];
  if (!fromISO || !toISO) return out;
  const { toJalaali } = jalaliFns;
  const start = toJalaali(...fromISO.split('-').map(Number));
  const end = toJalaali(...toISO.split('-').map(Number));
  let { jy, jm } = start;
  const keys = [];
  for (let guard = 0; guard < 240; guard += 1) {
    keys.push(`${jy}-${String(jm).padStart(2, '0')}`);
    if (jy === end.jy && jm === end.jm) break;
    jm += 1;
    if (jm > 12) { jm = 1; jy += 1; }
  }
  return keys;
}
