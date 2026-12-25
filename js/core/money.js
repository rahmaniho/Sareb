/* ============================================================
   CHAW COFFEE — مبلغ به حروف فارسی + کمک‌کننده‌های مالی
   ============================================================ */

import { num, round2, toFa } from './utils.js';

const ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
const TEENS = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const HUNDREDS = ['', 'یکصد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const SCALES = ['', ' هزار', ' میلیون', ' میلیارد', ' هزار میلیارد'];

function threeDigit(n) {
  const parts = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) parts.push(HUNDREDS[h]);
  if (rest) {
    if (rest < 10) parts.push(ONES[rest]);
    else if (rest < 20) parts.push(TEENS[rest - 10]);
    else {
      const t = Math.floor(rest / 10);
      const o = rest % 10;
      parts.push(TENS[t] + (o ? ' و ' + ONES[o] : ''));
    }
  }
  return parts.join(' و ');
}

/** عدد صحیح → حروف فارسی */
export function numToWordsFa(value) {
  let n = Math.abs(Math.trunc(num(value, 0)));
  if (n === 0) return 'صفر';
  const groups = [];
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }
  const chunks = [];
  groups.forEach((g, i) => {
    if (g > 0) chunks.push(threeDigit(g) + SCALES[i]);
  });
  return chunks.reverse().join(' و ');
}

/** مبلغ تومان به حروف */
export function moneyToWords(amount) {
  const v = Math.round(num(amount, 0));
  if (!v) return 'صفر تومان';
  const words = numToWordsFa(Math.abs(v));
  return `${v < 0 ? 'منفی ' : ''}${words} تومان`;
}

/** تجزیه رشته تاریخ به شماره ماه میلادی */
export function monthKeyOf(iso) {
  return String(iso || '').slice(0, 7);
}

/**
 * محاسبه سود ناخالص یک قلم فروش
 */
export function lineProfit(line) {
  const revenue = num(line.net ?? line.total, 0);
  const cost = num(line.costTotal, 0);
  return revenue - cost;
}

/** مرتب‌سازی اعداد با تحمل دقت */
export function nearlyEqual(a, b, tol = 1) {
  return Math.abs(num(a) - num(b)) <= tol;
}

export { round2, toFa };
