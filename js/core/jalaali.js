/* ============================================================
   تقویم شمسی — الگوریتم Borkowski (هم‌خانواده jalaali-js، MIT)
   + کمک‌کننده‌های بازه (امروز، ماه جاری، هفته جاری، سه/شش ماه)
   قرارداد پروژه: تاریخ‌ها به‌صورت ISO میلادی «YYYY-MM-DD» ذخیره می‌شوند
   و در رابط کاربری شمسی نمایش داده می‌شوند.
   ============================================================ */

import { toFa, toEn, dateISO, num } from './utils.js';

const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
const div = (a, b) => ~~(a / b);
const mod = (a, b) => a - ~~(a / b) * b;

export const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
export const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

function jalCal(jy) {
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jump = 0;
  for (let i = 1; i < BREAKS.length; i += 1) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  const n = jy - jp;
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march: 20 + leapJ - leapG };
}

function g2d(gy, gm, gd) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn) {
  let j = 4 * jdn + 139361631;
  j += div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  return { gy: div(j, 1461) - 100100 + div(8 - gm, 6), gm, gd };
}

function j2d(jy, jm, jd) {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  let k = jdn - g2d(r.gy, 3, r.march);
  if (k >= 0) {
    if (k <= 185) return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (jalCal(jy).leap === 1) k += 1;
  }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export function isLeapJalaali(jy) {
  return jalCal(jy).leap === 0;
}
export function jMonthLength(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isLeapJalaali(jy) ? 30 : 29;
}
export function toJalaali(gy, gm, gd) {
  if (typeof gy === 'string') {
    const [a, b, c] = gy.split('-').map(Number);
    return d2j(g2d(a, b, c));
  }
  if (gy instanceof Date) return d2j(g2d(gy.getFullYear(), gy.getMonth() + 1, gy.getDate()));
  return d2j(g2d(gy, gm, gd));
}
export function toGregorian(jy, jm, jd) {
  return d2g(j2d(jy, jm, jd));
}
export function isValidJalaali(jy, jm, jd) {
  return jy >= 1300 && jy <= 1500 && jm >= 1 && jm <= 12 && jd >= 1 && jd <= jMonthLength(jy, jm);
}

/** ISO میلادی → {jy,jm,jd} */
export function isoToJalali(iso) {
  if (!iso) return { jy: 0, jm: 0, jd: 0 };
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return { jy: 0, jm: 0, jd: 0 };
  return toJalaali(y, m, d);
}
/** {jy,jm,jd} → ISO میلادی */
export function jalaliToISO(jy, jm, jd) {
  const g = toGregorian(num(jy), num(jm), num(jd));
  const p = (n) => String(n).padStart(2, '0');
  return `${g.gy}-${p(g.gm)}-${p(g.gd)}`;
}
/** تاریخ شمسی کوتاه: ۱۴۰۵/۰۹/۰۴ */
export function jDate(iso, faDigits = true) {
  if (!iso) return '—';
  const { jy, jm, jd } = isoToJalali(iso);
  if (!jy) return '—';
  const s = `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
  return faDigits ? toFa(s) : s;
}
/** تاریخ شمسی بلند: ۴ آذر ۱۴۰۵ */
export function jDateLong(iso) {
  if (!iso) return '—';
  const { jy, jm, jd } = isoToJalali(iso);
  return `${toFa(jd)} ${MONTHS[jm - 1]} ${toFa(jy)}`;
}
/** هفته شمسی (شنبه تا جمعه) */
export function jalaliWeek(iso) {
  const { jy, jm, jd } = isoToJalali(iso);
  const dow = new Date(`${iso}T00:00:00`).getDay(); // 0=یکشنبه ... 6=شنبه
  const satOffset = dow === 6 ? 0 : -(dow + 1);
  const startJ = j2d(jy, jm, jd) + satOffset;
  const endJ = startJ + 6;
  const s = d2j(startJ), e = d2j(endJ);
  const mk = (o) => { const g = d2g(j2d(o.jy, o.jm, o.jd)); return `${g.gy}-${String(g.gm).padStart(2, '0')}-${String(g.gd).padStart(2, '0')}`; };
  return { from: mk(s), to: mk(d2j(endJ)) };
}
export function jalaliMonthRange(iso) {
  const { jy, jm } = isoToJalali(iso);
  return { from: jalaliToISO(jy, jm, 1), to: jalaliToISO(jy, jm, jMonthLength(jy, jm)) };
}
export function jalaliYearRange(iso) {
  const { jy } = isoToJalali(iso);
  return { from: jalaliToISO(jy, 1, 1), to: jalaliToISO(jy, 12, jMonthLength(jy, 12)) };
}
/** افزودن ماه/روز روی ISO */
export function addJalaliMonths(iso, months) {
  const { jy, jm, jd } = isoToJalali(iso);
  let m = jm + months, y = jy;
  while (m > 12) { m -= 12; y += 1; }
  while (m < 1) { m += 12; y -= 1; }
  const day = Math.min(jd, jMonthLength(y, m));
  return jalaliToISO(y, m, day);
}

/** برچسب بازه «ماه جاری» و... */
export function presetRange(preset, baseISO = dateISO()) {
  const today = baseISO;
  switch (preset) {
    case 'today': return { from: today, to: today, label: 'امروز' };
    case 'yesterday': {
      const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() - 1);
      const iso = dateISO(d); return { from: iso, to: iso, label: 'دیروز' };
    }
    case 'week': return { ...jalaliWeek(today), label: 'هفته جاری' };
    case 'month': return { ...jalaliMonthRange(today), label: 'ماه جاری' };
    case 'prevMonth': return { ...jalaliMonthRange(addJalaliMonths(today, -1)), label: 'ماه قبل' };
    case 'quarter': return { from: addJalaliMonths(jalaliMonthRange(today).from, -2), to: jalaliMonthRange(today).to, label: 'سه ماه' };
    case 'half': return { from: addJalaliMonths(jalaliMonthRange(today).from, -5), to: jalaliMonthRange(today).to, label: 'شش ماه' };
    case 'year': return { ...jalaliYearRange(today), label: 'سال جاری' };
    default: return { ...jalaliMonthRange(today), label: 'ماه جاری' };
  }
}

/** برچسب ماه شمسی از کلید «۱۴۰۵-۰۹» */
export function jMonthLabel(key) {
  const [y, m] = String(key).split('-').map(Number);
  return `${MONTHS[m - 1]} ${toFa(String(y).slice(-2))}`;
}

/** اعتبارسنجی و تجزیه ورودی تاریخ شمسی «۱۴۰۵/۰۹/۰۴» یا ISO */
export function parseDateInput(value, fallbackISO = dateISO()) {
  const s = toEn(value).trim();
  if (!s) return fallbackISO;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (m) {
    const [jy, jm, jd] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (isValidJalaali(jy, jm, jd)) return jalaliToISO(jy, jm, jd);
  }
  return fallbackISO;
}

export const jToday = () => dateISO();
export { toFa };
