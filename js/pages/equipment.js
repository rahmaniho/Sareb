/* ============================================================
   CHAW COFFEE — تجهیزات: دستگاه‌های سریال‌دار، گارانتی، قطعات، خدمات
   ============================================================ */

import { repo } from '../core/db.js';
import { money, fmt, num, qty, toFa, esc, sortBy, todayISO, pct } from '../core/utils.js';
import { jDate, jDateLong, parseDateInput } from '../core/jalaali.js';
import {
  icon, card, kpi, table, field, openModal, closeModal, toast, guard, initInputs, fv, fnum, pickValue,
  pageHead, emptyState, confirmDialog, dateValue, paymentStatus,
} from '../ui/components.js';
import {
  EQUIPMENT_STATUS, TICKET_TYPES, TICKET_STATUS, equipmentStatusLabel, ticketTypeLabel, ticketStatusLabel,
  equipmentUnits, serviceTickets, equipmentUnit, saveEquipmentUnit, warrantyStatus, expiringWarranties,
  equipmentServiceHistory, planTicket, saveTicket, closeTicket, equipmentStats,
} from '../services/equipment.js';
import { products, activeProducts, warehouses, searchProducts, categoryName } from '../services/catalog.js';
import { stockIn, saleUnits, totalStock } from '../services/inventory.js';
import { customers, customer, partyBalance } from '../services/parties.js';
import { fundsBalances, fundForMethod, PAY_METHODS } from '../services/accounting.js';
import { exportReportExcel } from '../ui/excel.js';

/* ---------------- دستگاه‌ها ---------------- */
function unitsView() {
  const stats = equipmentStats();
  return `
  ${pageHead({ title: 'دستگاه‌ها و شماره سریال', sub: 'هر دستگاه با سریال، خرید، فروش و گارانتی مرتبط است',
    actions: `<button class="btn btn-sm btn-ghost" data-export-eq>${icon('download', 14)} اکسل</button>
      <button class="btn btn-sm btn-primary" data-new-unit>${icon('plus', 14)} ثبت دستگاه</button>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'کل دستگاه‌ها', value: toFa(stats.total), unit: 'دستگاه', icon: 'machine' })}
    ${kpi({ label: 'موجود در انبار', value: toFa(stats.inStock), unit: 'دستگاه', icon: 'box', tone: 'info' })}
    ${kpi({ label: 'فروخته‌شده', value: toFa(stats.sold), unit: 'دستگاه', icon: 'cart', tone: 'gold', hint: `فروش ${money(stats.revenue)} تومان` })}
    ${kpi({ label: 'گارانتی فعال', value: toFa(stats.warrantiesActive), unit: 'دستگاه', icon: 'shield', tone: 'success', hint: `${toFa(stats.warrantiesSoon)} نزدیک پایان` })}
  </div>
  <div class="card" style="padding:12px;margin-bottom:12px">
    <div class="row"><input class="inp" id="eqSearch" placeholder="سریال، مدل یا مشتری…" style="max-width:280px">
      <select aria-label="وضعیت دستگاه" class="sel" id="eqStatus" style="max-width:190px"><option value="">همه وضعیت‌ها</option>${EQUIPMENT_STATUS.map((s) => `<option value="${s.key}">${s.label}</option>`).join('')}</select>
      <div class="btn-row" style="margin-inline-start:auto"><a class="btn btn-sm btn-ghost" href="#/equipment/warranties">گارانتی</a><a class="btn btn-sm btn-ghost" href="#/equipment/service">خدمات</a></div></div>
  </div>
  <div id="eqTable"></div>`;
}

function unitsTable(rows) {
  return table({
    columns: [
      { key: 'name', label: 'دستگاه' },
      { key: 'serial', label: 'سریال', render: (r) => `<span dir="ltr" class="mono">${esc(r.serial)}</span>` },
      { key: 'model', label: 'مدل' },
      { key: 'status', label: 'وضعیت', render: (r) => `<span class="badge ${r.status === 'in_stock' ? 'info' : r.status === 'sold' || r.status === 'installed' ? 'success' : r.status === 'repair' ? 'gold' : 'danger'}">${equipmentStatusLabel(r.status)}</span>` },
      { key: 'customerName', label: 'مشتری', render: (r) => esc(r.customerName || '—') },
      { key: 'saleNo', label: 'فاکتور فروش', render: (r) => r.saleNo ? `<a href="#/sales/${r.saleId}">${esc(r.saleNo)}</a>` : '—' },
      { key: 'warrantyEnd', label: 'پایان گارانتی', type: 'date' },
      { key: 'w', label: 'گارانتی', render: (r) => { const w = warrantyStatus(r); return `<span class="badge ${w.key === 'active' ? 'success' : w.key === 'soon' ? 'gold' : w.key === 'expired' ? 'danger' : ''}">${w.label}</span>`; } },
    ],
    rows, rowHref: (r) => `#/equipment/unit/${r.id}`, empty: 'دستگاهی ثبت نشده',
  });
}

function unitModal(rec, done) {
  const eqProducts = products().filter((p) => p.kind === 'equipment');
  openModal({
    title: rec ? 'ویرایش دستگاه' : 'ثبت دستگاه سریال‌دار', size: 'wide',
    body: `<div class="form-grid">
      <label class="fld"><span>کالای تجهیزات</span><select class="sel" name="euProduct">${eqProducts.map((p) => `<option value="${p.id}" ${rec?.productId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      ${field({ label: 'نام دستگاه', name: 'euName', value: rec?.name, required: true })}
      ${field({ label: 'شماره سریال', name: 'euSerial', value: rec?.serial, dir: 'ltr', required: true })}
      ${field({ label: 'برند', name: 'euBrand', value: rec?.brand })}
      ${field({ label: 'مدل', name: 'euModel', value: rec?.model, dir: 'ltr' })}
      ${field({ label: 'کشور', name: 'euCountry', value: rec?.country })}
      ${field({ label: 'سال ساخت', name: 'euYear', value: rec?.year, dir: 'ltr' })}
      <label class="fld"><span>وضعیت</span><select class="sel" name="euStatus">${EQUIPMENT_STATUS.map((s) => `<option value="${s.key}" ${rec?.status === s.key ? 'selected' : ''}>${s.label}</option>`).join('')}</select></label>
      ${field({ label: 'بهای خرید', name: 'euCost', value: rec?.costPrice ?? 0, type: 'money' })}
      ${field({ label: 'قیمت فروش', name: 'euPrice', value: rec?.salePrice ?? 0, type: 'money' })}
      <label class="fld"><span>مشتری</span><select class="sel" name="euCustomer"><option value="">—</option>${customers().map((c) => `<option value="${c.id}" ${rec?.customerId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="fld"><span>شروع گارانتی</span><input class="inp" data-jdate name="euWStart" value="${rec?.warrantyStart ? jDate(rec.warrantyStart, false) : ''}"></label>
      ${field({ label: 'مدت گارانتی (ماه)', name: 'euWMonths', value: rec?.warrantyMonths ?? 12, type: 'number' })}
      <label class="fld full"><span>یادداشت</span><input class="inp" name="euNote" value="${esc(rec?.note || '')}"></label>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="euSave">ذخیره</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#euSave').addEventListener('click', () => guard(async () => {
    const saved = await saveEquipmentUnit({
      id: rec?.id, productId: fv(root, 'euProduct'), name: fv(root, 'euName'), serial: fv(root, 'euSerial'),
      brand: fv(root, 'euBrand'), model: fv(root, 'euModel'), country: fv(root, 'euCountry'), year: fv(root, 'euYear'),
      status: fv(root, 'euStatus'), costPrice: fnum(root, 'euCost'), salePrice: fnum(root, 'euPrice'),
      customerId: fv(root, 'euCustomer'), warrantyStart: dateValue(root, 'euWStart'),
      warrantyMonths: fnum(root, 'euWMonths'), note: fv(root, 'euNote'),
    });
    closeModal(); toast('دستگاه ذخیره شد', 'success');
    if (done) done(saved); else { const { renderRoute } = await import('../app.js'); renderRoute(); }
  }, null));
}

/* ---------------- پرونده دستگاه ---------------- */
function unitDetail(id) {
  const u = equipmentUnit(id);
  if (!u) return `<div class="card">${emptyState({ title: 'دستگاه یافت نشد', action: '<a class="btn" href="#/equipment">بازگشت</a>' })}</div>`;
  const w = warrantyStatus(u);
  const hist = equipmentServiceHistory(id);
  const p = repo.get('products', u.productId);
  return `
  ${pageHead({ title: u.name, sub: `سریال ${u.serial}${u.model ? ` — ${u.model}` : ''}`, back: '#/equipment',
    actions: `<button class="btn btn-sm btn-ghost" data-edit-unit>${icon('edit', 14)} ویرایش</button>
      <button class="btn btn-sm btn-primary" data-new-ticket>${icon('tool', 14)} درخواست خدمات</button>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'وضعیت', value: equipmentStatusLabel(u.status), icon: 'machine' })}
    ${kpi({ label: 'گارانتی', value: w.label, unit: w.daysLeft != null ? `${toFa(w.daysLeft)} روز` : '', icon: 'shield', tone: w.key === 'active' ? 'success' : 'danger' })}
    ${kpi({ label: 'بهای خرید', value: money(u.costPrice), unit: 'تومان', icon: 'wallet' })}
    ${kpi({ label: 'قیمت فروش', value: money(u.salePrice), unit: 'تومان', icon: 'cart', tone: 'gold', hint: u.salePrice ? `سود ${money(num(u.salePrice) - num(u.costPrice))}` : '' })}
  </div>
  <div class="grid grid-2 section" style="align-items:start">
    <div class="card"><div class="card-head"><h3>مشخصات</h3></div>
      <div class="stack small">
        <div class="row between"><span class="muted">کالا</span><span>${esc(p?.name || '—')}</span></div>
        <div class="row between"><span class="muted">برند / مدل</span><span>${esc(u.brand || '—')} / ${esc(u.model || '—')}</span></div>
        <div class="row between"><span class="muted">کشور / سال</span><span>${esc(u.country || '—')} / ${esc(u.year || '—')}</span></div>
        <div class="row between"><span class="muted">مشتری</span>${u.customerId ? `<a href="#/customers/${u.customerId}">${esc(u.customerName)}</a>` : '—'}</div>
        <div class="row between"><span class="muted">فاکتور فروش</span>${u.saleId ? `<a href="#/sales/${u.saleId}">${esc(u.saleNo)} — ${jDate(u.saleDate)}</a>` : '—'}</div>
        <div class="row between"><span class="muted">فاکتور خرید</span><span>${esc(u.purchaseNo || '—')}</span></div>
        <div class="row between"><span class="muted">شروع گارانتی</span><span>${u.warrantyStart ? jDate(u.warrantyStart) : '—'}</span></div>
        <div class="row between"><span class="muted">پایان گارانتی</span><span>${u.warrantyEnd ? jDate(u.warrantyEnd) : '—'}</span></div>
        <div class="row between"><span class="muted">تاریخ نصب</span><span>${u.installDate ? jDate(u.installDate) : '—'}</span></div>
        <div class="row between"><span class="muted">یادداشت</span><span>${esc(u.note || '—')}</span></div>
      </div></div>
    <div class="card"><div class="card-head"><h3>تاریخچه خدمات</h3><div class="spacer"></div><span class="small muted">${toFa(hist.length)} سند</span></div>
      ${table({
    columns: [
      { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'type', label: 'نوع', render: (r) => ticketTypeLabel(r.type) },
      { key: 'problem', label: 'مشکل' }, { key: 'technician', label: 'تکنسین' },
      { key: 'total', label: 'مبلغ', type: 'money' },
      { key: 'status', label: 'وضعیت', render: (r) => `<span class="badge ${r.status === 'done' ? 'success' : r.status === 'cancelled' ? 'danger' : 'gold'}">${ticketStatusLabel(r.status)}</span>` },
    ],
    rows: hist, rowHref: (r) => `#/equipment/service/${r.id}`, dense: true, empty: 'سابقه‌ای ثبت نشده',
  })}</div>
  </div>`;
}

/* ---------------- قطعات ---------------- */
function partsView() {
  const parts = products().filter((p) => p.kind === 'part' || p.kind === 'consumable');
  return `
  ${pageHead({ title: 'قطعات و لوازم یدکی', sub: 'موجودی قطعات مصرفی خدمات', back: '#/equipment',
    actions: `<a class="btn btn-sm btn-primary" href="#/products/new">${icon('plus', 14)} قطعه جدید</a>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'تعداد قطعات', value: toFa(parts.length), unit: 'قلم', icon: 'box' })}
    ${kpi({ label: 'ارزش موجودی قطعات', value: money(parts.reduce((s, p) => s + num(p.stock) * num(p.avgCost), 0)), unit: 'تومان', icon: 'layers', tone: 'gold' })}
    ${kpi({ label: 'کم‌موجود', value: toFa(parts.filter((p) => totalStock(p.id) <= num(p.minStock)).length), unit: 'قلم', icon: 'alert', tone: 'danger' })}
  </div>
  ${table({
    columns: [
      { key: 'name', label: 'قطعه' }, { key: 'kind', label: 'نوع', render: (r) => r.kind === 'part' ? 'قطعه یدکی' : 'مصرفی' },
      { key: 'stock', label: 'موجودی', render: (r) => `${qty(totalStock(r.id))} ${esc(r.baseUnit)}` },
      { key: 'avgCost', label: 'بهای تمام‌شده', type: 'money' },
      { key: 'priceRetail', label: 'قیمت فروش', type: 'money' },
      { key: 'margin', label: 'حاشیه', render: (r) => toFa(pct(num(r.priceRetail) - num(r.avgCost), num(r.priceRetail)).toFixed(0)) + '٪' },
    ],
    rows: parts, rowHref: (r) => `#/products/${r.id}`, empty: 'قطعه‌ای ثبت نشده',
  })}`;
}

/* ---------------- گارانتی ---------------- */
function warrantiesView() {
  const units = equipmentUnits().filter((u) => u.warrantyEnd && u.status !== 'returned');
  const soon = expiringWarranties(30);
  const expired = units.filter((u) => warrantyStatus(u).key === 'expired');
  return `
  ${pageHead({ title: 'گارانتی دستگاه‌ها', sub: 'پیگیری پایان گارانتی و تمدید', back: '#/equipment' })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'کل گارانتی‌ها', value: toFa(units.length), icon: 'shield' })}
    ${kpi({ label: 'فعال', value: toFa(units.filter((u) => warrantyStatus(u).key === 'active').length), icon: 'check', tone: 'success' })}
    ${kpi({ label: 'نزدیک پایان', value: toFa(soon.length), icon: 'bell', tone: 'gold' })}
    ${kpi({ label: 'پایان‌یافته', value: toFa(expired.length), icon: 'alert', tone: 'danger' })}
  </div>
  ${table({
    columns: [
      { key: 'name', label: 'دستگاه' }, { key: 'serial', label: 'سریال', render: (r) => `<span dir="ltr">${esc(r.serial)}</span>` },
      { key: 'customerName', label: 'مشتری' },
      { key: 'warrantyStart', label: 'شروع', type: 'date' },
      { key: 'warrantyEnd', label: 'پایان', type: 'date' },
      { key: 'daysLeft', label: 'روز باقی‌مانده', render: (r) => { const w = warrantyStatus(r); return `<span class="badge ${w.key === 'active' ? 'success' : w.key === 'soon' ? 'gold' : 'danger'}">${toFa(w.daysLeft)}</span>`; } },
    ],
    rows: sortBy(units.map((u) => ({ ...u, daysLeft: warrantyStatus(u).daysLeft })), (u) => u.daysLeft, 1),
    rowHref: (r) => `#/equipment/unit/${r.id}`, empty: 'گارانتی‌ای ثبت نشده',
  })}`;
}

/* ---------------- خدمات ---------------- */
function serviceView() {
  const list = sortBy(serviceTickets(), (t) => `${t.date}`, -1);
  const stats = equipmentStats();
  return `
  ${pageHead({ title: 'تعمیرات و خدمات پس از فروش', sub: 'درخواست، انجام، قطعات مصرفی و صورت‌حساب',
    actions: `<button class="btn btn-sm btn-primary" data-new-ticket>${icon('plus', 14)} سند خدمات جدید</button>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'اسناد باز', value: toFa(stats.ticketsOpen), unit: 'مورد', icon: 'tool', tone: 'gold' })}
    ${kpi({ label: 'کل اسناد', value: toFa(list.length), icon: 'receipt' })}
    ${kpi({ label: 'درآمد خدمات', value: money(stats.serviceRevenue), unit: 'تومان', icon: 'wallet', tone: 'success' })}
    ${kpi({ label: 'میانگین هر سند', value: money(list.length ? stats.serviceRevenue / Math.max(1, list.filter((t) => t.status === 'done').length) : 0), unit: 'تومان', icon: 'chart' })}
  </div>
  ${table({
    columns: [
      { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'customerName', label: 'مشتری' },
      { key: 'equipmentName', label: 'دستگاه' },
      { key: 'serial', label: 'سریال', render: (r) => `<span dir="ltr" class="small">${esc(r.serial || '—')}</span>` },
      { key: 'type', label: 'نوع', render: (r) => ticketTypeLabel(r.type) },
      { key: 'technician', label: 'تکنسین' },
      { key: 'total', label: 'مبلغ', type: 'money' },
      { key: 'status', label: 'وضعیت', render: (r) => `<span class="badge ${r.status === 'done' ? 'success' : r.status === 'cancelled' ? 'danger' : r.status === 'in_progress' ? 'gold' : 'info'}">${ticketStatusLabel(r.status)}</span>` },
    ],
    rows: list, rowHref: (r) => `#/equipment/service/${r.id}`, empty: 'سند خدماتی ثبت نشده',
  })}`;
}

function ticketModal(preEquipmentId, done) {
  const units = equipmentUnits().filter((u) => u.status !== 'scrapped');
  const parts = products().filter((p) => p.kind === 'part' || p.kind === 'consumable');
  openModal({
    title: 'سند خدمات جدید', sub: 'درخواست تعمیر، نصب یا سرویس دوره‌ای', size: 'wide',
    body: `<div class="form-grid">
      <label class="fld"><span>دستگاه</span><select class="sel" name="tkEquip"><option value="">— بدون دستگاه —</option>${units.map((u) => `<option value="${u.id}" ${preEquipmentId === u.id ? 'selected' : ''}>${esc(u.name)} — ${esc(u.serial)}${u.customerName ? ` (${esc(u.customerName)})` : ''}</option>`).join('')}</select></label>
      <label class="fld"><span>نوع خدمت</span><select class="sel" name="tkType">${TICKET_TYPES.map((t) => `<option value="${t.key}">${t.label}</option>`).join('')}</select></label>
      <label class="fld"><span>مشتری</span><select class="sel" name="tkCustomer"><option value="">—</option>${customers().map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate name="tkDate" value="${jDate(todayISO(), false)}"></label>
      ${field({ label: 'تکنسین', name: 'tkTech', placeholder: 'نام تکنسین' })}
      <label class="check"><input type="checkbox" name="tkWarranty"><span>تحت پوشش گارانتی (بدون هزینه)</span></label>
      <label class="fld full"><span>شرح مشکل / درخواست</span><textarea class="inp" name="tkProblem" rows="2" placeholder="دستگاه آب را گرم نمی‌کند…"></textarea></label>
      <label class="fld full"><span>اقدام انجام‌شده</span><textarea class="inp" name="tkSolution" rows="2"></textarea></label>
      <label class="fld"><span>اجرت / دستمزد</span><input class="inp money" data-money name="tkLabor" inputmode="numeric"></label>
    </div>
    <div class="divider"></div>
    <div class="row between" style="margin-bottom:6px"><b>قطعات مصرفی</b><button class="btn btn-sm btn-ghost" id="tkAddPart">${icon('plus', 13)} افزودن قطعه</button></div>
    <div id="tkParts"></div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="tkSave">ثبت سند</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const partRows = [];
  const drawParts = () => {
    root.querySelector('#tkParts').innerHTML = `<table class="tbl dense"><thead><tr><th>قطعه</th><th style="width:90px">تعداد</th><th style="width:120px">قیمت واحد</th><th style="width:40px"></th></tr></thead><tbody>
      ${partRows.map((r, i) => `<tr><td data-label="قطعه"><select class="sel" aria-label="قطعه" data-pp="${i}">${parts.map((p) => `<option value="${p.id}" ${r.productId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></td>
        <td data-label="تعداد"><input class="inp num" inputmode="decimal" aria-label="تعداد" data-pq="${i}" value="${toFa(fmt(r.qty))}" style="min-height:30px"></td>
        <td data-label="قیمت واحد"><input class="inp money" inputmode="numeric" aria-label="قیمت واحد" data-pprice="${i}" value="${toFa(fmt(r.unitPrice))}" style="min-height:30px"></td>
        <td class="no-label"><button class="btn btn-sm btn-danger" data-pdel="${i}" aria-label="حذف قطعه">${icon('close', 12)}</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted small no-label">قطعه‌ای افزوده نشده</td></tr>'}
      </tbody></table>`;
    initInputs(root);
    root.querySelectorAll('[data-pp]').forEach((s) => s.addEventListener('change', () => { partRows[Number(s.dataset.pp)].productId = s.value; }));
    root.querySelectorAll('[data-pq]').forEach((s) => s.addEventListener('change', () => { partRows[Number(s.dataset.pq)].qty = num(s.value); }));
    root.querySelectorAll('[data-pprice]').forEach((s) => s.addEventListener('change', () => { partRows[Number(s.dataset.pprice)].unitPrice = num(s.value); }));
    root.querySelectorAll('[data-pdel]').forEach((b) => b.addEventListener('click', () => { partRows.splice(Number(b.dataset.pdel), 1); drawParts(); }));
  };
  drawParts();
  root.querySelector('#tkAddPart').addEventListener('click', () => {
    const p = parts[0];
    if (!p) { toast('قطعه‌ای تعریف نشده', 'error'); return; }
    partRows.push({ productId: p.id, qty: 1, unitPrice: num(p.priceRetail) });
    drawParts();
  });
  root.querySelector('#tkSave').addEventListener('click', () => guard(async () => {
    const equipId = fv(root, 'tkEquip');
    const unit = equipId ? equipmentUnit(equipId) : null;
    const rec = await saveTicket({
      equipmentId: equipId, type: fv(root, 'tkType'), customerId: fv(root, 'tkCustomer') || unit?.customerId || '',
      date: dateValue(root, 'tkDate'), technician: fv(root, 'tkTech'), warranty: root.querySelector('[name="tkWarranty"]').checked,
      problem: fv(root, 'tkProblem'), solution: fv(root, 'tkSolution'), laborCost: fnum(root, 'tkLabor'),
      parts: partRows, status: 'open',
    });
    closeModal(); toast(`سند ${rec.no} ثبت شد`, 'success');
    if (done) done(rec); else { location.hash = `#/equipment/service/${rec.id}`; const { renderRoute } = await import('../app.js'); renderRoute(); }
  }, null));
}

function ticketDetail(id) {
  const t = repo.get('serviceTickets', id);
  if (!t) return `<div class="card">${emptyState({ title: 'سند یافت نشد', action: '<a class="btn" href="#/equipment/service">بازگشت</a>' })}</div>`;
  const plan = planTicket({ parts: t.parts, laborCost: t.laborCost, taxRate: t.taxRate });
  return `
  ${pageHead({ title: `سند خدمات ${t.no}`, sub: `${jDateLong(t.date)} — ${esc(t.customerName)}`, back: '#/equipment/service',
    actions: `${['open', 'in_progress'].includes(t.status) ? `<button class="btn btn-sm btn-gold" data-close-ticket>${icon('check', 14)} بستن و صدور صورت‌حساب</button>` : ''}
      <button class="btn btn-sm btn-ghost" data-print-ticket>${icon('print', 14)} چاپ</button>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'وضعیت', value: ticketStatusLabel(t.status), icon: 'tool', tone: t.status === 'done' ? 'success' : 'gold' })}
    ${kpi({ label: 'نوع خدمت', value: ticketTypeLabel(t.type), icon: 'machine' })}
    ${kpi({ label: 'مبلغ صورت‌حساب', value: money(plan.total), unit: 'تومان', icon: 'receipt' })}
    ${kpi({ label: 'سود خدمات', value: money(plan.subtotal - plan.partsCost), unit: 'تومان', icon: 'trend', tone: 'gold' })}
  </div>
  <div class="grid grid-2 section" style="align-items:start">
    <div class="card">
      <div class="card-head"><h3>اطلاعات سند</h3>${t.warranty ? '<span class="badge success">گارانتی</span>' : ''}</div>
      <div class="stack small">
        <div class="row between"><span class="muted">مشتری</span>${t.customerId ? `<a href="#/customers/${t.customerId}">${esc(t.customerName)}</a>` : '—'}</div>
        <div class="row between"><span class="muted">دستگاه</span>${t.equipmentId ? `<a href="#/equipment/unit/${t.equipmentId}">${esc(t.equipmentName)}</a>` : '—'}</div>
        <div class="row between"><span class="muted">سریال</span><span dir="ltr">${esc(t.serial || '—')}</span></div>
        <div class="row between"><span class="muted">تکنسین</span><span>${esc(t.technician || '—')}</span></div>
        <div class="row between"><span class="muted">مشکل</span><span>${esc(t.problem || '—')}</span></div>
        <div class="row between"><span class="muted">اقدام</span><span>${esc(t.solution || '—')}</span></div>
        <div class="row between"><span class="muted">بسته‌شدن</span><span>${t.closedAt ? jDate(t.closedAt) : '—'}</span></div>
      </div>
      ${t.status !== 'done' ? `<div class="divider"></div><label class="fld"><span>تغییر وضعیت</span><select class="sel" id="tkStatus">${TICKET_STATUS.map((s) => `<option value="${s.key}" ${t.status === s.key ? 'selected' : ''}>${s.label}</option>`).join('')}</select></label>` : ''}
    </div>
    <div class="card">
      <div class="card-head"><h3>قطعات و هزینه</h3></div>
      ${table({
    columns: [
      { key: 'name', label: 'قطعه' }, { key: 'qty', label: 'تعداد', type: 'num' },
      { key: 'unitPrice', label: 'قیمت', type: 'money' }, { key: 'amount', label: 'مبلغ', type: 'money' },
    ], rows: t.parts, dense: true, empty: 'قطعه‌ای مصرف نشده',
  })}
      <div class="divider"></div>
      <div class="row between"><span class="small muted">قطعات</span><span>${money(plan.partsRevenue)}</span></div>
      <div class="row between"><span class="small muted">اجرت</span><span>${money(plan.labor)}</span></div>
      <div class="row between"><span class="small muted">مالیات</span><span>${money(plan.tax)}</span></div>
      <div class="row between" style="border-top:1px solid var(--line);padding-top:6px"><b>مبلغ کل</b><b>${money(plan.total)}</b></div>
      <div class="row between"><span class="small muted">بهای تمام‌شده قطعات</span><span>${money(plan.partsCost)}</span></div>
    </div>
  </div>`;
}

/* ---------------- صفحه ---------------- */
export const page = {
  title: 'تجهیزات',

  render(params) {
    const sub = params.segments[0] || '';
    if (!sub) return { title: 'تجهیزات', subtitle: 'ماشین‌های صنعتی قهوه', html: unitsView() };
    if (sub === 'parts') return { title: 'قطعات', subtitle: 'لوازم یدکی و مصرفی', html: partsView() };
    if (sub === 'warranties') return { title: 'گارانتی', subtitle: 'پیگیری گارانتی دستگاه‌ها', html: warrantiesView() };
    if (sub === 'service') {
      const id = params.segments[1];
      if (id) return { title: 'سند خدمات', subtitle: '', html: ticketDetail(id) };
      return { title: 'خدمات پس از فروش', subtitle: 'تعمیر، نصب و سرویس', html: serviceView() };
    }
    if (sub === 'unit') return { title: 'پرونده دستگاه', subtitle: '', html: unitDetail(params.segments[1]) };
    return { title: 'تجهیزات', subtitle: '', html: unitsView() };
  },

  mount(root, params) {
    const sub = params.segments[0] || '';
    if (!sub) {
      const draw = () => {
        const q = (root.querySelector('#eqSearch')?.value || '').toLowerCase();
        const st = root.querySelector('#eqStatus')?.value || '';
        let rows = equipmentUnits();
        if (q) rows = rows.filter((u) => `${u.name} ${u.serial} ${u.model} ${u.customerName}`.toLowerCase().includes(q));
        if (st) rows = rows.filter((u) => u.status === st);
        root.querySelector('#eqTable').innerHTML = unitsTable(rows);
        root.querySelectorAll('[data-href]').forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.href; }));
      };
      root.querySelector('#eqSearch')?.addEventListener('input', draw);
      root.querySelector('#eqStatus')?.addEventListener('change', draw);
      draw();
      root.querySelector('[data-new-unit]')?.addEventListener('click', () => unitModal(null));
      root.querySelector('[data-export-eq]')?.addEventListener('click', () => guard(async () => {
        await exportReportExcel({
          title: 'دستگاه‌های سریال‌دار', subtitle: `${toFa(equipmentUnits().length)} دستگاه`,
          columns: [
            { key: 'name', label: 'دستگاه' }, { key: 'serial', label: 'سریال' }, { key: 'model', label: 'مدل' },
            { key: 'customerName', label: 'مشتری' }, { key: 'status', label: 'وضعیت' },
            { key: 'warrantyStart', label: 'شروع گارانتی' }, { key: 'warrantyEnd', label: 'پایان گارانتی' },
            { key: 'costPrice', label: 'بهای خرید', type: 'money' }, { key: 'salePrice', label: 'قیمت فروش', type: 'money' },
          ],
          rows: equipmentUnits().map((u) => ({ ...u, status: equipmentStatusLabel(u.status) })),
        });
        toast('فایل اکسل ساخته شد', 'success');
      }, null));
      return;
    }
    if (sub === 'service' && !params.segments[1]) {
      root.querySelector('[data-new-ticket]')?.addEventListener('click', () => ticketModal(null));
      return;
    }
    if (sub === 'service' && params.segments[1]) {
      const t = repo.get('serviceTickets', params.segments[1]);
      root.querySelector('[data-close-ticket]')?.addEventListener('click', () => closeTicketModal(t));
      root.querySelector('#tkStatus')?.addEventListener('change', (e) => guard(async () => {
        await saveTicket({ ...t, status: e.target.value });
        toast('وضعیت به‌روز شد', 'success');
        const { renderRoute } = await import('../app.js'); renderRoute();
      }, null));
      root.querySelector('[data-print-ticket]')?.addEventListener('click', () => {
        import('../ui/excel.js').then(({ reportPrintHTML }) => {
          const html = reportPrintHTML({
            title: `سند خدمات ${t.no}`, subtitle: `${esc(t.customerName)} — ${jDate(t.date)}`,
            columns: [{ key: 'name', label: 'قطعه' }, { key: 'qty', label: 'تعداد', type: 'num' }, { key: 'unitPrice', label: 'قیمت', type: 'money' }, { key: 'amount', label: 'مبلغ', type: 'money' }],
            rows: t.parts, totals: { amount: t.partsRevenue },
          }, { business: repo.get('meta', 'app')?.business });
          import('../ui/components.js').then((m) => m.printHTML(html));
        });
      });
      return;
    }
    if (sub === 'unit') {
      const id = params.segments[1];
      root.querySelector('[data-edit-unit]')?.addEventListener('click', () => unitModal(equipmentUnit(id), () => import('../app.js').then((m) => m.renderRoute())));
      root.querySelector('[data-new-ticket]')?.addEventListener('click', () => ticketModal(id, (rec) => {
        location.hash = `#/equipment/service/${rec.id}`;
        import('../app.js').then((m) => m.renderRoute());
      }));
      return;
    }
  },
};

function closeTicketModal(t) {
  openModal({
    title: `بستن سند ${t.no}`, size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <div class="row between"><span class="small muted">مبلغ صورت‌حساب</span><b>${money(t.total)} تومان</b></div>
      <label class="check"><input type="checkbox" id="ctPaid" ${t.total > 0 ? 'checked' : ''}><span>دریافت مبلغ هنگام بستن سند</span></label>
      <label class="fld"><span>روش دریافت</span><select class="sel" id="ctMethod">${PAY_METHODS.map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="ctDate" value="${jDate(todayISO(), false)}"></label>
      <div class="hint">با بستن سند: قطعات از انبار کسر، درآمد خدمات و بهای تمام‌شده ثبت می‌شود.</div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="ctDo">بستن سند</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#ctDo').addEventListener('click', () => guard(async () => {
    const method = root.querySelector('#ctMethod').value;
    await closeTicket(t.id, {
      date: dateValue(root, 'ctDate'), paid: root.querySelector('#ctPaid').checked,
      method, fundId: fundForMethod(method),
    });
    closeModal(); toast('سند بسته شد و صورت‌حساب صادر گردید', 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}
