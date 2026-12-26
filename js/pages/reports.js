/* ============================================================
   CHAW COFFEE — مرکز گزارش‌ها: ۲۵ گزارش با فیلتر و خروجی واقعی
   ============================================================ */

import { repo } from '../core/db.js';
import { money, fmt, num, toFa, esc, sortBy, todayISO } from '../core/utils.js';
import { jDate, presetRange, jalaliMonthRange } from '../core/jalaali.js';
import {
  icon, card, kpi, table, field, openModal, closeModal, toast, guard, initInputs, fv,
  pageHead, emptyState, printHTML, dateValue, rangeFilter, bindRange,
} from '../ui/components.js';
import { REPORTS, buildReport } from '../services/reports.js';
import { customers, suppliers } from '../services/parties.js';
import { products, brands, categories } from '../services/catalog.js';
import { EXPENSE_CATEGORIES } from '../core/accounts.js';
import { PAY_METHODS } from '../services/accounting.js';
import { getSettings } from '../services/settings.js';
import { exportReportExcel, exportReportCSV, reportPrintHTML } from '../ui/excel.js';

/* گزارش‌ها بر اساس گروه و فیلترهای پشتیبانی‌شده */
const FILTERS = {
  'sales-daily': ['customer', 'type', 'method'],
  'sales-monthly': [],
  'sales-wholesale': ['customer'],
  'sales-retail': ['customer'],
  'seller-performance': [],
  'profit-product': ['category', 'brand'],
  'profit-category': [],
  'profit-equipment': [],
  'customer-performance': ['customer'],
  'customer-debt': [],
  'overdue-receivables': [],
  'supplier-debt': [],
  purchases: ['supplier', 'product'],
  inventory: ['category', 'brand', 'kind'],
  'inventory-value': [],
  'slow-moving': [],
  'best-sellers': ['category', 'brand'],
  'cash-flow': [],
  'bank-report': [],
  cheques: [],
  'profit-loss': [],
  'trial-balance': [],
  'balance-sheet': [],
  'cash-flow-statement': [],
  expenses: ['method', 'expenseCategory'],
};

const GROUPS = ['فروش', 'سود', 'مشتریان', 'تأمین‌کنندگان', 'خرید', 'انبار', 'مالی'];

function groupOf(key) { return REPORTS[key]?.group || 'سایر'; }

function reportKeys() { return Object.keys(REPORTS).sort((a, b) => GROUPS.indexOf(groupOf(a)) - GROUPS.indexOf(groupOf(b))); }

/* ---------------- مرکز گزارش‌ها ---------------- */
function centerView() {
  const keys = reportKeys();
  const counts = {};
  for (const k of keys) counts[groupOf(k)] = (counts[groupOf(k)] || 0) + 1;
  const month = presetRange('month');
  const pl = buildReport('profit-loss', month);
  return `
  ${pageHead({ title: 'گزارش‌ها', sub: 'همه گزارش‌ها از داده واقعی، با خروجی اکسل، CSV، PDF و چاپ',
    actions: `<button class="btn btn-sm btn-ghost" data-quick-export>${icon('download', 14)} خروجی جامع ماه</button>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'تعداد گزارش', value: toFa(keys.length), unit: 'گزارش', icon: 'chart' })}
    ${kpi({ label: 'گروه‌های گزارش', value: toFa(Object.keys(counts).length), unit: 'گروه', icon: 'tag', tone: 'info' })}
    ${kpi({ label: 'فروش ماه', value: money(pl.rows.find((r) => /فروش خالص|جمع درآمد/.test(r.name || ''))?.value || 0), unit: 'تومان', icon: 'cart', tone: 'gold' })}
    ${kpi({ label: 'دوره پیش‌فرض', value: 'ماه جاری', unit: jalaliMonthRange(todayISO()).from ? jDate(jalaliMonthRange(todayISO()).from) : '', icon: 'calendar' })}
  </div>
  <div class="card" style="padding:12px;margin-bottom:14px">
    <div class="row"><input class="inp" id="rpSearch" placeholder="جست‌وجوی گزارش…" style="max-width:320px">
      <span class="small muted" style="margin-inline-start:auto">برای دیدن هر گزارش، روی آن کلیک کنید. فیلترها در صفحه هر گزارش در دسترس است.</span></div>
  </div>
  <div id="rpList">
    ${GROUPS.map((g) => `<div class="card section rp-group" data-group="${g}">
      <div class="card-head"><h3>${g}</h3><div class="spacer"></div><span class="small muted">${toFa(counts[g] || 0)} گزارش</span></div>
      <div class="report-grid">
        ${keys.filter((k) => groupOf(k) === g).map((k) => `<a class="report-card" href="#/reports/${k}">
          <span class="ico">${icon(reportIcon(k), 18)}</span>
          <span class="t">${esc(REPORTS[k].label)}</span>
          <span class="s">${esc(reportHint(k))}</span>
        </a>`).join('')}
      </div>
    </div>`).join('')}
  </div>`;
}

function reportIcon(k) {
  if (k.includes('profit') || k.includes('loss')) return 'trend';
  if (k.includes('customer')) return 'users';
  if (k.includes('supplier')) return 'truck';
  if (k.includes('inventory') || k.includes('slow') || k.includes('best')) return 'layers';
  if (k.includes('cash') || k.includes('bank') || k.includes('cheque')) return 'wallet';
  if (k.includes('balance') || k.includes('trial')) return 'book';
  if (k.includes('expense')) return 'receipt';
  return 'chart';
}

function reportHint(k) {
  return ({
    'sales-daily': 'ریز فاکتورها با تخفیف، مالیات و مانده',
    'sales-monthly': 'روند ۱۲ ماه فروش، خرید و سود',
    'sales-wholesale': 'فروش به کافه‌ها و همکاران',
    'sales-retail': 'فروش خرده و مشتری نهایی',
    'seller-performance': 'فروش و سود هر فروشنده',
    'profit-product': 'سود واقعی هر کالا با بهای تمام‌شده',
    'profit-category': 'مقایسه سود دسته‌ها',
    'profit-equipment': 'سود دستگاه‌ها و درآمد خدمات',
    'customer-performance': 'خرید، دریافت و مانده هر مشتری',
    'customer-debt': 'مانده بدهی و عبور از سقف اعتبار',
    'overdue-receivables': 'فاکتورهای سررسید گذشته',
    'supplier-debt': 'بدهی و گردش تأمین‌کنندگان',
    purchases: 'فاکتورهای خرید با کرایه و مالیات',
    inventory: 'موجودی و ارزش‌گذاری لحظه‌ای',
    'inventory-value': 'ارزش انبار به تفکیک نوع کالا',
    'slow-moving': 'کالاهای کم‌گردش',
    'best-sellers': 'پرفروش‌ترین کالاها',
    'cash-flow': 'ورود و خروج نقدی دوره',
    'bank-report': 'گردش حساب‌های بانکی',
    cheques: 'چک‌های در جریان و وصول‌شده',
    'profit-loss': 'سود و زیان با تفکیک ناخالص/عملیاتی/خالص',
    'trial-balance': 'توازن دفاتر و مانده حساب‌ها',
    'balance-sheet': 'دارایی، بدهی و سرمایه',
    'cash-flow-statement': 'صورت جریان‌های نقدی',
    expenses: 'هزینه‌ها به تفکیک دسته',
  })[k] || '';
}

/* ---------------- صفحه گزارش ---------------- */
function reportView(key, params) {
  if (!REPORTS[key]) return `<div class="card">${emptyState({ title: 'گزارش یافت نشد', action: '<a class="btn btn-primary" href="#/reports">مرکز گزارش‌ها</a>' })}</div>`;
  const def = REPORTS[key];
  const range = presetRange(params.query.get('range') || 'month');
  const filters = FILTERS[key] || [];
  let report;
  try {
    report = buildReport(key, {
      from: range.from, to: range.to,
      customerId: params.query.get('customer') || '',
      supplierId: params.query.get('supplier') || '',
      productId: params.query.get('product') || '',
      categoryId: params.query.get('category') || '',
      brandId: params.query.get('brand') || '',
      type: params.query.get('type') || '',
      method: params.query.get('method') || '',
      category: params.query.get('expenseCategory') || '',
      kind: params.query.get('kind') || '',
    });
  } catch (e) {
    return `<div class="card">${emptyState({ title: 'خطا در ساخت گزارش', text: esc(e.message), action: '<a class="btn" href="#/reports">بازگشت</a>' })}</div>`;
  }
  const rows = report.rows || [];
  return `
  ${pageHead({
    title: def.label, sub: report.subtitle || '', back: '#/reports',
    actions: `<button class="btn btn-sm btn-ghost" data-rp-print>${icon('print', 14)} PDF / چاپ</button>
      <button class="btn btn-sm btn-ghost" data-rp-csv>${icon('download', 14)} CSV</button>
      <button class="btn btn-sm btn-primary" data-rp-excel>${icon('download', 14)} اکسل</button>`,
  })}
  <div class="card" style="padding:12px;margin-bottom:12px">
    <form id="rpFilter" class="row" style="align-items:flex-end;gap:8px;flex-wrap:wrap">
      <label class="fld" style="max-width:200px"><span>بازه</span><select class="sel" name="range">
        <option value="today" ${params.query.get('range') === 'today' ? 'selected' : ''}>امروز</option>
        <option value="week" ${params.query.get('range') === 'week' ? 'selected' : ''}>این هفته</option>
        <option value="month" ${!params.query.get('range') || params.query.get('range') === 'month' ? 'selected' : ''}>این ماه</option>
        <option value="prevMonth" ${params.query.get('range') === 'prevMonth' ? 'selected' : ''}>ماه گذشته</option>
        <option value="quarter" ${params.query.get('range') === 'quarter' ? 'selected' : ''}>۳ ماه</option>
        <option value="half" ${params.query.get('range') === 'half' ? 'selected' : ''}>۶ ماه</option>
        <option value="year" ${params.query.get('range') === 'year' ? 'selected' : ''}>سال</option>
      </select></label>
      ${filters.includes('customer') ? `<label class="fld" style="max-width:200px"><span>مشتری</span><select class="sel" name="customer"><option value="">همه</option>${customers().map((c) => `<option value="${c.id}" ${params.query.get('customer') === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}
      ${filters.includes('supplier') ? `<label class="fld" style="max-width:200px"><span>تأمین‌کننده</span><select class="sel" name="supplier"><option value="">همه</option>${suppliers().map((s) => `<option value="${s.id}" ${params.query.get('supplier') === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
      ${filters.includes('product') ? `<label class="fld" style="max-width:200px"><span>کالا</span><select class="sel" name="product"><option value="">همه</option>${products().map((p) => `<option value="${p.id}" ${params.query.get('product') === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}
      ${filters.includes('category') ? `<label class="fld" style="max-width:180px"><span>دسته</span><select class="sel" name="category"><option value="">همه</option>${categories().map((c) => `<option value="${c.id}" ${params.query.get('category') === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}
      ${filters.includes('brand') ? `<label class="fld" style="max-width:170px"><span>برند</span><select class="sel" name="brand"><option value="">همه</option>${brands().map((b) => `<option value="${b.id}" ${params.query.get('brand') === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>` : ''}
      ${filters.includes('type') ? `<label class="fld" style="max-width:150px"><span>نوع فروش</span><select class="sel" name="type"><option value="">همه</option><option value="wholesale" ${params.query.get('type') === 'wholesale' ? 'selected' : ''}>عمده</option><option value="retail" ${params.query.get('type') === 'retail' ? 'selected' : ''}>خرده</option></select></label>` : ''}
      ${filters.includes('method') ? `<label class="fld" style="max-width:160px"><span>روش پرداخت</span><select class="sel" name="method"><option value="">همه</option>${PAY_METHODS.map((m) => `<option value="${m.key}" ${params.query.get('method') === m.key ? 'selected' : ''}>${m.label}</option>`).join('')}</select></label>` : ''}
      ${filters.includes('expenseCategory') ? `<label class="fld" style="max-width:190px"><span>دسته هزینه</span><select class="sel" name="expenseCategory"><option value="">همه</option>${EXPENSE_CATEGORIES.map((c) => `<option value="${c.key}" ${params.query.get('expenseCategory') === c.key ? 'selected' : ''}>${c.name}</option>`).join('')}</select></label>` : ''}
      ${filters.includes('kind') ? `<label class="fld" style="max-width:170px"><span>نوع کالا</span><select class="sel" name="kind"><option value="">همه</option><option value="coffee" ${params.query.get('kind') === 'coffee' ? 'selected' : ''}>قهوه</option><option value="consumable" ${params.query.get('kind') === 'consumable' ? 'selected' : ''}>مصرفی</option><option value="equipment" ${params.query.get('kind') === 'equipment' ? 'selected' : ''}>تجهیزات</option><option value="part" ${params.query.get('kind') === 'part' ? 'selected' : ''}>قطعه</option></select></label>` : ''}
      <button class="btn btn-sm btn-primary" type="submit">${icon('filter', 14)} اعمال</button>
      <a class="btn btn-sm btn-ghost" href="#/reports/${key}">حذف فیلترها</a>
    </form>
  </div>
  <div class="grid grid-4 section">
    ${kpi({ label: 'تعداد ردیف', value: toFa(rows.length), unit: 'ردیف', icon: 'list' })}
    ${Object.entries(report.totals || {}).slice(0, 3).map(([k, v]) => {
    const col = (report.columns || []).find((c) => c.key === k);
    return kpi({ label: `جمع ${col?.label || k}`, value: col?.type === 'money' ? money(v) : toFa(fmt(v)), unit: col?.type === 'money' ? 'تومان' : '', icon: 'sigma', tone: 'gold' });
  }).join('')}
  </div>
  <div class="section" id="rpBody">
    ${table({
    columns: (report.columns || []).map((c) => ({ key: c.key, label: c.label, type: c.type })), rows, dense: true,
    empty: 'داده‌ای در این بازه وجود ندارد',
  })}
    ${report.totals && Object.keys(report.totals).length ? `<div class="card" style="margin-top:10px"><div class="row between"><b>جمع کل</b>
      <div class="row" style="gap:14px">${Object.entries(report.totals).map(([k, v]) => {
    const col = (report.columns || []).find((c) => c.key === k);
    return `<span class="small"><span class="muted">${col?.label || k}:</span> <b>${col?.type === 'money' ? money(v) : toFa(fmt(v))}</b></span>`;
  }).join('')}</div></div></div>` : ''}
    ${report.extraTable ? `<div class="card" style="margin-top:12px"><div class="card-head"><h3>${esc(report.extraTable.title)}</h3></div>
      ${table({ columns: report.extraTable.columns.map((c) => ({ key: c.key, label: c.label, type: c.type })), rows: report.extraTable.rows, dense: true })}</div>` : ''}
    ${report.breakdown ? `<div class="card" style="margin-top:12px"><div class="card-head"><h3>تفکیک</h3></div>
      ${table({ columns: [{ key: 'name', label: 'دسته' }, { key: 'value', label: 'مبلغ', type: 'money' }], rows: report.breakdown, dense: true })}</div>` : ''}
  </div>`;
}

/* ---------------- خروجی‌ها ---------------- */
function currentReport(key, params) {
  const range = presetRange(params.query.get('range') || 'month');
  return buildReport(key, {
    from: range.from, to: range.to,
    customerId: params.query.get('customer') || '', supplierId: params.query.get('supplier') || '',
    productId: params.query.get('product') || '', categoryId: params.query.get('category') || '',
    brandId: params.query.get('brand') || '', type: params.query.get('type') || '',
    method: params.query.get('method') || '', category: params.query.get('expenseCategory') || '',
    kind: params.query.get('kind') || '',
  });
}

function exportExcel(key, report) {
  return exportReportExcel({
    title: report.title || REPORTS[key].label,
    subtitle: report.subtitle || '',
    columns: report.columns || [],
    rows: report.rows || [],
    totals: report.totals || {},
  });
}

function printPdf(report) {
  const html = reportPrintHTML({
    title: report.title || 'گزارش',
    subtitle: report.subtitle || '',
    columns: report.columns || [],
    rows: report.rows || [],
    totals: report.totals || {},
  }, { business: getSettings().business });
  printHTML(html);
}

/* ---------------- صفحه ---------------- */
export const page = {
  title: 'گزارش‌ها',

  render(params) {
    const key = params.segments[0] || '';
    if (!key) return { title: 'مرکز گزارش‌ها', subtitle: 'گزارش‌های مدیریتی و مالی', html: centerView() };
    if (!REPORTS[key]) return { title: 'گزارش', subtitle: '', html: reportView(key, params) };
    return { title: REPORTS[key].label, subtitle: `${groupOf(key)} — گزارش`, html: reportView(key, params) };
  },

  mount(root, params) {
    const key = params.segments[0] || '';
    if (!key) {
      root.querySelector('#rpSearch')?.addEventListener('input', (e) => {
        const q = e.target.value.trim();
        root.querySelectorAll('.rp-group').forEach((g) => {
          let shown = 0;
          g.querySelectorAll('.report-card').forEach((c) => {
            const hit = !q || c.textContent.includes(q);
            c.style.display = hit ? '' : 'none';
            if (hit) shown++;
          });
          g.style.display = shown ? '' : 'none';
        });
      });
      root.querySelector('[data-quick-export]')?.addEventListener('click', () => guard(async () => {
        const range = presetRange('month');
        const report = buildReport('profit-loss', range);
        await exportReportExcel({
          title: 'گزارش جامع ماه', subtitle: report.subtitle,
          columns: report.columns, rows: report.rows, totals: report.totals,
        });
        toast('خروجی جامع ماه ساخته شد', 'success');
      }, null));
      return;
    }
    root.querySelector('#rpFilter')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!(e.currentTarget || e.target)) return;
      const fd = new FormData(e.currentTarget || e.target);
      const q = new URLSearchParams();
      for (const [k, v] of fd.entries()) if (v) q.set(k, v);
      location.hash = `#/reports/${key}${q.toString() ? `?${q}` : ''}`;
    });
    const report = (() => { try { return currentReport(key, params); } catch { return null; } })();
    if (!report) return;
    root.querySelector('[data-rp-excel]')?.addEventListener('click', () => guard(async () => {
      await exportExcel(key, report);
      toast('فایل اکسل با فرمول و جمع ساخته شد', 'success');
    }, null));
    root.querySelector('[data-rp-csv]')?.addEventListener('click', () => {
      exportReportCSV({
        title: report.title || '', columns: report.columns || [], rows: report.rows || [],
      });
      toast('فایل CSV دانلود شد', 'success');
    });
    root.querySelector('[data-rp-print]')?.addEventListener('click', () => printPdf(report));
  },
};
