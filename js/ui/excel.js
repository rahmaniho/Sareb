/* ============================================================
   CHAW COFFEE — خروجی اکسل حرفه‌ای (ExcelJS)
   RTL کامل، فریز سرستون، فیلتر، جمع با فرمول واقعی SUM، قالب‌بندی
   ============================================================ */

import { money, fmt, esc, toFa, download, toCSV } from '../core/utils.js';
import { jDate, jDateLong } from '../core/jalaali.js';

const C = {
  espresso: 'FF3B241B', deep: 'FF211713', gold: 'FFC69B52', goldSoft: 'FFF7EFD8',
  cream: 'FFF3EBDD', cream2: 'FFFBF8F2', line: 'FFE4DACA', text: 'FF211713', muted: 'FF857263',
  success: 'FF27845D', white: 'FFFFFFFF',
};
const FONT = 'Tahoma';
const MONEY_FMT = '#,##0';

async function getExcelJS() {
  if (globalThis.ExcelJS) return globalThis.ExcelJS;
  try {
    const mod = await import('exceljs');
    return mod.default || mod;
  } catch {
    throw new Error('کتابخانه اکسل بارگذاری نشده است؛ صفحه را دوباره بارگذاری کنید');
  }
}

function brandName() {
  try {
    const s = JSON.parse(localStorage.getItem('chaw-settings-cache') || 'null');
    return s?.business?.name || 'چاو کافی';
  } catch { return 'چاو کافی'; }
}

export async function newWorkbook(businessName = 'چاو کافی') {
  const ExcelJS = await getExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = `${businessName} — CHAW COFFEE`;
  wb.company = businessName;
  wb.created = new Date();
  wb.modified = new Date();
  try { wb.calcProperties = { fullCalcOnLoad: true }; } catch { /* نسخه قدیمی */ }
  wb.views = [{ rightToLeft: true, activeTab: 0 }];
  return wb;
}

const thin = { style: 'thin', color: { argb: C.line } };
const border = { top: thin, left: thin, bottom: thin, right: thin };
const fill = (color) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: color } });
const font = (size = 10, bold = false, color = C.text) => ({ name: FONT, size, bold, color: { argb: color } });

/** ساخت یک برگه گزارش */
export function addReportSheet(wb, report, { columns = report.columns, rows = report.rows, title = report.title, subtitle = report.subtitle } = {}) {
  const ws = wb.addWorksheet((title || 'گزارش').slice(0, 28), { views: [{ rightToLeft: true, state: 'frozen', ySplit: 5 }] });
  const n = columns.length;

  ws.mergeCells(1, 1, 1, n);
  const t = ws.getCell(1, 1);
  t.value = `CHAW COFFEE — ${title}`;
  t.font = font(14, true, C.white);
  t.fill = fill(C.deep);
  t.alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.mergeCells(2, 1, 2, n);
  const s = ws.getCell(2, 1);
  const made = new Date().toLocaleString('fa-IR', { dateStyle: 'long', timeStyle: 'short' });
  s.value = `${subtitle ? subtitle + '  |  ' : ''}تاریخ تولید گزارش: ${made}`;
  s.font = font(9.5, false, C.text);
  s.fill = fill(C.cream);
  s.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
  ws.getRow(2).height = 20;
  ws.getRow(3).height = 6;

  const headerRow = ws.getRow(5);
  columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.label;
    cell.font = font(9.5, true, C.white);
    cell.fill = fill(C.espresso);
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = border;
  });
  headerRow.height = 26;

  rows.forEach((row, ri) => {
    const r = ws.getRow(6 + ri);
    columns.forEach((col, ci) => {
      const cell = r.getCell(ci + 1);
      let v = row[col.key];
      if (col.type === 'money' || col.type === 'num') v = Number(v ?? 0);
      if (col.type === 'percent') v = Number(v ?? 0) / 100;
      cell.value = v === undefined || v === null ? '' : v;
      cell.font = font(9.5, false, C.text);
      cell.border = border;
      if (col.type === 'money') { cell.numFmt = MONEY_FMT; cell.alignment = { horizontal: 'left' }; }
      else if (col.type === 'num') { cell.numFmt = '#,##0.##'; cell.alignment = { horizontal: 'left' }; }
      else if (col.type === 'percent') { cell.numFmt = '0.0%'; cell.alignment = { horizontal: 'center' }; }
      else if (col.type === 'date') cell.alignment = { horizontal: 'center' };
      else cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: false };
      if (ri % 2 === 1) cell.fill = fill(C.cream2);
    });
    ws.getRow(6 + ri).height = 18;
  });

  const totalRowIdx = 6 + rows.length;
  if (report.totals && Object.keys(report.totals).length) {
    const tr = ws.getRow(totalRowIdx);
    columns.forEach((col, ci) => {
      const cell = tr.getCell(ci + 1);
      if (col.type === 'money' || col.type === 'num') {
        const first = 6;
        const last = totalRowIdx - 1;
        cell.value = last >= first ? { formula: `SUM(${colLetter(ci + 1)}${first}:${colLetter(ci + 1)}${last})` } : 0;
        cell.numFmt = col.type === 'money' ? MONEY_FMT : '#,##0.##';
        cell.alignment = { horizontal: 'left' };
      } else if (ci === 0) {
        cell.value = 'جمع کل';
      }
      cell.font = font(9.5, true, C.deep);
      cell.fill = fill(C.goldSoft);
      cell.border = border;
    });
    ws.getRow(totalRowIdx).height = 20;
  }

  const widths = columns.map((col) => {
    if (col.type === 'money') return 16;
    if (col.type === 'num') return 12;
    if (col.type === 'date') return 12;
    if (col.type === 'percent') return 10;
    return Math.max(12, Math.min(34, Math.round((col.width || 160) / 7)));
  });
  ws.columns.forEach((col, i) => { col.width = widths[i] || 14; });

  const lastCol = colLetter(n);
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: Math.max(5, 5 + rows.length), column: n } };
  ws.pageSetup = {
    paperSize: 9, orientation: n > 6 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    printTitlesRow: '1:5', printArea: `A1:${lastCol}${totalRowIdx}`,
  };
  ws.headerFooter = { oddFooter: `&R ${title} — صفحه &P از &N &L CHAW COFFEE` };
  ws.sheetProperties = { tabColor: { argb: C.gold } };
  return ws;
}

function colLetter(n) {
  let s = '';
  let x = n;
  while (x > 0) {
    const m = (x - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

/** برگه شاخص‌ها (KPI) */
export function addSummarySheet(wb, items, { title = 'خلاصه مدیریتی', subtitle = '' } = {}) {
  const ws = wb.addWorksheet(title.slice(0, 28), { views: [{ rightToLeft: true }] });
  ws.columns = [{ width: 42 }, { width: 24 }];
  ws.mergeCells('A1:B1');
  const c = ws.getCell('A1');
  c.value = `CHAW COFFEE — ${title}`;
  c.font = font(13, true, C.white);
  c.fill = fill(C.deep);
  c.alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getRow(1).height = 26;
  if (subtitle) {
    ws.mergeCells('A2:B2');
    const s = ws.getCell('A2');
    s.value = subtitle;
    s.font = font(9.5, false, C.text);
    s.fill = fill(C.cream);
    s.alignment = { horizontal: 'right' };
  }
  items.forEach((item, i) => {
    const r = ws.getRow(4 + i);
    r.getCell(1).value = item.label;
    r.getCell(1).font = font(10, true, C.text);
    r.getCell(1).fill = fill(C.cream2);
    r.getCell(1).border = border;
    const v = r.getCell(2);
    if (item.percent) { v.value = Number(item.value || 0) / 100; v.numFmt = '0.0%'; }
    else if (item.text) { v.value = item.value; }
    else { v.value = Number(item.value || 0); v.numFmt = MONEY_FMT; }
    v.font = font(10, true, C.espresso);
    v.border = border;
    v.alignment = { horizontal: 'left' };
  });
  return ws;
}

export function fileName(type) {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  return `CHAW-${String(type || 'report').replace(/[\\/:*?"<>|\s]+/g, '-')}-${stamp}.xlsx`;
}

async function saveWorkbook(wb, name) {
  const buffer = await wb.xlsx.writeBuffer();
  download(name, new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}

/** خروجی اکسل یک گزارش */
export async function exportReportExcel(report, { name } = {}) {
  const wb = await newWorkbook();
  if (report.summary?.length) addSummarySheet(wb, report.summary, { title: 'خلاصه', subtitle: report.title });
  addReportSheet(wb, report);
  if (report.extraTable) {
    const ws = wb.addWorksheet('جزئیات', { views: [{ rightToLeft: true }] });
    wb.removeWorksheet(ws.id);
    addReportSheet(wb, {
      title: report.extraTable.title || 'جزئیات', subtitle: report.subtitle,
      columns: report.extraTable.columns, rows: report.extraTable.rows, totals: report.extraTable.totals,
    });
  }
  await saveWorkbook(wb, name || fileName(report.title));
}

/** خروجی چند برگه‌ای عمومی */
export async function exportSheets(sheets, name) {
  const wb = await newWorkbook();
  for (const sheet of sheets) {
    if (sheet.summary) addSummarySheet(wb, sheet.summary, { title: sheet.title, subtitle: sheet.subtitle });
    else addReportSheet(wb, sheet);
  }
  await saveWorkbook(wb, name || fileName('dataset'));
}

/** خروجی CSV گزارش */
export function exportReportCSV(report) {
  const head = report.columns.map((c) => c.label);
  const rows = report.rows.map((r) => report.columns.map((c) => {
    const v = r[c.key];
    if (c.type === 'money' || c.type === 'num') return Number(v || 0);
    return v ?? '';
  }));
  download(fileName(report.title).replace('.xlsx', '.csv'), new Blob([toCSV([head, ...rows])], { type: 'text/csv;charset=utf-8' }));
}

/** ساخت HTML گزارش برای چاپ/PDF */
export function reportPrintHTML(report, { business = {} } = {}) {
  const fmtCell = (col, row) => {
    const v = row[col.key];
    if (col.type === 'money') return money(v);
    if (col.type === 'num') return fmt(v);
    if (col.type === 'percent') return `${toFa(Number(v || 0).toFixed(1))}٪`;
    if (col.type === 'date' && v) return jDate(v);
    return esc(v ?? '—');
  };
  return `<div class="invoice-sheet print-a4" dir="rtl">
    <div class="invoice-head">
      <div class="invoice-brand">
        ${business.logo ? `<img src="${esc(business.logo)}" alt="">` : ''}
        <div><h3>${esc(business.name || 'چاو کافی')}</h3><p>${esc(business.address || '')} — ${esc(business.phone || '')}</p></div>
      </div>
      <div class="invoice-meta"><b>${esc(report.title)}</b>
        <div>${esc(report.subtitle || '')}</div>
        <div>تاریخ چاپ: ${jDateLong(new Date().toISOString().slice(0, 10))}</div>
      </div>
    </div>
    ${report.summary?.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin:12px 0">
      ${report.summary.map((s) => `<div class="invoice-box"><div class="t">${esc(s.label)}</div><div class="n">${s.percent ? `${toFa(Number(s.value || 0).toFixed(1))}٪` : money(s.value)}</div></div>`).join('')}
    </div>` : ''}
    <table class="invoice-table" style="margin-top:8px">
      <thead><tr>${report.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${report.rows.length ? report.rows.map((r) => `<tr>${report.columns.map((c) => `<td style="${c.type === 'money' || c.type === 'num' ? 'text-align:left' : ''}">${fmtCell(c, r)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${report.columns.length}" style="text-align:center">داده‌ای موجود نیست</td></tr>`}</tbody>
      ${report.totals && Object.keys(report.totals).length ? `<tfoot><tr>${report.columns.map((c, i) => `<td style="background:#F3EBDD;font-weight:700;${c.type === 'money' || c.type === 'num' ? 'text-align:left' : ''}">${i === 0 ? 'جمع کل' : c.type === 'money' ? money(report.totals[c.key] || 0) : c.type === 'num' ? fmt(report.totals[c.key] || 0) : ''}</td>`).join('')}</tr></tfoot>` : ''}
    </table>
    <div class="invoice-foot"><span>CHAW COFFEE — سامانه مدیریت مالی و بازرگانی چاو کافی</span><span>صفحه ۱</span></div>
  </div>`;
}
