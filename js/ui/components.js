/* ============================================================
   CHAW COFFEE — اجزای رابط کاربری
   آیکون، کارت، جدول، مودال، فرم، تاریخ شمسی، توست، فیلتر
   ============================================================ */

import { esc, fmt, money, qty, fmtPct, toFa, num, formatMoneyInput, toEn } from '../core/utils.js';
import { jDate, jDateLong, isoToJalali, MONTHS, WEEKDAYS, jalaliToISO, isValidJalaali, jMonthLength, addJalaliMonths, presetRange, parseDateInput } from '../core/jalaali.js';

/* ---------------- آیکون‌ها ---------------- */
const P = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>',
  cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.4 11.2a2 2 0 0 0 2 1.6h8.3a2 2 0 0 0 2-1.5L21.5 7H6"/>',
  box: '<path d="M21 8.5v7a2 2 0 0 1-1 1.7l-7 4a2 2 0 0 1-2 0l-7-4a2 2 0 0 1-1-1.7v-7a2 2 0 0 1 1-1.7l7-4a2 2 0 0 1 2 0l7 4a2 2 0 0 1 1 1.7Z"/><path d="M3.3 7.4 12 12l8.7-4.6M12 22V12"/>',
  truck: '<path d="M3 6h10v11H3zM13 10h4l4 4v3h-8z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/>',
  warehouse: '<path d="M3 21V9l9-4 9 4v12"/><path d="M8 21v-7h8v7M8 17h8"/>',
  machine: '<rect x="4" y="4" width="16" height="13" rx="2"/><path d="M8 8h8v4H8zM8 21h8M12 17v4"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17.5 14.2A3.2 3.2 0 0 1 21 17.4"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14h2"/>',
  chart: '<path d="M4 20V4M4 20h17"/><rect x="7" y="11" width="3" height="6" rx="1"/><rect x="12" y="7" width="3" height="10" rx="1"/><rect x="17" y="13" width="3" height="4" rx="1"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.56V21a2 2 0 1 1-4 0v-.11A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 14.9a1.7 1.7 0 0 0-1.56-1H3a2 2 0 1 1 0-4h.11A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.55 1.7 1.7 0 0 0 10 3V3a2 2 0 1 1 4 0v.11a1.7 1.7 0 0 0 1 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.45 9v.09a1.7 1.7 0 0 0 1.56 1H21a2 2 0 1 1 0 4h-.11a1.7 1.7 0 0 0-1.49 1Z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  moon: '<path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m20 6-11 11-5-5"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  eye: '<path d="M1.5 12S5 5.5 12 5.5 22.5 12 22.5 12 19 18.5 12 18.5 1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  print: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6z"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.4 9.2a2.6 2.6 0 1 1 3.8 2.3c-.8.5-1.2 1.1-1.2 1.9v.3"/><path d="M12 17.2h.01"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  receipt: '<path d="M4 2h16v20l-4-2-4 2-4-2-4 2Z"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  cheque: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h4M6 13h7M16 10h2"/>',
  warranty: '<path d="M12 2 4 5v6c0 5 3.4 9.2 8 11 4.6-1.8 8-6 8-11V5Z"/><path d="m9 12 2 2 4-4"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8Z"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 11h18"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  coffee: '<path d="M17 8h1a3 3 0 0 1 0 6h-1M3 8h14v7a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v3M10 2v3M14 2v3"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/>',
  location: '<path d="M21 10c0 6-9 12-9 12s-9-6-9-12a9 9 0 0 1 18 0Z"/><circle cx="12" cy="10" r="3"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  import: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6M10 14 21 3"/>',
  barcode: '<path d="M4 6v12M7 6v12M10 6v12M14 6v12M17 6v12M20 6v12"/>',
  package: '<path d="M16 3H8L4 9h16Z"/><path d="M4 9v11h16V9M9 13h6"/>',
  tool: '<path d="M14.7 6.3a4 4 0 0 1 5 5L10 21l-6-1 1-6Z"/><path d="m13 8 3 3"/>',
  scale: '<path d="M12 3v18M7 7h10M5 21h14"/><path d="M7 7 4 14h6ZM17 7l-3 7h6Z"/>',
  download2: '<path d="M12 3v13m0 0 4-4m-4 4-4-4"/><path d="M4 19h16"/>',
};

export function icon(name, size = 18, extra = '') {
  const path = P[name] || P.grid;
  return `<svg class="ico ${extra}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

/* ---------------- پایه ---------------- */
export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export function escAttr(s) { return esc(s); }

export function pageHead({ title, sub, actions = '', back = '' }) {
  return `<div class="section-head">
    ${back ? `<a class="btn btn-sm btn-ghost" href="${back}">${icon('arrowRight', 15)} بازگشت</a>` : ''}
    <div><h2>${esc(title)}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div>
    <div class="spacer"></div>
    <div class="btn-row">${actions}</div>
  </div>`;
}

export function card({ title = '', sub = '', actions = '', body = '', cls = '', id = '' }) {
  return `<section class="card ${cls}" ${id ? `id="${id}"` : ''}>
    ${title || actions ? `<div class="card-head"><div><h3>${title}</h3>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="spacer"></div>${actions}</div>` : ''}
    ${body}
  </section>`;
}

export function kpi({ label, value, icon: ic = 'chart', hint = '', tone = '', unit = '', small = '' }) {
  return `<div class="kpi" ${tone ? `data-tone="${tone}"` : ''}>
    <div class="kpi-top">${ic ? `<span class="kpi-ico">${icon(ic, 15)}</span>` : ''}<span class="kpi-label">${esc(label)}</span></div>
    <div class="kpi-value">${value}${unit ? `<small>${esc(unit)}</small>` : ''}</div>
    ${hint || small ? `<div class="kpi-foot">${hint}${small ? `<span class="muted">${small}</span>` : ''}</div>` : ''}
  </div>`;
}

/* ---------------- جدول ---------------- */
/**
 * columns: [{key,label,type:'money'|'num'|'text'|'date'|'badge'|'percent'|'html', width, align, render}]
 */
export function table({ columns, rows, empty = 'داده‌ای برای نمایش نیست', footer = null, rowHref = null, rowAttrs = null, cls = '', dense = false }) {
  const cell = (col, row) => {
    if (col.render) return col.render(row);
    const v = row[col.key];
    switch (col.type) {
      case 'money': return `<span class="money">${money(v)}</span>`;
      case 'num': return `<span class="num">${typeof v === 'number' || /^[-\d.]+$/.test(String(v ?? '')) ? fmt(num(v)) : esc(v ?? '—')}</span>`;
      case 'qty': return `<span class="num">${qty(v)}</span>`;
      case 'percent': return `<span class="num">${fmtPct(v)}</span>`;
      case 'date': return `<span class="nowrap">${v ? jDate(v) : '—'}</span>`;
      case 'dateLong': return `<span>${v ? jDateLong(v) : '—'}</span>`;
      case 'badge': return v ? `<span class="badge ${col.tone || ''}">${esc(v)}</span>` : '—';
      case 'html': return v ?? '';
      default: return esc(v ?? '—');
    }
  };
  const head = `<thead><tr>${columns.map((c) => `<th ${c.width ? `style="width:${c.width}px"` : ''} class="${c.type === 'money' || c.type === 'num' ? 'num' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead>`;
  const body = rows.length
    ? `<tbody>${rows.map((row, i) => {
      const attrs = rowAttrs ? rowAttrs(row, i) : '';
      const href = rowHref ? `data-href="${esc(rowHref(row))}" class="clickable"` : '';
      return `<tr ${href} ${attrs}>${columns.map((c) => `<td data-label="${esc(c.label)}" class="${c.type === 'money' ? 'money' : c.type === 'num' || c.type === 'qty' ? 'num' : ''}">${cell(c, row)}</td>`).join('')}</tr>`;
    }).join('')}</tbody>`
    : `<tbody><tr><td colspan="${columns.length}" class="no-label"><div class="tbl-empty"><div class="big">${icon('box', 30)}</div>${esc(empty)}</div></td></tr></tbody>`;
  const foot = footer ? `<tfoot><tr>${columns.map((c) => `<td data-label="${esc(c.label)}" class="${c.type === 'money' ? 'money' : 'num'}">${footer[c.key] ?? ''}</td>`).join('')}</tr></tfoot>` : '';
  return `<div class="table-wrap ${dense ? 'dense' : ''}"><table class="tbl ${cls}">${head}${body}${foot}</table></div>`;
}

export function bindRowLinks(root) {
  root.querySelectorAll('[data-href]').forEach((tr) => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('button, a, input, select')) return;
      location.hash = tr.dataset.href;
    });
  });
}

export function emptyState({ icon: ic = 'box', title, text = '', action = '' }) {
  return `<div class="empty-state"><div class="ico">${icon(ic, 40)}</div><h4>${esc(title)}</h4><p>${text}</p>${action}</div>`;
}

/* ---------------- فرم ---------------- */
export function field({ label, name, value = '', type = 'text', required = false, hint = '', options = null, dir = 'rtl', attrs = '', cls = '', placeholder = '', min = null, max = null }) {
  const common = `name="${name}" id="f_${name}" ${attrs} ${required ? 'required' : ''} ${dir ? `dir="${dir}"` : ''}`;
  let input;
  if (type === 'select') {
    input = `<select class="sel" ${common}>${(options || []).map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  } else if (type === 'textarea') {
    input = `<textarea class="inp" rows="3" placeholder="${esc(placeholder)}" ${common}>${esc(value)}</textarea>`;
  } else if (type === 'money') {
    input = `<input class="inp money" inputmode="numeric" data-money value="${value === 0 ? '۰' : toFa(fmt(value))}" placeholder="${esc(placeholder || '۰')}" ${common}>`;
  } else if (type === 'number') {
    input = `<input class="inp num" inputmode="decimal" value="${value === 0 ? '0' : toFa(fmt(value))}" ${min != null ? `min="${min}"` : ''} ${max != null ? `max="${max}"` : ''} ${common}>`;
  } else if (type === 'date') {
    input = `<input class="inp" data-jdate value="${value ? jDate(value, false) : ''}" placeholder="۱۴۰۵/۰۹/۰۴" autocomplete="off" ${common}>`;
  } else if (type === 'password') {
    input = `<input class="inp" type="password" value="${esc(value)}" ${common}>`;
  } else if (type === 'checkbox') {
    return `<label class="check ${cls}"><input type="checkbox" ${common} ${value ? 'checked' : ''}><span>${esc(label)}</span></label>`;
  } else {
    input = `<input class="inp" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${common}>`;
  }
  return `<label class="fld ${cls}"><span>${esc(label)}${required ? ' <b class="req">*</b>' : ''}</span>${input}${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
}

export function select({ label, name, value, options, required, hint = '', cls = '' }) {
  return field({ label, name, value, type: 'select', options, required, hint, cls });
}

/** مقدار فیلد از فرم */
export function fv(root, name) {
  const el = root.querySelector(`[name="${name}"]`);
  if (!el) return '';
  if (el.type === 'checkbox') return el.checked;
  return el.value;
}
export function fnum(root, name) {
  const v = fv(root, name);
  return num(toEn(v));
}
export function formData(root) {
  const out = {};
  root.querySelectorAll('[name]').forEach((el) => {
    const key = el.name;
    if (el.type === 'checkbox') out[key] = el.checked;
    else if (el.hasAttribute('data-money') || el.classList.contains('money')) out[key] = num(toEn(el.value));
    else if (el.classList.contains('num')) out[key] = num(toEn(el.value));
    else out[key] = el.value;
  });
  return out;
}

/* ---------------- تاریخ شمسی ---------------- */
export function initDatePickers(root = document) {
  // پاپ‌اورهای تقویمِ صفحات قبلی که ورودی‌شان از DOM جدا شده، حذف می‌شوند (جلوگیری از انباشت در موبایل)
  document.querySelectorAll('body > .jdp').forEach((p) => { if (p._for && !p._for.isConnected) p.remove(); });
  root.querySelectorAll('[data-jdate]').forEach((input) => {
    if (input.dataset.jready) return;
    input.dataset.jready = '1';
    input.setAttribute('autocomplete', 'off');
    input.classList.add('inp');
    const pop = document.createElement('div');
    pop.className = 'jdp';
    pop._for = input;
    pop.style.cssText = 'position:absolute;z-index:250;background:var(--surface);border:1px solid var(--line-strong);border-radius:14px;box-shadow:var(--shadow-lg);padding:10px;width:min(268px, calc(100vw - 16px));max-height:min(70vh, 430px);overflow:auto;display:none';
    document.body.appendChild(pop);
    let view = isoToJalali(parseDateInput(input.value) || new Date().toISOString().slice(0, 10));
    const draw = () => {
      const days = jMonthLength(view.jy, view.jm);
      const firstG = jalaliToISO(view.jy, view.jm, 1);
      const dow = new Date(`${firstG}T00:00:00`).getDay();
      const offset = dow === 6 ? 0 : dow + 1;
      const cells = [];
      for (let i = 0; i < offset; i += 1) cells.push('<span></span>');
      for (let d = 1; d <= days; d += 1) {
        const iso = jalaliToISO(view.jy, view.jm, d);
        const sel = iso === parseDateInput(input.value) ? 'sel' : '';
        const isToday = iso === new Date().toISOString().slice(0, 10) ? 'today' : '';
        cells.push(`<button type="button" class="jdp-day ${sel} ${isToday}" data-iso="${iso}">${toFa(d)}</button>`);
      }
      pop.innerHTML = `<div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">
          <button type="button" class="btn btn-sm btn-ghost" data-nav="1">‹</button>
          <b style="flex:1;text-align:center;font-size:12.5px">${MONTHS[view.jm - 1]} ${toFa(view.jy)}</b>
          <button type="button" class="btn btn-sm btn-ghost" data-nav="-1">›</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;font-size:10px;color:var(--muted);text-align:center;margin-bottom:4px">${WEEKDAYS.map((w) => `<span>${w.slice(0, 1)}</span>`).join('')}</div>
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px">${cells.join('')}</div>
        <div style="display:flex;gap:6px;margin-top:8px"><button type="button" class="btn btn-sm" data-today style="flex:1">امروز</button><button type="button" class="btn btn-sm btn-ghost" data-clear>پاک کردن</button></div>
        <style>.jdp-day{border:0;background:transparent;border-radius:8px;height:30px;font-size:11.5px;cursor:pointer;color:var(--ink)}.jdp-day:hover{background:var(--surface-2)}.jdp-day.sel{background:var(--gold);color:#241811;font-weight:700}.jdp-day.today{box-shadow:inset 0 0 0 1px var(--gold)}@media (max-width:520px){.jdp-day{height:40px;font-size:13.5px}}</style>`;
    };
    const place = () => {
      if (window.innerWidth <= 520) {
        // در موبایل تقویم به‌صورت شیت پایین‌چسب تمام‌عرض باز می‌شود
        pop.style.position = 'fixed';
        pop.style.insetInline = '8px';
        pop.style.left = '8px';
        pop.style.right = '8px';
        pop.style.width = 'auto';
        pop.style.top = 'auto';
        pop.style.bottom = 'max(12px, env(safe-area-inset-bottom))';
        return;
      }
      const r = input.getBoundingClientRect();
      const w = pop.offsetWidth || 268;
      pop.style.position = 'absolute';
      pop.style.insetInline = 'auto';
      pop.style.width = `${w}px`;
      pop.style.bottom = 'auto';
      pop.style.top = `${r.bottom + window.scrollY + 4}px`;
      pop.style.left = `${Math.max(8, Math.min(r.right + window.scrollX - w, window.innerWidth - w - 8))}px`;
    };
    input.addEventListener('focus', () => {
      view = isoToJalali(parseDateInput(input.value));
      draw(); pop.style.display = 'block'; place();
    });
    input.addEventListener('input', () => {
      input.dataset.iso = parseDateInput(input.value);
    });
    input.addEventListener('blur', () => {
      input.value = jDate(parseDateInput(input.value), false);
    });
    pop.addEventListener('mousedown', (e) => e.preventDefault());
    pop.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-nav]');
      if (nav) {
        const m = view.jm + Number(nav.dataset.nav);
        view = m < 1 ? { jy: view.jy - 1, jm: 12 } : m > 12 ? { jy: view.jy + 1, jm: 1 } : { jy: view.jy, jm: m };
        draw(); return;
      }
      if (e.target.closest('[data-today]')) {
        const iso = new Date().toISOString().slice(0, 10);
        input.value = jDate(iso, false); input.dataset.iso = iso; pop.style.display = 'none'; input.dispatchEvent(new Event('change', { bubbles: true })); return;
      }
      if (e.target.closest('[data-clear]')) {
        input.value = ''; input.dataset.iso = ''; pop.style.display = 'none'; return;
      }
      const day = e.target.closest('[data-iso]');
      if (day) {
        input.value = jDate(day.dataset.iso, false);
        input.dataset.iso = day.dataset.iso;
        pop.style.display = 'none';
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    document.addEventListener('click', (e) => {
      if (e.target !== input && !pop.contains(e.target)) pop.style.display = 'none';
    });
  });
}

/** خواندن تاریخ یک فیلد به ISO */
export function dateValue(root, name) {
  const el = root.querySelector(`[name="${name}"]`);
  if (!el) return '';
  if (el.dataset.iso) return el.dataset.iso;
  return parseDateInput(el.value);
}

/* ---------------- ورودی مبلغ ---------------- */
export function initMoneyInputs(root = document) {
  root.querySelectorAll('[data-money]').forEach((inp) => {
    if (inp.dataset.mready) return;
    inp.dataset.mready = '1';
    inp.addEventListener('input', () => {
      const pos = inp.value.length - inp.selectionStart;
      inp.value = formatMoneyInput(inp.value);
      inp.selectionStart = Math.max(0, inp.value.length - pos);
      inp.selectionEnd = inp.selectionStart;
    });
    inp.addEventListener('blur', () => {
      const v = num(toEn(inp.value));
      inp.value = v ? toFa(fmt(v)) : '';
    });
  });
}

export function initInputs(root = document) {
  // کیبورد مناسب موبایل برای فیلدهای تاریخ شمسی (مقدار و اعتبارسنجی تغییر نمی‌کند)
  root.querySelectorAll('input[data-jdate]:not([inputmode])').forEach((el) => el.setAttribute('inputmode', 'numeric'));
  initDatePickers(root);
  initMoneyInputs(root);
  initSearchableSelects(root);
}

export function initSearchableSelects(root = document) {
  root.querySelectorAll('[data-pick]').forEach((box) => {
    if (box.dataset.pready) return;
    box.dataset.pready = '1';
    const input = box.querySelector('input');
    const list = box.querySelector('.pick-list');
    const render = (q = '') => {
      const items = JSON.parse(box.dataset.options || '[]');
      const nq = q.trim().toLowerCase();
      const filtered = items.filter((it) => !nq || String(it.label).toLowerCase().includes(nq)).slice(0, 60);
      list.innerHTML = filtered.length
        ? filtered.map((it) => `<button type="button" class="pick-item" data-val="${esc(it.value)}" data-label="${esc(it.label)}">${esc(it.label)}${it.sub ? `<span class="muted small">${esc(it.sub)}</span>` : ''}</button>`).join('')
        : '<div class="muted small" style="padding:8px">موردی یافت نشد</div>';
    };
    input.addEventListener('focus', () => { list.style.display = 'block'; render(''); });
    input.addEventListener('input', () => { render(input.value); box.dataset.value = ''; });
    list.addEventListener('mousedown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-val]');
      if (!b) return;
      box.dataset.value = b.dataset.val;
      input.value = b.dataset.label;
      list.style.display = 'none';
      box.dispatchEvent(new Event('picked', { bubbles: true }));
    });
    document.addEventListener('click', (e) => { if (!box.contains(e.target)) list.style.display = 'none'; });
  });
}

/** کامپوننت انتخاب جست‌وجوپذیر */
export function picker({ name, label, items, value = '', placeholder = 'جست‌وجو…', required = false, hint = '' }) {
  const selected = items.find((i) => String(i.value) === String(value));
  return `<div class="fld"><span>${esc(label)}${required ? ' <b class="req">*</b>' : ''}</span>
    <div class="pick" data-pick data-options='${esc(JSON.stringify(items.map((i) => ({ value: i.value, label: i.label, sub: i.sub || '' }))))}' style="position:relative">
      <input class="inp" name="${name}" value="${esc(selected?.label || '')}" placeholder="${esc(placeholder)}" autocomplete="off" inputmode="search" data-value="${esc(value)}">
      <div class="pick-list" style="display:none;position:absolute;top:calc(100% + 4px);inset-inline:0;max-height:230px;overflow:auto;background:var(--surface);border:1px solid var(--line-strong);border-radius:10px;box-shadow:var(--shadow-md);z-index:20;padding:4px"></div>
      <style>.pick-item{display:flex;justify-content:space-between;gap:8px;width:100%;text-align:start;border:0;background:transparent;padding:8px 10px;border-radius:8px;font-size:12px;color:var(--ink)}.pick-item:hover{background:var(--surface-2)}</style>
    </div>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
}

export function pickValue(root, name) {
  const box = root.querySelector(`[data-pick] input[name="${name}"]`)?.closest('.pick');
  if (!box) return '';
  if (box.dataset.value) return box.dataset.value;
  const items = JSON.parse(box.dataset.options || '[]');
  const t = box.querySelector('input').value.trim();
  return items.find((i) => i.label === t)?.value || '';
}

/* ---------------- مودال ---------------- */
let modalResolve = null;
export function openModal({ title = '', sub = '', body = '', footer = '', size = '', onMount = null }) {
  const root = document.getElementById('modalRoot');
  root.innerHTML = `<div class="modal-overlay" data-overlay>
    <div class="modal-card ${size}">
      <div class="modal-head"><div><h3>${title}</h3>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="spacer"></div><button class="modal-close" data-close>${icon('close', 16)}</button></div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>
  </div>`;
  const overlay = root.querySelector('[data-overlay]');
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close]')) closeModal();
  });
  initInputs(root);
  if (onMount) onMount(root.querySelector('.modal-card'));
  document.body.style.overflow = 'hidden';
  return root.querySelector('.modal-card');
}

export function closeModal(result) {
  const root = document.getElementById('modalRoot');
  if (!root) return;
  root.innerHTML = '';
  document.body.style.overflow = '';
  if (modalResolve) { const r = modalResolve; modalResolve = null; r(result); }
}

export function confirmDialog({ title = 'تأیید', text = '', confirmLabel = 'تأیید', tone = 'primary' }) {
  return new Promise((resolve) => {
    modalResolve = resolve;
    openModal({
      title, size: 'slim', body: `<p style="font-size:13px;line-height:2">${text}</p>`,
      footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-${tone}" id="confirmYes">${confirmLabel}</button>`,
      onMount: (root) => root.querySelector('#confirmYes').addEventListener('click', () => { const r = modalResolve; modalResolve = null; closeModal(true); r && r(true); }),
    });
    const overlay = document.querySelector('[data-overlay]');
    overlay?.addEventListener('click', (e) => { if (e.target === overlay) resolve(false); });
  });
}

/* ---------------- توست ---------------- */
export function toast(message, type = 'ok') {
  const root = document.getElementById('toastRoot');
  if (!root) return;
  const div = document.createElement('div');
  div.className = `toast ${type === 'error' ? 'error' : type === 'success' ? 'success' : ''}`;
  div.innerHTML = `${icon(type === 'error' ? 'alert' : 'check', 16)}<span>${esc(message)}</span>`;
  root.appendChild(div);
  requestAnimationFrame(() => div.classList.add('show'));
  setTimeout(() => { div.classList.remove('show'); setTimeout(() => div.remove(), 300); }, type === 'error' ? 5200 : 3200);
}

/** لایهٔ پیشرفت برای کارهای طولانی (ساخت داده نمونه، بازیابی…) */
export function progressOverlay(title = 'در حال انجام…') {
  const el = document.createElement('div');
  el.className = 'prog-overlay';
  el.innerHTML = `<div class="prog-card" role="status" aria-live="polite">
    <div class="prog-spin">${icon('refresh', 22)}</div>
    <div class="prog-title">${esc(title)}</div>
    <div class="prog-text" data-prog-text>آماده‌سازی…</div>
    <div class="prog-bar"><i data-prog-bar></i></div>
  </div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  let step = 0;
  return {
    set(text) {
      step += 1;
      const t = el.querySelector('[data-prog-text]');
      const bar = el.querySelector('[data-prog-bar]');
      if (t) t.textContent = text;
      if (bar) bar.style.width = `${Math.min(96, 8 + step * 7)}%`;
    },
    close() {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 250);
    },
  };
}

export async function guard(fn, okMsg) {
  try {
    const res = await fn();
    if (okMsg) toast(okMsg, 'success');
    return res;
  } catch (e) {
    console.error(e);
    toast(e.message || 'خطای غیرمنتظره رخ داد', 'error');
    return null;
  }
}

/* ---------------- فیلتر بازه ---------------- */
export function rangeFilter({ from, to, preset = 'month', extra = '' }) {
  const chips = [
    ['today', 'امروز'], ['yesterday', 'دیروز'], ['week', 'هفته'], ['month', 'ماه جاری'], ['quarter', '۳ ماه'], ['half', '۶ ماه'], ['year', 'سال'],
  ];
  return `<div class="row" style="gap:8px">
    <div class="chips" data-range-chips>${chips.map(([k, l]) => `<button class="chip ${preset === k ? 'active' : ''}" data-preset="${k}">${l}</button>`).join('')}</div>
    <div class="row" style="gap:6px;margin-inline-start:auto">
      <input class="inp range-date" data-jdate name="from" value="${from ? jDate(from, false) : ''}" aria-label="از تاریخ">
      <span class="muted small">تا</span>
      <input class="inp range-date" data-jdate name="to" value="${to ? jDate(to, false) : ''}" aria-label="تا تاریخ">
      ${extra}
    </div>
  </div>`;
}

export function bindRange(root, onChange) {
  const getFrom = () => dateValue(root, 'from');
  const getTo = () => dateValue(root, 'to');
  const emit = (preset) => onChange({ from: getFrom(), to: getTo(), preset });
  root.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('[data-preset]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const r = presetRange(btn.dataset.preset);
      const f = root.querySelector('[name="from"]');
      const t = root.querySelector('[name="to"]');
      if (f) { f.value = jDate(r.from, false); f.dataset.iso = r.from; }
      if (t) { t.value = jDate(r.to, false); t.dataset.iso = r.to; }
      emit(btn.dataset.preset);
    });
  });
  root.querySelectorAll('.jdp').forEach(() => {});
  root.querySelectorAll('[name="from"],[name="to"]').forEach((el) => {
    el.addEventListener('change', () => emit('custom'));
  });
}

/* ---------------- فیلترهای عمومی ---------------- */
export function filterBar(fields, actions = '') {
  return `<div class="card" style="padding:12px;margin-bottom:14px"><div class="row" style="gap:10px">${fields}${actions ? `<div class="btn-row" style="margin-inline-start:auto">${actions}</div>` : ''}</div></div>`;
}

/* ---------------- وضعیت‌ها ---------------- */
export const Badges = {
  posted: '<span class="badge success">ثبت‌شده</span>',
  draft: '<span class="badge warn">پیش‌نویس</span>',
  cancelled: '<span class="badge danger">لغو‌شده</span>',
  paid: '<span class="badge success">تسویه‌شده</span>',
  partial: '<span class="badge warn">پرداخت جزئی</span>',
  credit: '<span class="badge danger">نسیه</span>',
  held: '<span class="badge info">نزد صندوق</span>',
  deposited: '<span class="badge info">در جریان وصول</span>',
  cleared: '<span class="badge success">وصول‌شده</span>',
  returned: '<span class="badge danger">برگشتی</span>',
  open: '<span class="badge info">باز</span>',
  closed: '<span class="badge">بسته‌شده</span>',
  done: '<span class="badge success">تحویل‌شده</span>',
};

export function paymentStatus(doc) {
  const due = num(doc.total) - num(doc.paid);
  if (due <= 1) return Badges.paid;
  if (num(doc.paid) > 0) return Badges.partial;
  return Badges.credit;
}

/* ---------------- انتخابات مشترک ---------------- */
export function optionsFrom(items, { valueKey = 'id', labelKey = 'name', empty = '— انتخاب کنید —' } = {}) {
  const opts = items.map((i) => ({ value: i[valueKey], label: i[labelKey] }));
  return empty ? [{ value: '', label: empty }, ...opts] : opts;
}

/* ---------------- چاپ ---------------- */
export function printHTML(html) {
  const area = document.getElementById('printRoot');
  if (!area) return;
  area.innerHTML = html;
  area.classList.add('print-only');
  document.body.classList.add('printing');
  setTimeout(() => {
    window.print();
    setTimeout(() => { document.body.classList.remove('printing'); area.innerHTML = ''; }, 400);
  }, 60);
}

export { jDate, jDateLong, esc, fmt, money, qty, fmtPct, toFa, num, MONTHS };
