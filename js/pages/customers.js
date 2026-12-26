/* ============================================================
   CHAW COFFEE — مشتریان و CRM: پرونده، مانده حساب، باشگاه مشتریان
   ============================================================ */

import { repo } from '../core/db.js';
import { money, fmt, num, qty, toFa, esc, sortBy, todayISO, pct } from '../core/utils.js';
import { jDate, jDateLong, presetRange } from '../core/jalaali.js';
import {
  icon, card, kpi, table, field, openModal, closeModal, toast, guard, initInputs, fv, fnum, pickValue,
  pageHead, emptyState, confirmDialog, dateValue, paymentStatus, Badges,
} from '../ui/components.js';
import {
  CUSTOMER_TYPES, PRICE_LEVELS, customerTypeLabel, priceLevelLabel, customers, customer, saveCustomer,
  partyBalance, partyEvents, partyStatement, customerCredit, customerStats, addContact, rewordPoints,
  pointsForAmount, loyaltySettings, partyDependencies, deleteParty,
} from '../services/parties.js';
import { recordPayment, fundsBalances, fundForMethod, PAY_METHODS, cheques } from '../services/accounting.js';
import { exportReportExcel, reportPrintHTML } from '../ui/excel.js';
import { printHTML } from '../ui/components.js';
import { getSettings } from '../services/settings.js';

const WHOLESALE_LEVELS = ['wholesale', 'colleague', 'agency', 'special'];

/* ---------------- فرم مشتری ---------------- */
function customerModal(rec, done) {
  openModal({
    title: rec ? `ویرایش ${rec.name}` : 'مشتری جدید', size: 'wide',
    body: `<div class="form-grid">
      ${field({ label: 'نام مشتری / کافه', name: 'cuName', value: rec?.name, required: true, placeholder: 'کافه رست سنتر' })}
      ${field({ label: 'تلفن', name: 'cuPhone', value: rec?.phone, dir: 'ltr' })}
      ${field({ label: 'تلفن دوم', name: 'cuPhone2', value: rec?.phone2, dir: 'ltr' })}
      ${field({ label: 'شهر', name: 'cuCity', value: rec?.city })}
      <label class="fld"><span>نوع مشتری</span><select class="sel" name="cuType">${CUSTOMER_TYPES.map((t) => `<option value="${t.key}" ${rec?.type === t.key ? 'selected' : ''}>${t.label}</option>`).join('')}</select></label>
      <label class="fld"><span>سطح قیمت</span><select class="sel" name="cuLevel">${PRICE_LEVELS.map((l) => `<option value="${l.key}" ${rec?.priceLevel === l.key ? 'selected' : ''}>${l.label}</option>`).join('')}</select></label>
      ${field({ label: 'سقف اعتبار (تومان)', name: 'cuLimit', value: rec?.creditLimit ?? 0, type: 'money', hint: 'صفر = بدون محدودیت' })}
      ${field({ label: 'مهلت تسویه (روز)', name: 'cuSettle', value: rec?.settlementDays ?? 0, type: 'number' })}
      ${field({ label: 'معرف', name: 'cuReferrer', value: rec?.referrer, placeholder: 'نام معرف یا کد' })}
      ${field({ label: 'کد ملی / شناسه', name: 'cuNational', value: rec?.nationalId, dir: 'ltr' })}
      <label class="fld full"><span>آدرس</span><textarea class="inp" name="cuAddress" rows="2">${esc(rec?.address || '')}</textarea></label>
      <label class="fld full"><span>یادداشت</span><input class="inp" name="cuNote" value="${esc(rec?.note || '')}"></label>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="cuSave">ذخیره</button>`,
  });
  const root = document.getElementById('modalRoot');
  root.querySelector('#cuSave').addEventListener('click', () => guard(async () => {
    const saved = await saveCustomer({
      id: rec?.id, name: fv(root, 'cuName'), phone: fv(root, 'cuPhone'), phone2: fv(root, 'cuPhone2'),
      city: fv(root, 'cuCity'), type: fv(root, 'cuType'), priceLevel: fv(root, 'cuLevel'),
      creditLimit: fnum(root, 'cuLimit'), settlementDays: fnum(root, 'cuSettle'),
      referrer: fv(root, 'cuReferrer'), nationalId: fv(root, 'cuNational'),
      address: fv(root, 'cuAddress'), note: fv(root, 'cuNote'),
    });
    closeModal(); toast('مشتری ذخیره شد', 'success');
    if (done) done(saved);
    else { location.hash = `#/customers/${saved.id}`; const { renderRoute } = await import('../app.js'); renderRoute(); }
  }, null));
}

/* ---------------- فهرست ---------------- */
function listView(mode, params) {
  const all = customers();
  const filtered = mode === 'wholesale' ? all.filter((c) => WHOLESALE_LEVELS.includes(c.priceLevel))
    : mode === 'retail' ? all.filter((c) => !WHOLESALE_LEVELS.includes(c.priceLevel)) : all;
  const totalDebt = all.reduce((s, c) => s + Math.max(0, partyBalance('customer', c.id)), 0);
  const over = all.filter((c) => { const cr = customerCredit(c.id); return cr.over; }).length;
  return `
  ${pageHead({
    title: mode === 'wholesale' ? 'مشتریان عمده' : mode === 'retail' ? 'مشتریان خرده' : 'مشتریان',
    sub: 'پرونده کامل، سقف اعتبار و مانده حساب زنده',
    actions: `<button class="btn btn-sm btn-ghost" data-export-cus>${icon('download', 14)} اکسل</button>
      <button class="btn btn-sm btn-primary" data-new-cus>${icon('plus', 14)} مشتری جدید</button>`,
  })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'تعداد مشتریان', value: toFa(all.length), unit: 'نفر', icon: 'users', hint: `${toFa(all.filter((c) => c.active !== false).length)} فعال` })}
    ${kpi({ label: 'مانده مطالبات', value: money(totalDebt), unit: 'تومان', icon: 'wallet', tone: 'danger' })}
    ${kpi({ label: 'مشتریان بدهکار', value: toFa(all.filter((c) => partyBalance('customer', c.id) > 0).length), unit: 'نفر', icon: 'alert' })}
    ${kpi({ label: 'عبور از سقف اعتبار', value: toFa(over), unit: 'نفر', icon: 'shield', tone: over ? 'danger' : 'success' })}
  </div>
  <div class="card" style="padding:12px;margin-bottom:12px">
    <div class="row">
      <input class="inp" id="cuSearch" placeholder="نام، تلفن یا شهر…" style="max-width:280px">
      <select aria-label="نوع مشتری" class="sel" id="cuTypeFilter" style="max-width:180px"><option value="">همه انواع</option>${CUSTOMER_TYPES.map((t) => `<option value="${t.key}">${t.label}</option>`).join('')}</select>
      <select aria-label="وضعیت حساب مشتری" class="sel" id="cuBalFilter" style="max-width:170px"><option value="">همه</option><option value="debt">بدهکار</option><option value="credit">بستانکار</option><option value="zero">تسویه</option></select>
      <div class="btn-row" style="margin-inline-start:auto"><a class="btn btn-sm btn-ghost" href="#/customers/loyalty">باشگاه مشتریان</a><a class="btn btn-sm btn-ghost" href="#/customers/ledger">گردش حساب</a></div>
    </div>
  </div>
  <div id="cuTable">${customerTable(filtered)}</div>`;
}

function customerTable(rows) {
  return table({
    columns: [
      { key: 'name', label: 'مشتری', render: (r) => `<div style="font-weight:600">${esc(r.name)}</div><div class="small muted">${esc(r.phone || '')}</div>` },
      { key: 'type', label: 'نوع', render: (r) => `<span class="badge">${customerTypeLabel(r.type)}</span>` },
      { key: 'priceLevel', label: 'سطح قیمت', render: (r) => `<span class="badge ${WHOLESALE_LEVELS.includes(r.priceLevel) ? 'gold' : 'info'}">${priceLevelLabel(r.priceLevel)}</span>` },
      { key: 'city', label: 'شهر' },
      { key: 'balance', label: 'مانده حساب', render: (r) => { const b = partyBalance('customer', r.id); return `<b class="${b > 0 ? 'text-danger' : b < 0 ? '' : 'muted'}">${money(b)}</b>`; } },
      { key: 'credit', label: 'سقف اعتبار', render: (r) => { const cr = customerCredit(r.id); if (!cr.limit) return '<span class="muted">—</span>'; return `<span class="small">${money(cr.limit)}</span>${cr.over ? ' <span class="badge danger">عبور</span>' : ''}`; } },
      { key: 'points', label: 'امتیاز', type: 'num' },
      { key: 'last', label: 'آخرین خرید', render: (r) => { const st = customerStats(r.id); return st.lastDate ? jDate(st.lastDate) : '—'; } },
    ],
    rows, rowHref: (r) => `#/customers/${r.id}`, empty: 'مشتری‌ای یافت نشد',
  });
}

/* ---------------- پرونده مشتری ---------------- */
function detailView(id) {
  const c = customer(id);
  if (!c) return `<div class="card">${emptyState({ title: 'مشتری یافت نشد', action: '<a class="btn" href="#/customers">فهرست مشتریان</a>' })}</div>`;
  const st = customerStats(id);
  const cr = customerCredit(id);
  const lty = loyaltySettings();
  return `
  ${pageHead({ title: c.name, sub: `${customerTypeLabel(c.type)} — ${priceLevelLabel(c.priceLevel)}${c.city ? ` — ${esc(c.city)}` : ''}`,
    back: '#/customers',
    actions: `<button class="btn btn-sm btn-ghost" data-edit-cus>${icon('edit', 14)} ویرایش</button>
      <button class="btn btn-sm btn-ghost" data-receipt>${icon('download', 14)} دریافت وجه</button>
      <button class="btn btn-sm btn-ghost" data-statement>${icon('print', 14)} صورت‌حساب</button>
      <a class="btn btn-sm btn-primary" href="#/sales/new?type=${WHOLESALE_LEVELS.includes(c.priceLevel) ? 'wholesale' : 'retail'}">${icon('plus', 14)} فروش جدید</a>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'مانده حساب', value: money(st.balance), unit: 'تومان', icon: 'wallet', tone: st.balance > 0 ? 'danger' : 'success' })}
    ${kpi({ label: 'جمع خرید', value: money(st.gross), unit: 'تومان', icon: 'cart', hint: `${toFa(st.count)} فاکتور` })}
    ${kpi({ label: 'سود از این مشتری', value: money(st.profit), unit: 'تومان', icon: 'trend', tone: 'gold' })}
    ${kpi({ label: 'امتیاز باشگاه', value: toFa(c.points || 0), unit: 'امتیاز', icon: 'star', tone: 'info', hint: `ارزش ${money(num(c.points) * lty.pointValue)} تومان` })}
  </div>
  <div class="grid" style="grid-template-columns:minmax(0,1.4fr) minmax(280px,1fr);align-items:start" class="section">
    <div class="stack">
      ${card({
    title: 'فاکتورهای خرید مشتری',
    body: table({
      columns: [
        { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
        { key: 'total', label: 'مبلغ', type: 'money' }, { key: 'paid', label: 'پرداخت', type: 'money' },
        { key: 'due', label: 'مانده', render: (r) => money(Math.max(0, num(r.total) - num(r.paid))) },
        { key: 'status', label: 'وضعیت', render: (r) => paymentStatus(r) },
      ], rows: st.sales, rowHref: (r) => `#/sales/${r.id}`, dense: true, empty: 'خریدی ثبت نشده',
    }),
  })}
      ${card({
    title: 'کالاهای پرمصرف این مشتری',
    body: table({
      columns: [
        { key: 'name', label: 'کالا' }, { key: 'qty', label: 'تعداد', type: 'num' },
        { key: 'unit', label: 'واحد' }, { key: 'amount', label: 'مبلغ خرید', type: 'money' },
        { key: 'count', label: 'تعداد فاکتور', type: 'num' },
      ], rows: st.items.slice(0, 12), dense: true, empty: 'داده‌ای نیست',
    }),
  })}
      ${card({
    title: 'گردش حساب',
    body: table({
      columns: [
        { key: 'date', label: 'تاریخ', type: 'date' }, { key: 'desc', label: 'شرح' },
        { key: 'debit', label: 'بدهکار', type: 'money' }, { key: 'credit', label: 'بستانکار', type: 'money' },
      ], rows: partyStatement('customer', id).rows.slice(-15).reverse(), dense: true, empty: 'گردشی ثبت نشده',
    }),
  })}
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>اطلاعات تماس</h3></div>
        <div class="stack small">
          <div class="row between"><span class="muted">تلفن</span><b dir="ltr">${esc(c.phone || '—')}</b></div>
          <div class="row between"><span class="muted">تلفن دوم</span><b dir="ltr">${esc(c.phone2 || '—')}</b></div>
          <div class="row between"><span class="muted">شهر</span><span>${esc(c.city || '—')}</span></div>
          <div class="row between"><span class="muted">آدرس</span><span>${esc(c.address || '—')}</span></div>
          <div class="row between"><span class="muted">معرف</span><span>${esc(c.referrer || '—')}</span></div>
          <div class="row between"><span class="muted">کد ملی</span><span dir="ltr">${esc(c.nationalId || '—')}</span></div>
          <div class="row between"><span class="muted">تاریخ عضویت</span><span>${c.joinedAt ? jDate(c.joinedAt) : '—'}</span></div>
          <div class="row between"><span class="muted">مهلت تسویه</span><span>${toFa(c.settlementDays || 0)} روز</span></div>
          <div class="row between"><span class="muted">سقف اعتبار</span><span>${cr.limit ? money(cr.limit) : 'بدون محدودیت'}</span></div>
          <div class="row between"><span class="muted">اعتبار باقی‌مانده</span><span>${cr.limit ? money(Math.max(0, cr.available)) : '—'}</span></div>
        </div>
        <div class="divider"></div>
        <label class="fld"><span>امتیاز باشگاه</span>
          <div class="row" style="gap:6px"><input class="inp num" inputmode="decimal" id="ptDelta" placeholder="+ / -"><button class="btn btn-sm btn-gold" data-add-points>ثبت</button></div>
          <span class="hint">هر ۱۰۰٬۰۰۰ تومان خرید = ${toFa(lty.pointsPer100k)} امتیاز · هر امتیاز = ${money(lty.pointValue)} تومان</span></label>
        ${c.active === false ? '<span class="badge danger">غیرفعال</span>' : ''}
        <button class="btn btn-sm btn-danger btn-block" style="margin-top:10px" data-del-cus>${icon('trash', 14)} حذف / غیرفعال‌سازی</button>
      </div>
      <div class="card"><div class="card-head"><h3>پیگیری‌ها</h3><div class="spacer"></div><button class="btn btn-sm btn-ghost" data-add-contact>${icon('plus', 13)}</button></div>
        ${st.contacts.length ? st.contacts.slice(0, 8).map((x) => `<div style="padding:6px 0;border-bottom:1px dashed var(--line)">
          <div class="row between"><b class="small">${esc(x.subject)}</b><span class="small muted">${jDate(x.date)}</span></div>
          <div class="small muted">${esc(x.result || '')}</div></div>`).join('') : '<div class="small muted">پیگیری ثبت نشده است.</div>'}
      </div>
      <div class="card"><div class="card-head"><h3>چک‌ها</h3></div>
        ${st.cheques.length ? st.cheques.slice(0, 6).map((ch) => `<div class="row between" style="padding:4px 0;border-bottom:1px dashed var(--line)">
          <span class="small">${esc(ch.no)} — ${jDate(ch.dueDate)}</span><b>${money(ch.amount)}</b></div>`).join('') : '<div class="small muted">چکی ثبت نشده.</div>'}
      </div>
    </div>
  </div>`;
}

/* ---------------- باشگاه مشتریان ---------------- */
function loyaltyView() {
  const lty = loyaltySettings();
  const list = sortBy(customers(), (c) => -num(c.points));
  const totalPoints = list.reduce((s, c) => s + num(c.points), 0);
  const members = list.filter((c) => num(c.points) > 0);
  return `
  ${pageHead({ title: 'باشگاه مشتریان', sub: 'امتیاز وفاداری بر اساس خرید واقعی', back: '#/customers',
    actions: `<button class="btn btn-sm btn-ghost" data-calibrate>${icon('refresh', 14)} بازمحاسبه امتیازها</button>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'اعضای فعال', value: toFa(members.length), unit: 'نفر', icon: 'star', tone: 'gold' })}
    ${kpi({ label: 'کل امتیازها', value: toFa(fmt(totalPoints)), unit: 'امتیاز', icon: 'chart' })}
    ${kpi({ label: 'ارزش تعهد امتیازها', value: money(totalPoints * num(lty.pointValue)), unit: 'تومان', icon: 'wallet', tone: 'danger' })}
    ${kpi({ label: 'نرخ امتیاز', value: toFa(lty.pointsPer100k), unit: 'هر ۱۰۰ هزار تومان', icon: 'settings', tone: 'info' })}
  </div>
  ${card({
    title: 'رتبه‌بندی مشتریان', body: table({
      columns: [
        { key: 'name', label: 'مشتری' }, { key: 'type', label: 'نوع', render: (r) => customerTypeLabel(r.type) },
        { key: 'points', label: 'امتیاز', type: 'num' },
        { key: 'val', label: 'ارزش امتیاز', render: (r) => money(num(r.points) * num(lty.pointValue)) },
        { key: 'gross', label: 'جمع خرید', render: (r) => money(customerStats(r.id).gross) },
        { key: 'rank', label: 'سطح', render: (r) => { const p = num(r.points); return `<span class="badge ${p >= 100 ? 'gold' : p >= 30 ? 'success' : 'info'}">${p >= 100 ? 'طلایی' : p >= 30 ? 'نقره‌ای' : 'برنزی'}</span>`; } },
      ], rows: list, rowHref: (r) => `#/customers/${r.id}`,
    }),
  })}`;
}

/* ---------------- گردش حساب‌ها ---------------- */
function ledgerView() {
  const list = sortBy(customers(), (c) => -partyBalance('customer', c.id));
  return `
  ${pageHead({ title: 'گردش حساب مشتریان', sub: 'دفتر معین طرف حساب‌ها', back: '#/customers',
    actions: `<button class="btn btn-sm btn-ghost" data-export-ledger>${icon('download', 14)} اکسل</button>` })}
  ${card({
    title: 'مانده حساب‌ها', body: table({
      columns: [
        { key: 'name', label: 'مشتری' },
        { key: 'debit', label: 'جمع بدهکار', render: (r) => money(partyStatement('customer', r.id).debit) },
        { key: 'credit', label: 'جمع بستانکار', render: (r) => money(partyStatement('customer', r.id).credit) },
        { key: 'balance', label: 'مانده', render: (r) => `<b class="${partyBalance('customer', r.id) > 0 ? 'text-danger' : ''}">${money(partyBalance('customer', r.id))}</b>` },
        { key: 'limit', label: 'سقف اعتبار', render: (r) => r.creditLimit ? money(r.creditLimit) : '—' },
        { key: 'over', label: 'وضعیت', render: (r) => { const cr = customerCredit(r.id); return cr.over ? '<span class="badge danger">عبور از سقف</span>' : partyBalance('customer', r.id) > 0 ? '<span class="badge gold">بدهکار</span>' : '<span class="badge success">تسویه</span>'; } },
      ], rows: list, rowHref: (r) => `#/customers/${r.id}`,
    }),
  })}`;
}

/* ---------------- صفحه ---------------- */
export const page = {
  title: 'مشتریان',

  render(params) {
    const sub = params.segments[0] || '';
    if (!sub) return { title: 'مشتریان', subtitle: 'پرونده و مانده حساب', html: listView('all', params) };
    if (sub === 'wholesale') return { title: 'مشتریان عمده', subtitle: 'کافه‌ها، فروشگاه‌ها و نمایندگان', html: listView('wholesale', params) };
    if (sub === 'retail') return { title: 'مشتریان خرده', subtitle: 'مشتریان نهایی', html: listView('retail', params) };
    if (sub === 'loyalty') return { title: 'باشگاه مشتریان', subtitle: 'امتیاز و رتبه‌بندی', html: loyaltyView() };
    if (sub === 'ledger') return { title: 'گردش حساب', subtitle: 'دفتر معین مشتریان', html: ledgerView() };
    const c = repo.get('customers', sub);
    if (c) return { title: c.name, subtitle: customerTypeLabel(c.type), html: detailView(sub) };
    return { title: 'مشتریان', subtitle: '', html: listView('all', params) };
  },

  mount(root, params) {
    const sub = params.segments[0] || '';
    if (['', 'wholesale', 'retail'].includes(sub)) {
      root.querySelector('[data-new-cus]')?.addEventListener('click', () => customerModal(null));
      const mode = sub === 'wholesale' ? 'wholesale' : sub === 'retail' ? 'retail' : 'all';
      const draw = () => {
        const q = (root.querySelector('#cuSearch')?.value || '').toLowerCase();
        const t = root.querySelector('#cuTypeFilter')?.value || '';
        const b = root.querySelector('#cuBalFilter')?.value || '';
        let rows = customers();
        if (mode === 'wholesale') rows = rows.filter((c) => WHOLESALE_LEVELS.includes(c.priceLevel));
        if (mode === 'retail') rows = rows.filter((c) => !WHOLESALE_LEVELS.includes(c.priceLevel));
        if (q) rows = rows.filter((c) => `${c.name} ${c.phone} ${c.city}`.toLowerCase().includes(q));
        if (t) rows = rows.filter((c) => c.type === t);
        if (b === 'debt') rows = rows.filter((c) => partyBalance('customer', c.id) > 0);
        if (b === 'credit') rows = rows.filter((c) => partyBalance('customer', c.id) < 0);
        if (b === 'zero') rows = rows.filter((c) => Math.abs(partyBalance('customer', c.id)) < 1);
        rows = sortBy(rows, (c) => -partyBalance('customer', c.id));
        root.querySelector('#cuTable').innerHTML = customerTable(rows);
        root.querySelectorAll('[data-href]').forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.href; }));
      };
      ['#cuSearch', '#cuTypeFilter', '#cuBalFilter'].forEach((s) => {
        root.querySelector(s)?.addEventListener('input', draw);
        root.querySelector(s)?.addEventListener('change', draw);
      });
      draw();
      root.querySelector('[data-export-cus]')?.addEventListener('click', () => guard(async () => {
        const rows = customers().map((c) => ({ ...c, balance: partyBalance('customer', c.id), typeName: customerTypeLabel(c.type), levelName: priceLevelLabel(c.priceLevel) }));
        await exportReportExcel({
          title: 'فهرست مشتریان', subtitle: `${toFa(rows.length)} مشتری`,
          columns: [
            { key: 'name', label: 'نام' }, { key: 'phone', label: 'تلفن' }, { key: 'city', label: 'شهر' },
            { key: 'typeName', label: 'نوع' }, { key: 'levelName', label: 'سطح قیمت' },
            { key: 'balance', label: 'مانده', type: 'money' }, { key: 'creditLimit', label: 'سقف اعتبار', type: 'money' },
            { key: 'points', label: 'امتیاز', type: 'num' },
          ], rows, totals: { balance: rows.reduce((s, r) => s + num(r.balance), 0) },
        });
        toast('فایل اکسل ساخته شد', 'success');
      }, null));
      return;
    }
    if (sub === 'loyalty') {
      root.querySelector('[data-calibrate]')?.addEventListener('click', () => guard(async () => {
        if (!(await confirmDialog({ title: 'بازمحاسبه امتیازها', text: 'امتیاز همه مشتریان بر اساس جمع خرید واقعی بازنویسی شود؟' }))) return;
        let n = 0;
        for (const c of customers()) {
          const st = customerStats(c.id);
          const target = pointsForAmount(st.net);
          const delta = target - num(c.points);
          if (delta !== 0) { await rewordPoints(c.id, delta, 'بازمحاسبه بر اساس خرید'); n++; }
        }
        toast(`${toFa(n)} مشتری به‌روزرسانی شد`, 'success');
        const { renderRoute } = await import('../app.js'); renderRoute();
      }, null));
      return;
    }
    if (sub === 'ledger') {
      root.querySelector('[data-export-ledger]')?.addEventListener('click', () => guard(async () => {
        const rows = customers().map((c) => ({ name: c.name, debit: partyStatement('customer', c.id).debit, credit: partyStatement('customer', c.id).credit, balance: partyBalance('customer', c.id) }));
        await exportReportExcel({
          title: 'مانده حساب مشتریان', subtitle: `تاریخ ${jDate(todayISO())}`,
          columns: [{ key: 'name', label: 'مشتری' }, { key: 'debit', label: 'بدهکار', type: 'money' }, { key: 'credit', label: 'بستانکار', type: 'money' }, { key: 'balance', label: 'مانده', type: 'money' }],
          rows, totals: { debit: rows.reduce((s, r) => s + r.debit, 0), credit: rows.reduce((s, r) => s + r.credit, 0), balance: rows.reduce((s, r) => s + r.balance, 0) },
        });
        toast('فایل اکسل ساخته شد', 'success');
      }, null));
      return;
    }
    // پرونده مشتری
    const c = repo.get('customers', sub);
    if (!c) return;
    root.querySelector('[data-edit-cus]')?.addEventListener('click', () => customerModal(c, () => import('../app.js').then((m) => m.renderRoute())));
    root.querySelector('[data-receipt]')?.addEventListener('click', () => receiptModal(c));
    root.querySelector('[data-statement]')?.addEventListener('click', () => {
      const st = partyStatement('customer', c.id);
      const html = reportPrintHTML({
        title: `صورت‌حساب ${c.name}`, subtitle: `مانده ${money(partyBalance('customer', c.id))} تومان — ${jDate(todayISO())}`,
        columns: [
          { key: 'date', label: 'تاریخ' }, { key: 'desc', label: 'شرح' },
          { key: 'debit', label: 'بدهکار', type: 'money' }, { key: 'credit', label: 'بستانکار', type: 'money' }, { key: 'balance', label: 'مانده', type: 'money' },
        ], rows: st.rows,
        totals: { debit: st.debit, credit: st.credit },
      }, { business: getSettings().business });
      printHTML(html);
    });
    root.querySelector('[data-add-points]')?.addEventListener('click', () => guard(async () => {
      const delta = fnum(root, 'ptDelta');
      if (!delta) throw new Error('مقدار امتیاز را وارد کنید');
      await rewordPoints(c.id, delta, 'تنظیم دستی توسط کاربر');
      toast('امتیاز ثبت شد', 'success');
      const { renderRoute } = await import('../app.js'); renderRoute();
    }, null));
    root.querySelector('[data-add-contact]')?.addEventListener('click', () => {
      openModal({
        title: 'ثبت پیگیری', size: 'slim',
        body: `<div class="stack">
          ${field({ label: 'موضوع', name: 'ctSubject', required: true })}
          <label class="fld"><span>نتیجه / توضیح</span><textarea class="inp" name="ctResult" rows="2"></textarea></label>
          <label class="fld"><span>پیگیری بعدی</span><input class="inp" data-jdate name="ctNext"></label>
        </div>`,
        footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="ctSave">ثبت</button>`,
      });
      const mr = document.getElementById('modalRoot');
      initInputs(mr);
      mr.querySelector('#ctSave').addEventListener('click', () => guard(async () => {
        await addContact(c.id, { subject: fv(mr, 'ctSubject'), result: fv(mr, 'ctResult'), nextDate: dateValue(mr, 'ctNext') });
        closeModal(); toast('پیگیری ثبت شد', 'success');
        const { renderRoute } = await import('../app.js'); renderRoute();
      }, null));
    });
    root.querySelector('[data-del-cus]')?.addEventListener('click', () => guard(async () => {
      const deps = partyDependencies('customer', c.id);
      if (deps.length) { toast(`این مشتری ${deps.join('، ')} دارد و قابل حذف نیست؛ غیرفعال می‌شود`, 'error'); }
      if (!(await confirmDialog({ title: 'حذف مشتری', text: 'در صورت نداشتن سند، مشتری غیرفعال می‌شود.', danger: true }))) return;
      await deleteParty('customer', c.id);
      toast('مشتری غیرفعال شد', 'success');
      location.hash = '#/customers';
      const { renderRoute } = await import('../app.js'); renderRoute();
    }, null));
  },
};

/* ---------------- دریافت وجه ---------------- */
function receiptModal(c) {
  const bal = partyBalance('customer', c.id);
  openModal({
    title: `دریافت وجه از ${c.name}`, size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <div class="row between"><span class="small muted">مانده بدهی</span><b>${money(bal)} تومان</b></div>
      <label class="fld"><span>روش دریافت</span><select class="sel" id="rcM">${PAY_METHODS.map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
      <label class="fld"><span>حساب</span><select class="sel" id="rcF">${fundsBalances().map((f) => `<option value="${f.id}">${esc(f.name)} (${money(f.balance)})</option>`).join('')}</select></label>
      <label class="fld"><span>مبلغ</span><input class="inp money" inputmode="numeric" data-money id="rcA" value="${toFa(fmt(Math.max(0, bal)))}"></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="rcD" value="${jDate(todayISO(), false)}"></label>
      <div id="rcCh" style="display:none" class="form-grid">
        <label class="fld"><span>شماره چک</span><input class="inp" id="rcNo" dir="ltr"></label>
        <label class="fld"><span>سررسید</span><input class="inp" data-jdate id="rcDue"></label>
      </div>
      <div class="hint">وصول مطالبات قدیمی فروش جدید نیست و درآمد جدید ایجاد نمی‌کند.</div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="rcSave">ثبت دریافت</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const m = root.querySelector('#rcM');
  m.addEventListener('change', () => { root.querySelector('#rcCh').style.display = m.value === 'cheque' ? 'grid' : 'none'; });
  root.querySelector('#rcSave').addEventListener('click', () => guard(async () => {
    const method = m.value;
    const amount = fnum(root, 'rcA');
    const data = {
      direction: 'in', partyType: 'customer', partyId: c.id, amount, method,
      fundId: root.querySelector('#rcF').value, date: dateValue(root, 'rcD'), refType: 'manual',
      note: 'دریافت وجه از مشتری',
    };
    if (method === 'cheque') {
      const due = dateValue(root, 'rcDue');
      if (!due) throw new Error('تاریخ سررسید چک لازم است');
      data.cheque = { no: root.querySelector('#rcNo').value.trim(), dueDate: due };
      data.fundId = '';
    }
    await recordPayment(data);
    closeModal(); toast('دریافت ثبت شد', 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}
