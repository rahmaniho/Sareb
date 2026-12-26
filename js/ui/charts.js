/* ============================================================
   CHAW COFFEE — نمودارهای SVG سبک (بدون وابستگی خارجی)
   راست‌چین: محور زمان از راست به چپ
   ============================================================ */

import { esc, num, fmt, toFa } from '../core/utils.js';

const FONT = 'Vazirmatn, sans-serif';

/* عرض منطقی بوم نمودار: در موبایل نزدیک به عرض واقعی تا متن محورها ریز نشود */
function chartW(fallback) {
  if (typeof window === 'undefined' || !window.innerWidth) return fallback;
  const vw = window.innerWidth;
  if (vw <= 480) return Math.max(300, Math.round(vw - 44));
  if (vw <= 900) return Math.max(380, Math.round(vw - 72));
  return fallback;
}
/* فضای لازم برای برچسب‌های محور عمودی (سمت راست در RTL) */
function axisPad(W) { return W < 420 ? 58 : 72; }
const AXIS_FS = 10;

function compact(n) {
  const v = Math.abs(num(n));
  if (v >= 1e9) return `${toFa((v / 1e9).toFixed(1))} میلیارد`;
  if (v >= 1e6) return `${toFa((v / 1e6).toFixed(1))} میلیون`;
  if (v >= 1e3) return `${toFa(Math.round(v / 1e3))} هزار`;
  return toFa(Math.round(v));
}

function niceMax(v) {
  const x = Math.max(1, num(v));
  const exp = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / exp;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return step * exp;
}

/** نمودار خطی/سطحی */
export function lineChart(labels, series, { height = 220, area = true, format = compact, yTitle = '' } = {}) {
  const W = chartW(640);
  const H = height;
  const pad = { top: 16, right: axisPad(W), bottom: 26, left: 8 };
  const iw = W - pad.right - pad.left;
  const ih = H - pad.top - pad.bottom;
  const values = series.flatMap((s) => s.data.map((d) => num(d)));
  const max = niceMax(Math.max(...values, 1));
  const n = labels.length;
  const x = (i) => pad.right + (iw * (n > 1 ? i : 0.5)) / Math.max(1, n - 1);
  const y = (v) => pad.top + ih - (num(v) / max) * ih;
  if (!n || values.every((v) => !v)) return `<div class="chart-empty">داده‌ای برای نمایش نیست</div>`;

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const yy = pad.top + ih - ih * t;
    return `<line x1="${pad.left}" y1="${yy}" x2="${W - pad.right}" y2="${yy}" stroke="var(--line)" stroke-width="1" stroke-dasharray="${t === 0 ? '0' : '3 3'}"/>
      <text x="${W - pad.right + 4}" y="${yy + 3.5}" font-size="${AXIS_FS}" fill="var(--muted)" font-family="${FONT}" text-anchor="end">${format(max * t)}</text>`;
  }).join('');

  const paths = series.map((s) => {
    const pts = s.data.map((d, i) => `${x(i)},${y(d)}`).join(' L ');
    const line = `<path d="M ${pts}" fill="none" stroke="${s.color || 'var(--gold)'}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    const areaPath = area ? `<path d="M ${x(0)},${pad.top + ih} L ${pts} L ${x(n - 1)},${pad.top + ih} Z" fill="${s.color || 'var(--gold)'}" opacity="0.1"/>` : '';
    const dots = s.data.map((d, i) => `<circle cx="${x(i)}" cy="${y(d)}" r="2.8" fill="var(--surface)" stroke="${s.color || 'var(--gold)'}" stroke-width="1.8"><title>${esc(labels[i])}: ${fmt(d)}</title></circle>`).join('');
    return `${areaPath}${line}${dots}`;
  }).join('');

  const labelEvery = Math.max(1, Math.ceil(n / (W < 420 ? 4 : 8)));
  const xLabels = labels.map((l, i) => (i % labelEvery === 0 || i === n - 1 ? `<text x="${x(i)}" y="${H - 8}" font-size="${AXIS_FS}" fill="var(--muted)" font-family="${FONT}" text-anchor="middle">${esc(l)}</text>` : '')).join('');

  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="نمودار">${gridLines}${paths}${xLabels}</svg>
    ${series.length > 1 ? `<div class="chart-legend">${series.map((s) => `<span><i style="background:${s.color || 'var(--gold)'}"></i>${esc(s.name || '')}</span>`).join('')}</div>` : ''}
    ${yTitle ? `<div class="small muted">${esc(yTitle)}</div>` : ''}</div>`;
}

/** نمودار میله‌ای */
export function barChart(labels, values, { height = 200, color = 'var(--gold)', format = compact, horizontal = false } = {}) {
  const n = labels.length;
  if (!n || values.every((v) => !num(v))) return '<div class="chart-empty">داده‌ای برای نمایش نیست</div>';
  if (horizontal) {
    const max = Math.max(...values.map(num), 1);
    return `<div>${labels.map((l, i) => `<div class="rank-row"><span class="rank-name" style="flex:0 0 38%">${esc(l)}</span><span class="rank-bar"><i style="width:${Math.max(2, (num(values[i]) / max) * 100)}%"></i></span><span class="rank-val">${format(values[i])}</span></div>`).join('')}</div>`;
  }
  const W = chartW(640);
  const H = height;
  const pad = { top: 14, right: axisPad(W), bottom: 26, left: 10 };
  const iw = W - pad.right - pad.left;
  const ih = H - pad.top - pad.bottom;
  const max = niceMax(Math.max(...values.map(num), 1));
  const bw = (iw / n) * 0.62;
  const gap = iw / n;
  const bars = values.map((v, i) => {
    const h = (num(v) / max) * ih;
    const bx = W - pad.right - gap * (i + 0.5) - bw / 2;
    const by = pad.top + ih - h;
    return `<rect x="${bx}" y="${by}" width="${bw}" height="${Math.max(1, h)}" rx="4" fill="${color}" opacity="0.92"><title>${esc(labels[i])}: ${fmt(v)}</title></rect>`;
  }).join('');
  const gl = [0, 0.5, 1].map((t) => `<line x1="${pad.left}" y1="${pad.top + ih - ih * t}" x2="${W - pad.right}" y2="${pad.top + ih - ih * t}" stroke="var(--line)" stroke-dasharray="${t ? '3 3' : '0'}"/><text x="${W - pad.right + 4}" y="${pad.top + ih - ih * t + 3}" font-size="${AXIS_FS}" fill="var(--muted)" font-family="${FONT}" text-anchor="end">${format(max * t)}</text>`).join('');
  const step = Math.max(1, Math.ceil(n / (W < 420 ? 5 : 10)));
  const xl = labels.map((l, i) => (i % step === 0 ? `<text x="${W - pad.right - gap * (i + 0.5)}" y="${H - 8}" font-size="${AXIS_FS}" fill="var(--muted)" font-family="${FONT}" text-anchor="middle">${esc(l)}</text>` : '')).join('');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img">${gl}${bars}${xl}</svg></div>`;
}

/** میله‌های گروهی (مقایسه دو سری) */
export function groupedBars(labels, series, { height = 220, format = compact } = {}) {
  const n = labels.length;
  const all = series.flatMap((s) => s.data.map(num));
  if (!n || !all.some(Boolean)) return '<div class="chart-empty">داده‌ای برای نمایش نیست</div>';
  const W = chartW(640);
  const H = height;
  const pad = { top: 14, right: axisPad(W), bottom: 26, left: 10 };
  const iw = W - pad.right - pad.left;
  const ih = H - pad.top - pad.bottom;
  const max = niceMax(Math.max(...all, 1));
  const gap = iw / n;
  const barW = (gap * 0.66) / series.length;
  const bars = series.map((s, si) => s.data.map((v, i) => {
    const h = (num(v) / max) * ih;
    const x = W - pad.right - gap * (i + 1) + gap * 0.17 + barW * si;
    return `<rect x="${x}" y="${pad.top + ih - h}" width="${barW - 2}" height="${Math.max(1, h)}" rx="3" fill="${s.color}" opacity="0.92"><title>${esc(labels[i])} — ${esc(s.name)}: ${fmt(v)}</title></rect>`;
  }).join('')).join('');
  const step = Math.max(1, Math.ceil(n / (W < 420 ? 4 : 8)));
  const xl = labels.map((l, i) => (i % step === 0 ? `<text x="${W - pad.right - gap * (i + 0.5)}" y="${H - 8}" font-size="${AXIS_FS}" fill="var(--muted)" font-family="${FONT}" text-anchor="middle">${esc(l)}</text>` : '')).join('');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}">${bars}${xl}</svg>
    <div class="chart-legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div></div>`;
}

/** دونات با مرکز */
export function donut(segments, { size = 170, label = '', centerValue = '', centerSub = '' } = {}) {
  const total = segments.reduce((s, x) => s + num(x.value), 0);
  if (!total) return '<div class="chart-empty">داده‌ای برای نمایش نیست</div>';
  const r = 54;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const rings = segments.map((s) => {
    const frac = num(s.value) / total;
    const dash = `${frac * c} ${c}`;
    const offset = -acc * c;
    acc += frac;
    return `<circle cx="80" cy="80" r="${r}" fill="none" stroke="${s.color}" stroke-width="17" stroke-dasharray="${dash}" stroke-dashoffset="${offset}" transform="rotate(-90 80 80)" stroke-linecap="butt"><title>${esc(s.label)}: ${fmt(s.value)}</title></circle>`;
  }).join('');
  return `<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
    <svg viewBox="0 0 160 160" width="${size}" height="${size}" style="flex:0 0 ${size}px">
      <circle cx="80" cy="80" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="17"/>
      ${rings}
      <text x="80" y="76" text-anchor="middle" font-size="${String(centerValue).length > 9 ? 12 : 17}" font-weight="700" fill="var(--ink)" font-family="${FONT}">${esc(centerValue)}</text>
      <text x="80" y="94" text-anchor="middle" font-size="9" fill="var(--muted)" font-family="${FONT}">${esc(centerSub || label)}</text>
    </svg>
    <div style="flex:1;min-width:min(180px, 100%)">
      ${segments.map((s) => `<div class="rank-row" style="margin-bottom:6px"><i style="width:9px;height:9px;border-radius:3px;background:${s.color};flex:0 0 9px"></i><span class="rank-name" style="flex:1">${esc(s.label)}</span><span class="rank-val">${fmt(s.value)}</span><span class="rank-val" style="width:44px;text-align:end">${toFa(((num(s.value) / total) * 100).toFixed(0))}٪</span></div>`).join('')}
    </div></div>`;
}

/** نمودار کوچک درون‌خطی */
export function sparkline(values, { width = 110, height = 30, color = 'var(--gold)' } = {}) {
  const vals = values.map(num);
  if (!vals.length) return '';
  const max = Math.max(...vals, 1);
  const min = Math.min(...vals, 0);
  const pts = vals.map((v, i) => `${(i / Math.max(1, vals.length - 1)) * width},${height - ((v - min) / (max - min || 1)) * height}`).join(' L ');
  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="display:inline-block;vertical-align:middle"><path d="M ${pts}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/></svg>`;
}

/* پالت نمودار از توکن‌های تم می‌آید تا هر تم رنگ‌های خودش را داشته باشد */
/** رنگ یک توکن CSS تمِ فعال (برای سری‌های SVG که رنگ را از اتریبیوت می‌گیرند) */
export function themeColor(name, fallback = '#C69B52') {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch { return fallback; }
}

export const PALETTE = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)', 'var(--chart-7)', 'var(--chart-8)'];

export { compact };
