/* ============================================================
   CHAW COFFEE — صفحات فروش (عمده/خرده)، پیش‌فاکتور و برگشت
   ============================================================ */

import { repo } from '../core/db.js';
import {
  money, fmt, qty, num, toFa, esc, todayISO, addDays, inRange, sortBy, pct,
} from '../core/utils.js';
import { jDate, jDateLong, presetRange, parseDateInput } from '../core/jalaali.js';
import {
  icon, card, kpi, table, field, openModal, closeModal, toast, guard, initInputs, fnum, fv, pickValue,
  picker, pageHead, paymentStatus, printHTML, rangeFilter, bindRange, dateValue, confirmDialog, optionsFrom, Badges, emptyState,
} from '../ui/components.js';
import { moneyToWords } from '../core/money.js';
import {
  planSale, postSale, returnSale, planReturn, saveProforma, setProformaStatus, saleTypeLabel, defaultWarehouseId,
  returnedQtyByLine, voidSale,
} from '../services/sales.js';
import { customers, customer, priceLevelLabel, customerCredit, partyBalance, customerTypeLabel, saveCustomer } from '../services/parties.js';
import { products, warehouses, searchProducts, activeProducts, categoryName, brandName, findByBarcode } from '../services/catalog.js';
import { saleUnits, stockIn, unitFactor, resolvePrice } from '../services/inventory.js';
import { recordPayment, funds, fundsBalances, fundForMethod, PAY_METHODS } from '../services/accounting.js';
import { getSettings, docNo } from '../services/settings.js';
import { exportReportExcel, exportReportCSV, reportPrintHTML } from '../ui/excel.js';

/* ---------------- وضعیت فرم فروش ---------------- */
const draft = {
  type: 'retail', customerId: '', warehouseId: '', lines: [], discount: 0, shipping: 0, taxEnabled: true,
  payments: [], note: '', date: todayISO(), delivery: 'delivered', proformaId: '', kind: 'sale', validUntil: '',
  mode: 'sale',
};

function resetDraft(type = 'retail', mode = 'sale') {
  Object.assign(draft, {
    type, customerId: '', warehouseId: defaultWarehouseId(), lines: [], discount: 0, shipping: 0,
    taxEnabled: (repo.get('meta', 'app')?.taxEnabled ?? false), payments: [], note: '', date: todayISO(),
    delivery: 'delivered', proformaId: '', kind: 'sale', validUntil: '', mode,
    equipmentSerials: [],
  });
}

function draftPayload() {
  return {
    type: draft.type, customerId: draft.customerId, warehouseId: draft.warehouseId,
    lines: draft.lines.map((l) => ({ ...l })),
    discount: num(draft.discount), shipping: num(draft.shipping),
    taxEnabled: draft.taxEnabled, date: draft.date, note: draft.note,
    delivery: draft.delivery, payments: draft.payments, proformaId: draft.proformaId,
    equipmentSerials: draft.equipmentSerials || [],
  };
}

/* ---------------- کمکی‌ها ---------------- */
function customerOptions() {
  return customers().filter((c) => c.active !== false).map((c) => ({ value: c.id, label: c.name, sub: customerTypeLabel(c.type) }));
}
function productImage(p) {
  if (p.image) return p.image;
  if (p.kind === 'equipment' || p.kind === 'part') return './assets/img/cat-equipment.jpg';
  if (p.kind === 'consumable') return './assets/img/cat-consumables.jpg';
  return './assets/img/cat-coffee.jpg';
}

/* ---------------- چاپ فاکتور ---------------- */
export function invoiceHTML(sale, settings, { title = 'فاکتور فروش' } = {}) {
  const b = settings?.business || {};
  const cust = customer(sale.customerId);
  const rows = sale.lines.map((l, i) => `<tr>
    <td style="text-align:center">${toFa(i + 1)}</td>
    <td>${esc(l.name)}<div style="font-size:9px;color:#8A7668">${esc(l.code || '')} ${l.batchNo ? `— بچ ${esc(l.batchNo)}` : ''}</div></td>
    <td style="text-align:center">${qty(l.qty)} ${esc(l.unit)}</td>
    <td style="text-align:left">${money(l.unitPrice)}</td>
    <td style="text-align:left">${money(l.netFinal ?? l.net)}</td>
  </tr>`).join('');
  return `<div class="invoice-sheet print-a4" dir="rtl">
    <div class="invoice-head">
      <div class="invoice-brand">
        <img src="./assets/img/icons/logo.png" alt="">
        <div><h3>${esc(b.name || 'چاو کافی')}</h3>
          <p>${esc(b.address || '')}</p>
          <p>تلفن: ${esc(b.phone || '')} ${b.economicCode ? `— کد اقتصادی: ${esc(b.economicCode)}` : ''}</p>
        </div>
      </div>
      <div class="invoice-meta"><b>${title}</b>
        <div>شماره: ${esc(sale.no)}</div>
        <div>تاریخ: ${jDate(sale.date)}</div>
        ${sale.dueDate ? `<div>سررسید: ${jDate(sale.dueDate)}</div>` : ''}
        <div>وضعیت: ${num(sale.total) - num(sale.paid) <= 1 ? 'تسویه‌شده' : num(sale.paid) > 0 ? 'پرداخت جزئی' : 'نسیه'}</div>
      </div>
    </div>
    <div class="invoice-parties">
      <div class="invoice-box"><div class="t">خریدار</div><div class="n">${esc(cust?.name || sale.customerName || 'مشتری متفرقه')}</div>
        <div style="font-size:10px;color:#6E5C4F">${esc(cust?.address || '')} ${cust?.phone ? `— ${esc(cust.phone)}` : ''}</div></div>
      <div class="invoice-box"><div class="t">فروشنده</div><div class="n">${esc(b.name || 'چاو کافی')}</div>
        <div style="font-size:10px;color:#6E5C4F">${esc(b.website || '')} — ${esc(b.mobile || '')}</div></div>
    </div>
    <table class="invoice-table">
      <thead><tr><th style="width:34px">#</th><th>شرح کالا / خدمات</th><th style="width:90px">مقدار</th><th style="width:90px">قیمت واحد</th><th style="width:105px">مبلغ</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="invoice-totals"><table>
      <tr><td>جمع اقلام</td><td style="text-align:left">${money(sale.subtotal)}</td></tr>
      ${num(sale.discount) ? `<tr><td>تخفیف</td><td style="text-align:left">${money(sale.discount)}</td></tr>` : ''}
      ${num(sale.shipping) ? `<tr><td>هزینه ارسال</td><td style="text-align:left">${money(sale.shipping)}</td></tr>` : ''}
      ${num(sale.taxAmount) ? `<tr><td>مالیات (${toFa(sale.taxRate)}٪)</td><td style="text-align:left">${money(sale.taxAmount)}</td></tr>` : ''}
      <tr class="grand"><td>مبلغ قابل پرداخت</td><td style="text-align:left">${money(sale.total)} تومان</td></tr>
      ${num(sale.paid) ? `<tr><td>پرداخت‌شده</td><td style="text-align:left">${money(sale.paid)}</td></tr>` : ''}
      ${num(sale.total) - num(sale.paid) > 1 ? `<tr><td>مانده</td><td style="text-align:left">${money(num(sale.total) - num(sale.paid))}</td></tr>` : ''}
    </table></div>
    <div class="invoice-words"><b>مبلغ به حروف:</b> ${moneyToWords(sale.total)}</div>
    ${settings?.invoice?.terms ? `<div style="font-size:10px;color:#6E5C4F;margin-top:8px">${esc(settings.invoice.terms)}</div>` : ''}
    <div style="display:flex;gap:10px;margin-top:14px">
      <div class="sign-box" style="flex:1">مهر و امضای فروشنده</div>
      <div class="sign-box" style="flex:1">امضای خریدار</div>
    </div>
    <div class="invoice-foot"><span>${esc(settings?.invoice?.footer || 'از خرید شما سپاسگزاریم — چاو کافی')}</span><span>${esc(b.website || '')}</span></div>
  </div>`;
}

/* ---------------- فرم فروش ---------------- */
function saleFormHTML() {
  const s = repo.get('meta', 'app') || {};
  const customersList = customers().filter((c) => c.active !== false);
  const whs = warehouses();
  const cust = draft.customerId ? customer(draft.customerId) : null;
  const isWholesale = draft.type === 'wholesale';
  const plan = draft.lines.length ? (() => { try { return planSale(draftPayload()); } catch { return null; } })() : null;
  const credit = cust ? customerCredit(cust.id) : null;
  return `
  ${pageHead({
    title: draft.mode === 'proforma' ? 'پیش‌فاکتور / سفارش جدید' : isWholesale ? 'فروش عمده جدید' : 'فروش خرده جدید',
    sub: draft.mode === 'proforma' ? 'ثبت سفارش مشتری و تبدیل به فاکتور' : 'قیمت‌گذاری چندسطحی، تبدیل واحد و سود لحظه‌ای',
    back: '#/sales',
    actions: `<button class="btn btn-sm btn-ghost" data-reset>${icon('refresh', 14)} فرم جدید</button>
      <button class="btn btn-sm btn-primary" data-submit>${icon('save', 14)} ${draft.mode === 'proforma' ? 'ثبت پیش‌فاکتور' : 'ثبت فاکتور'}</button>`,
  })}
  <div class="grid split" style="--split-a:1.6fr;--split-b:300px" id="saleGrid">
    <div class="stack">
      <div class="card">
        <div class="row sale-toolbar" style="gap:8px;margin-bottom:12px">
          <div class="tabs sale-tabs">
            <button class="${draft.type === 'retail' ? 'active' : ''}" data-type="retail">فروش خرده</button>
            <button class="${draft.type === 'wholesale' ? 'active' : ''}" data-type="wholesale">فروش عمده</button>
          </div>
          <button class="btn btn-sm ${draft.mode === 'proforma' ? 'btn-gold' : 'btn-ghost'}" data-toggle-proforma>${icon('receipt', 14)} پیش‌فاکتور</button>
          <button class="btn btn-sm btn-ghost" data-scan>${icon('barcode', 14)} اسکن بارکد</button>
        </div>
        <div class="form-grid">
          ${picker({ name: 'customerId', label: 'مشتری', items: customerOptions(), value: draft.customerId, placeholder: 'نام مشتری را بنویسید…', hint: isWholesale ? 'برای فروش عمده، انتخاب مشتری توصیه می‌شود' : 'برای فروش خرده می‌توانید خالی بگذارید' })}
          <label class="fld"><span>تاریخ فاکتور</span><input class="inp" data-jdate name="saleDate" value="${jDate(draft.date, false)}" aria-label="تاریخ"></label>
          <label class="fld"><span>انبار خروج</span><select class="sel" name="warehouseId">${whs.map((w) => `<option value="${w.id}" ${draft.warehouseId === w.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>
          ${draft.mode === 'proforma' ? `<label class="fld"><span>اعتبار تا</span><input class="inp" data-jdate name="validUntil" value="${draft.validUntil ? jDate(draft.validUntil, false) : ''}"></label>` : ''}
        </div>
        <div class="row" style="margin-top:10px;gap:8px">
          <button class="btn btn-sm btn-ghost" data-new-customer>${icon('plus', 14)} مشتری جدید</button>
          ${cust ? `<span class="badge gold">سطح قیمت: ${priceLevelLabel(cust.priceLevel)}</span>` : ''}
          ${credit && credit.limit ? `<span class="badge ${credit.over ? 'danger' : 'info'}">سقف اعتبار: ${money(credit.limit)} · مانده: ${money(credit.used)}</span>` : ''}
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>اقلام فاکتور</h3><div class="spacer"></div><span class="small muted" id="lineCount">${toFa(draft.lines.length)} قلم</span></div>
        <div class="row sale-search" style="gap:8px;margin-bottom:10px">
          <div class="sale-search-field">
            <input class="inp" id="productSearch" placeholder="جست‌وجوی کالا / بارکد / برند…" autocomplete="off" inputmode="search" aria-label="جست‌وجوی کالا">
            <div id="productResults" class="search-panel" style="display:none;position:absolute;top:calc(100% + 4px);inset-inline:0;width:auto;max-height:min(300px, 50vh);z-index:30"></div>
          </div>
          <select aria-label="دستهٔ کالا" class="sel sale-cat" id="quickCategory"><option value="">همه دسته‌ها</option>${[...new Set(activeProducts().map((p) => p.categoryId))].map((c) => `<option value="${c}">${esc(categoryName(c))}</option>`).join('')}</select>
        </div>
        <div id="cartWrap">${cartHTML(plan)}</div>
      </div>

      <div class="card">
        <div class="card-head"><h3>توضیحات و تحویل</h3></div>
        <div class="form-grid">
          <label class="fld full"><span>یادداشت فاکتور</span><textarea class="inp" name="note" rows="2" placeholder="نحوه ارسال، توضیح سفارش…">${esc(draft.note)}</textarea></label>
          <label class="fld"><span>وضعیت تحویل</span><select class="sel" name="delivery">
            <option value="delivered" ${draft.delivery === 'delivered' ? 'selected' : ''}>تحویل‌شده</option>
            <option value="pending" ${draft.delivery === 'pending' ? 'selected' : ''}>در انتظار ارسال</option>
            <option value="shipped" ${draft.delivery === 'shipped' ? 'selected' : ''}>ارسال‌شده</option>
            <option value="pickup" ${draft.delivery === 'pickup' ? 'selected' : ''}>تحویل حضوری</option>
          </select></label>
        </div>
      </div>
    </div>

    <div class="stack" id="totalsPanel">${totalsHTML(plan)}</div>
  </div>`;
}

function cartHTML(plan) {
  if (!draft.lines.length) {
    return `<div class="empty-state" style="padding:28px"><div class="ico">${icon('cart', 36)}</div><h4>سبد خالی است</h4><p>کالا را جست‌وجو کنید یا از فهرست پرشتاب زیر انتخاب کنید.</p>
      <div class="pill-list pos-quick">${activeProducts()
        .map((p) => ({ p, stock: stockIn(p.id, draft.warehouseId) }))
        .sort((a, b) => b.stock - a.stock)
        .slice(0, 8)
        .map(({ p, stock }) => `<button class="chip pos-quick-item" data-quick-add="${p.id}">
          <span class="pos-quick-name">${esc(p.name)}</span>
          <span class="pos-quick-meta">${qty(stock)} ${esc(p.baseUnit)} · ${money(resolvePrice(p, { priceLevel: draft.type === 'wholesale' ? 'wholesale' : 'retail', qty: 1, unit: p.baseUnit }).price)}</span>
        </button>`).join('')}</div></div>`;
  }
  return `<div class="table-wrap"><table class="tbl">
    <thead><tr><th>کالا</th><th style="width:130px">مقدار / واحد</th><th style="width:112px">قیمت واحد</th><th style="width:96px">تخفیف</th><th style="width:96px">مبلغ</th><th style="width:40px"></th></tr></thead>
    <tbody>${draft.lines.map((l, i) => {
      const p = repo.get('products', l.productId);
      const units = p ? saleUnits(p) : [{ name: l.unit, factor: 1 }];
      const line = plan?.lines[i];
      return `<tr data-line="${i}">
        <td data-label="کالا"><div style="display:flex;gap:8px;align-items:center">
          <img src="${productImage(p || {})}" alt="" style="width:34px;height:34px;border-radius:9px;object-fit:cover">
          <div><div style="font-weight:600">${esc(l.name)}</div>
            <div class="small muted">${p ? `موجودی: ${qty(stockIn(p.id, draft.warehouseId))} ${p.baseUnit}` : ''} ${line?.shortage > 0 ? `<span class="badge danger">کمبود</span>` : ''}</div>
          </div></div></td>
        <td data-label="مقدار"><div style="display:flex;gap:4px">
          <input class="inp num" data-qty="${i}" value="${toFa(qty(l.qty))}" style="width:62px;min-height:34px" inputmode="decimal">
          <select class="sel" data-unit="${i}" style="min-height:34px;padding:2px 4px">${units.map((u) => `<option value="${esc(u.name)}" ${u.name === l.unit ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>
        </div></td>
        <td data-label="قیمت"><input class="inp money" data-price="${i}" value="${toFa(fmt(l.unitPrice))}" style="width:100px;min-height:34px" inputmode="numeric"></td>
        <td data-label="تخفیف"><input class="inp money" data-discount="${i}" value="${toFa(fmt(l.discount || 0))}" style="width:84px;min-height:34px" inputmode="numeric"></td>
        <td data-label="مبلغ" class="money">${money(line ? line.net : 0)}</td>
        <td data-label="" class="no-label"><button class="btn btn-sm btn-danger" data-remove="${i}" aria-label="حذف">${icon('trash', 14)}</button></td>
      </tr>`;
    }).join('')}</tbody>
  </table></div>`;
}

function totalsHTML(plan) {
  const s = repo.get('meta', 'app') || {};
  const cust = draft.customerId ? customer(draft.customerId) : null;
  const paid = draft.payments.reduce((sum, p) => sum + num(p.amount), 0);
  const total = plan?.total || 0;
  const items = draft.lines.length;
  return `
    <div class="pos-bar" role="region" aria-label="سبد فروش">
      <button class="pos-bar-btn" type="button" data-cart-toggle aria-expanded="false" aria-controls="posSheet">
        <span class="pos-bar-count">${icon('cart', 16)} ${toFa(items)} قلم</span>
        <span class="pos-bar-total">${money(total)} <span class="small muted">تومان</span></span>
        <span class="pos-bar-cta">سبد ${icon('chevron', 14)}</span>
      </button>
    </div>
    <div class="pos-scrim" data-cart-close aria-hidden="true"></div>
    <div class="pos-sheet" id="posSheet" role="dialog" aria-modal="false" aria-label="سبد فروش">
      <div class="pos-sheet-head">
        <b>سبد فروش · ${toFa(items)} قلم</b>
        <button class="icon-btn" type="button" data-cart-close aria-label="بستن سبد">${icon('close', 16)}</button>
      </div>
    <div class="card">
      <div class="card-head"><h3>جمع‌بندی فاکتور</h3></div>
      <div class="form-grid form-grid-2">
        <label class="fld"><span>تخفیف فاکتور</span><input class="inp money" data-summary="discount" value="${toFa(fmt(draft.discount || 0))}" inputmode="numeric"></label>
        <label class="fld"><span>هزینه ارسال</span><input class="inp money" data-summary="shipping" value="${toFa(fmt(draft.shipping || 0))}" inputmode="numeric"></label>
      </div>
      <label class="check" style="margin-top:10px"><input type="checkbox" data-tax ${draft.taxEnabled ? 'checked' : ''}><span>اعمال مالیات بر ارزش افزوده (${toFa(s.taxRate || 0)}٪)</span></label>
      <div class="divider"></div>
      ${row2('جمع اقلام', money(plan?.subtotal || 0))}
      ${((plan?.discount || 0) ? row2('تخفیف', '− ' + money(plan.discount)) : '')}
      ${((plan?.shipping || 0) ? row2('ارسال', money(plan.shipping)) : '')}
      ${((plan?.taxAmount || 0) ? row2(`مالیات ${toFa(plan.taxRate)}٪`, money(plan.taxAmount)) : '')}
      <div class="divider"></div>
      <div class="row between" style="align-items:baseline"><span style="font-weight:700">مبلغ قابل پرداخت</span><b style="font-size:19px;font-variant-numeric:tabular-nums">${money(total)} <span class="small muted">تومان</span></b></div>
      <div class="small muted" style="margin-top:4px">${moneyToWords(total)}</div>
      <div class="divider"></div>
      <div class="row between"><span class="small muted">سود تخمینی</span><b class="${(plan?.profit || 0) >= 0 ? '' : 'muted'}" style="color:${(plan?.profit || 0) >= 0 ? 'var(--success)' : 'var(--danger)'};font-variant-numeric:tabular-nums">${money(plan?.profit || 0)} تومان</b></div>
      <div class="row between"><span class="small muted">حاشیه سود</span><b style="font-variant-numeric:tabular-nums">${toFa((plan?.margin || 0).toFixed(1))}٪</b></div>
      ${cust ? `<div class="row between"><span class="small muted">مانده حساب مشتری</span><b>${money(partyBalance('customer', cust.id))} تومان</b></div>` : ''}
    </div>
    <div class="card">
      <div class="card-head"><h3>پرداخت</h3><div class="spacer"></div><button class="btn btn-sm btn-ghost" data-pay-cash>تسویه کامل</button></div>
      <div id="payList">${draft.payments.map((p, i) => `<div class="row between" style="border-bottom:1px dashed var(--line);padding:6px 0">
          <span><span class="badge info">${PAY_METHODS.find((m) => m.key === p.method)?.label || p.method}</span> ${p.method === 'cheque' && p.cheque?.no ? `چک ${esc(p.cheque.no)} — سررسید ${jDate(p.cheque.dueDate)}` : ''}</span>
          <span class="row" style="gap:6px"><b>${money(p.amount)}</b><button class="btn btn-sm btn-danger" data-pay-remove="${i}">${icon('close', 12)}</button></span>
        </div>`).join('') || '<div class="small muted">پرداختی ثبت نشده (فروش نسیه)</div>'}</div>
      <div class="row" style="margin-top:10px"><button class="btn btn-sm btn-ghost" data-add-payment>${icon('plus', 14)} افزودن پرداخت</button></div>
      <div class="divider"></div>
      <div class="row between"><span class="small muted">پرداخت‌شده</span><b>${money(paid)}</b></div>
      <div class="row between"><span class="small muted">مانده</span><b>${money(Math.max(0, total - paid))}</b></div>
      <button class="btn btn-primary btn-block submit-sticky" style="margin-top:12px" data-submit>${icon('save', 15)} ${draft.mode === 'proforma' ? 'ثبت پیش‌فاکتور' : 'ثبت نهایی فاکتور'}</button>
    </div>
    </div>`;
}
function row2(label, value) {
  return `<div class="row between" style="padding:3px 0"><span class="small muted">${label}</span><span style="font-variant-numeric:tabular-nums">${value}</span></div>`;
}

function recalc(root, full = false) {
  let plan = null;
  try { plan = draft.lines.length ? planSale(draftPayload()) : null; } catch (e) { plan = null; }
  const wrap = root.querySelector('#cartWrap');
  const totals = root.querySelector('#totalsPanel');
  // شمارندهٔ اقلام هم‌گام با سبد (قبلاً پس از افزودن سریع قدیمی می‌ماند)
  const countEl = root.querySelector('#lineCount');
  if (countEl) countEl.textContent = `${toFa(draft.lines.length)} قلم`;
  if (full && wrap) wrap.innerHTML = cartHTML(plan);
  else if (wrap) {
    // به‌روزرسانی مبلغ ردیف‌ها و وضعیت کمبود
    root.querySelectorAll('[data-line]').forEach((tr) => {
      const i = Number(tr.dataset.line);
      const line = plan?.lines[i];
      const cell = tr.querySelector('.money');
      if (cell && line) cell.textContent = money(line.net);
    });
  }
  if (totals) totals.innerHTML = totalsHTML(plan);
}

function addProduct(productId) {
  const p = repo.get('products', productId);
  if (!p) return;
  draft.lines.push({
    productId, name: p.name, unit: p.baseUnit, qty: 1, unitPrice: null,
    discount: 0, warehouseId: draft.warehouseId, factor: unitFactor(p, p.baseUnit),
  });
}

/* ---------------- پرداخت مودال ---------------- */
function paymentModal(onDone) {
  const fs = fundsBalances();
  const s = repo.get('meta', 'app') || {};
  openModal({
    title: 'افزودن پرداخت', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <label class="fld"><span>روش پرداخت</span><select class="sel" id="pmMethod">${PAY_METHODS.map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
      <label class="fld"><span>حساب/صندوق</span><select class="sel" id="pmFund">${fs.map((f) => `<option value="${f.id}">${esc(f.name)} (${money(f.balance)})</option>`).join('')}</select></label>
      <label class="fld"><span>مبلغ</span><input class="inp money" id="pmAmount" data-money inputmode="numeric" placeholder="۰"></label>
      <div id="chequeFields" style="display:none" class="form-grid" >
        <label class="fld"><span>شماره چک</span><input class="inp" id="pmChequeNo"></label>
        <label class="fld"><span>سررسید</span><input class="inp" data-jdate id="pmChequeDue" placeholder="۱۴۰۵/۱۰/۱۵"></label>
        <label class="fld"><span>بانک</span><input class="inp" id="pmBank" placeholder="ملت"></label>
      </div>
      <div class="hint">ثبت چک به‌تنهایی دریافت قطعی نیست؛ اثر مالی در مرحله وصول ثبت می‌شود.</div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="pmSave">افزودن</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const mSel = root.querySelector('#pmMethod');
  const fSel = root.querySelector('#pmFund');
  mSel.addEventListener('change', () => {
    root.querySelector('#chequeFields').style.display = mSel.value === 'cheque' ? 'grid' : 'none';
    const def = fundForMethod(mSel.value);
    if (def) fSel.value = def;
  });
  const plan = draft.lines.length ? planSale(draftPayload()) : null;
  const remain = Math.max(0, num(plan?.total) - draft.payments.reduce((s2, p) => s2 + num(p.amount), 0));
  root.querySelector('#pmAmount').value = remain ? toFa(fmt(remain)) : '';
  root.querySelector('#pmSave').addEventListener('click', () => {
    const amount = fnum(root, 'pmAmount');
    if (amount <= 0) { toast('مبلغ پرداخت را وارد کنید', 'error'); return; }
    const method = mSel.value;
    const pay = { method, fundId: fSel.value, amount };
    if (method === 'cheque') {
      const due = parseDateInput(root.querySelector('#pmChequeDue').value);
      if (!due) { toast('تاریخ سررسید چک را وارد کنید', 'error'); return; }
      pay.cheque = { no: root.querySelector('#pmChequeNo').value.trim(), dueDate: due, bankName: root.querySelector('#pmBank').value.trim() };
      pay.fundId = '';
    }
    draft.payments.push(pay);
    closeModal();
    onDone();
  });
}

/* ---------------- فرم مشتری سریع ---------------- */
function quickCustomerModal(onDone) {
  openModal({
    title: 'ثبت مشتری جدید', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      ${field({ label: 'نام مشتری', name: 'qcName', required: true })}
      ${field({ label: 'تلفن', name: 'qcPhone', dir: 'ltr' })}
      <label class="fld"><span>نوع مشتری</span><select class="sel" name="qcType">
        <option value="normal">مشتری عادی</option><option value="cafe">کافی‌شاپ</option><option value="shop">فروشگاه</option>
        <option value="colleague">همکار</option><option value="agent">نماینده</option><option value="corporate">سازمانی</option></select></label>
      <label class="fld"><span>سطح قیمت</span><select class="sel" name="qcLevel">
        <option value="retail">خرده‌فروشی</option><option value="wholesale">عمده</option><option value="colleague">همکار</option>
        <option value="agency">نمایندگی</option><option value="special">ویژه</option></select></label>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="qcSave">ثبت مشتری</button>`,
  });
  const root = document.getElementById('modalRoot');
  root.querySelector('#qcSave').addEventListener('click', async () => {
    await guard(async () => {
      const rec = await saveCustomer({
        name: fv(root, 'qcName'), phone: fv(root, 'qcPhone'), type: fv(root, 'qcType'),
        priceLevel: fv(root, 'qcLevel'), creditLimit: 0,
      });
      draft.customerId = rec.id;
      closeModal();
      toast('مشتری ثبت شد', 'success');
      onDone();
    }, null);
  });
}

/* ---------------- لیست‌ها ---------------- */
function listView(kind, params) {
  const range = presetRange('month');
  let rows = repo.all('sales').filter((s) => s.status === 'posted');
  if (kind === 'wholesale') rows = rows.filter((s) => s.type === 'wholesale');
  if (kind === 'retail') rows = rows.filter((s) => s.type === 'retail');
  rows = sortBy(rows, (s) => `${s.date}-${s.no}`, -1);
  const stats = {
    count: rows.length,
    total: rows.reduce((s, x) => s + num(x.total), 0),
    profit: rows.reduce((s, x) => s + num(x.profit), 0),
    due: rows.reduce((s, x) => s + Math.max(0, num(x.total) - num(x.paid)), 0),
  };
  const title = kind === 'wholesale' ? 'فاکتورهای فروش عمده' : kind === 'retail' ? 'فاکتورهای فروش خرده' : 'فاکتورهای فروش';
  return `
    ${pageHead({ title, sub: 'همه اسناد ثبت‌شده', actions: `<a class="btn btn-sm btn-primary" href="#/sales/new?type=${kind === 'wholesale' ? 'wholesale' : 'retail'}">${icon('plus', 14)} فاکتور جدید</a>` })}
    <div class="grid grid-4 section">
      ${kpi({ label: 'تعداد فاکتور', value: toFa(stats.count), icon: 'receipt' })}
      ${kpi({ label: 'جمع فروش', value: money(stats.total), unit: 'تومان', icon: 'cart', tone: 'gold' })}
      ${kpi({ label: 'سود ناخالص', value: money(stats.profit), unit: 'تومان', icon: 'trend', tone: 'success' })}
      ${kpi({ label: 'مانده وصول‌نشده', value: money(stats.due), unit: 'تومان', icon: 'wallet', tone: 'danger' })}
    </div>
    <div class="card" style="padding:12px;margin-bottom:12px">
      <div class="row"><input class="inp" id="saleSearch" placeholder="جست‌وجوی شماره فاکتور یا مشتری…" style="max-width:280px">
      <select aria-label="وضعیت پرداخت" class="sel" id="salePayFilter" style="max-width:180px"><option value="">همه وضعیت‌ها</option><option value="paid">تسویه‌شده</option><option value="partial">پرداخت جزئی</option><option value="credit">نسیه</option></select>
      <div class="btn-row" style="margin-inline-start:auto"><button class="btn btn-sm btn-ghost" data-export>${icon('download', 14)} اکسل</button><button class="btn btn-sm btn-ghost" data-print>${icon('print', 14)} چاپ</button></div></div>
    </div>
    <div id="saleTable"></div>`;
}

function salesTableHTML(rows) {
  return table({
    columns: [
      { key: 'no', label: 'شماره' },
      { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'customerName', label: 'مشتری' },
      { key: 'type', label: 'نوع', render: (r) => `<span class="badge ${r.type === 'wholesale' ? 'gold' : 'info'}">${saleTypeLabel(r.type)}</span>` },
      { key: 'total', label: 'مبلغ کل', type: 'money' },
      { key: 'paid', label: 'پرداخت', type: 'money' },
      { key: 'due', label: 'مانده', render: (r) => `<span class="money">${money(Math.max(0, num(r.total) - num(r.paid)))}</span>` },
      { key: 'status', label: 'وضعیت', render: (r) => paymentStatus(r) },
      { key: 'profit', label: 'سود', type: 'money' },
    ],
    rows, rowHref: (r) => `#/sales/${r.id}`, empty: 'فاکتوری یافت نشد',
  });
}

/* ---------------- جزئیات فاکتور ---------------- */
function saleDetail(id) {
  const sale = repo.get('sales', id);
  if (!sale) return `<div class="card">${emptyState({ title: 'فاکتور یافت نشد', action: '<a class="btn btn-primary" href="#/sales/invoices">بازگشت به فهرست</a>' })}</div>`;
  const cust = customer(sale.customerId);
  const payments = repo.all('payments').filter((p) => p.refType === 'sale' && p.refId === id);
  const returns = repo.all('salesReturns').filter((r) => r.saleId === id);
  const remaining = num(sale.total) - num(sale.paid);
  return `
    ${pageHead({
      title: `فاکتور ${sale.no}`, sub: `${jDateLong(sale.date)} — ${esc(sale.customerName)}`, back: '#/sales/invoices',
      actions: `<button class="btn btn-sm btn-ghost" data-print>${icon('print', 14)} چاپ / PDF</button>
        ${sale.status === 'posted' && remaining > 1 ? `<button class="btn btn-sm btn-ghost" data-receive>${icon('download', 14)} ثبت دریافت</button>` : ''}
        ${sale.status === 'posted' ? `<button class="btn btn-sm btn-ghost" data-return>${icon('refresh', 14)} برگشت از فروش</button>` : ''}
        ${sale.status === 'posted' ? `<button class="btn btn-sm btn-ghost" data-void>${icon('trash', 14)} ابطال سند</button>` : ''}
        <a class="btn btn-sm btn-primary" href="#/sales/new?type=${sale.type}">فاکتور جدید</a>`,
    })}
    ${sale.status === 'voided' ? `<div class="card" style="border-color:var(--danger);margin-bottom:12px">
      <div class="row between"><b class="text-danger">این سند ابطال شده است</b>
        <span class="small muted">${esc(sale.voidReason || '')} — ${sale.voidedAt ? jDate(String(sale.voidedAt).slice(0, 10)) : ''} — ${esc(sale.voidedBy || '')}</span></div>
      <div class="small muted" style="margin-top:6px">موجودی انبار بازگشت داده شد، سند معکوس حسابداری ثبت شد و سند اصلی برای حسابرسی حفظ شده است.</div>
    </div>` : ''}
    <div class="grid grid-4 section">
      ${kpi({ label: 'مبلغ فاکتور', value: money(sale.total), unit: 'تومان', icon: 'receipt' })}
      ${kpi({ label: 'پرداخت‌شده', value: money(sale.paid), unit: 'تومان', icon: 'wallet', tone: 'success' })}
      ${kpi({ label: 'مانده', value: money(remaining), unit: 'تومان', icon: 'alert', tone: remaining > 1 ? 'danger' : 'success' })}
      ${kpi({ label: 'سود ناخالص', value: money(sale.profit), unit: 'تومان', icon: 'trend', tone: 'gold', hint: `حاشیه ${toFa(num(sale.margin).toFixed(1))}٪` })}
    </div>
    <div class="grid grid-2 section" style="align-items:start">
      <div class="card">
        <div class="card-head"><h3>اقلام فاکتور</h3><div class="spacer"></div><span class="badge ${sale.type === 'wholesale' ? 'gold' : 'info'}">${saleTypeLabel(sale.type)}</span></div>
        ${table({
    columns: [
      { key: 'name', label: 'کالا' },
      { key: 'qty', label: 'مقدار', render: (r) => `${qty(r.qty)} ${esc(r.unit)}` },
      { key: 'unitPrice', label: 'قیمت واحد', type: 'money' },
      { key: 'discount', label: 'تخفیف', type: 'money' },
      { key: 'netFinal', label: 'مبلغ', type: 'money' },
      { key: 'costTotal', label: 'بهای تمام‌شده', type: 'money' },
      { key: 'profit', label: 'سود', type: 'money' },
    ],
    rows: sale.lines, dense: true,
  })}
        <div class="divider"></div>
        <div class="stack">
          ${row2('جمع اقلام', money(sale.subtotal))}
          ${sale.discount ? row2('تخفیف فاکتور', '− ' + money(sale.discount)) : ''}
          ${sale.shipping ? row2('هزینه ارسال', money(sale.shipping)) : ''}
          ${sale.taxAmount ? row2(`مالیات ${toFa(sale.taxRate)}٪`, money(sale.taxAmount)) : ''}
          <div class="row between" style="border-top:1px solid var(--line);padding-top:8px"><b>مبلغ کل</b><b style="font-size:17px">${money(sale.total)} تومان</b></div>
          <div class="small muted">${moneyToWords(sale.total)}</div>
        </div>
      </div>
      <div class="stack">
        <div class="card">
          <div class="card-head"><h3>مشخصات مشتری</h3><div class="spacer"></div>${cust ? `<a class="btn btn-sm btn-ghost" href="#/customers/${cust.id}">پرونده</a>` : ''}</div>
          <div class="stack small">
            <div class="row between"><span class="muted">نام</span><b>${esc(sale.customerName)}</b></div>
            <div class="row between"><span class="muted">تلفن</span><b dir="ltr">${esc(cust?.phone || '—')}</b></div>
            <div class="row between"><span class="muted">آدرس</span><span>${esc(cust?.address || '—')}</span></div>
            <div class="row between"><span class="muted">سطح قیمت</span><b>${priceLevelLabel(sale.priceLevel)}</b></div>
            <div class="row between"><span class="muted">انبار</span><b>${esc(repo.get('warehouses', sale.warehouseId)?.name || '—')}</b></div>
            <div class="row between"><span class="muted">وضعیت تحویل</span><b>${({ delivered: 'تحویل‌شده', pending: 'در انتظار', shipped: 'ارسال‌شده', pickup: 'حضوری' })[sale.delivery] || '—'}</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>پرداخت‌ها</h3><div class="spacer"></div><span class="small muted">${toFa(payments.length)} سند</span></div>
          ${payments.length ? payments.map((p) => `<div class="row between" style="padding:5px 0;border-bottom:1px dashed var(--line)">
            <span><span class="badge info">${PAY_METHODS.find((m) => m.key === p.method)?.label || p.method}</span> <span class="small muted">${jDate(p.date)}</span></span>
            <b>${money(p.amount)}</b></div>`).join('') : '<div class="small muted">پرداختی برای این فاکتور ثبت نشده است.</div>'}
        </div>
        ${returns.length ? `<div class="card"><div class="card-head"><h3>برگشت‌های این فاکتور</h3></div>
          ${returns.map((r) => `<div class="row between" style="padding:5px 0;border-bottom:1px dashed var(--line)"><span class="small">${esc(r.no)} — ${jDate(r.date)}</span><b>${money(r.total)}</b></div>`).join('')}</div>` : ''}
        <div class="card"><div class="card-head"><h3>یادداشت</h3></div><p class="small">${esc(sale.note || 'یادداشتی ثبت نشده است.')}</p></div>
      </div>
    </div>`;
}

/* ---------------- پیش‌فاکتور‌ها ---------------- */
function proformasView() {
  const list = sortBy(repo.all('proformas'), (p) => `${p.date}`, -1);
  return `
    ${pageHead({ title: 'پیش‌فاکتورها و سفارش‌ها', sub: 'تبدیل سفارش به فاکتور با یک کلیک', actions: `<a class="btn btn-sm btn-primary" href="#/sales/new?mode=proforma">${icon('plus', 14)} پیش‌فاکتور جدید</a>` })}
    <div id="pfTable">${table({
    columns: [
      { key: 'no', label: 'شماره' },
      { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'customerName', label: 'مشتری' },
      { key: 'kind', label: 'نوع', render: (r) => `<span class="badge ${r.kind === 'order' ? 'gold' : ''}">${r.kind === 'order' ? 'سفارش' : 'پیش‌فاکتور'}</span>` },
      { key: 'total', label: 'مبلغ', type: 'money' },
      { key: 'validUntil', label: 'اعتبار تا', type: 'date' },
      { key: 'status', label: 'وضعیت', render: (r) => ({ open: '<span class="badge info">باز</span>', converted: '<span class="badge success">تبدیل‌شده</span>', cancelled: '<span class="badge danger">لغو</span>' })[r.status] || r.status },
      { key: 'act', label: 'اقدام', render: (r) => r.status === 'open' ? `<div class="row" style="gap:4px"><button class="btn btn-sm btn-ghost" data-convert="${r.id}">فاکتور</button><button class="btn btn-sm btn-danger" data-cancel="${r.id}">لغو</button></div>` : '—' },
    ],
    rows: list, empty: 'پیش‌فاکتوری ثبت نشده است',
  })}</div>`;
}

/* ---------------- برگشت از فروش ---------------- */
function returnsView() {
  const list = sortBy(repo.all('salesReturns'), (r) => `${r.date}`, -1);
  return `
    ${pageHead({ title: 'برگشت از فروش', sub: 'اصلاح موجودی، حساب مشتری و بهای تمام‌شده', actions: `<button class="btn btn-sm btn-primary" data-new-return>${icon('plus', 14)} ثبت برگشت</button>` })}
    <div class="grid grid-3 section">
      ${kpi({ label: 'تعداد برگشت', value: toFa(list.length), icon: 'refresh' })}
      ${kpi({ label: 'مبلغ برگشت‌ها', value: money(list.reduce((s, r) => s + num(r.total), 0)), unit: 'تومان', icon: 'wallet', tone: 'danger' })}
      ${kpi({ label: 'اثر بر سود', value: money(list.reduce((s, r) => s + num(r.profit), 0)), unit: 'تومان', icon: 'trend' })}
    </div>
    ${table({
    columns: [
      { key: 'no', label: 'شماره برگشت' },
      { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'customerName', label: 'مشتری' },
      { key: 'saleNo', label: 'فاکتور مبدأ' },
      { key: 'total', label: 'مبلغ', type: 'money' },
      { key: 'reason', label: 'دلیل' },
      { key: 'refund', label: 'نحوه عودت', render: (r) => r.refundMethod === 'account' ? 'کاهش حساب' : PAY_METHODS.find((m) => m.key === r.refundMethod)?.label || '—' },
    ],
    rows: list, empty: 'برگشتی ثبت نشده است',
  })}`;
}

function returnModal() {
  const sales = sortBy(repo.all('sales').filter((s) => s.status === 'posted'), (s) => `${s.date}`, -1).slice(0, 120);
  openModal({
    title: 'ثبت برگشت از فروش', sub: 'فاکتور و اقلام برگشتی را انتخاب کنید', size: 'wide',
    body: `<div class="form-grid">
      <label class="fld full"><span>فاکتور فروش</span><select class="sel" id="retSale">${sales.map((s) => `<option value="${s.id}">${esc(s.no)} — ${esc(s.customerName)} — ${money(s.total)} تومان</option>`).join('')}</select></label>
      <label class="fld"><span>تاریخ برگشت</span><input class="inp" data-jdate id="retDate" value="${jDate(todayISO(), false)}"></label>
      <label class="fld"><span>نحوه عودت وجه</span><select class="sel" id="retRefund">
        <option value="account">کاهش حساب مشتری</option><option value="cash">نقدی</option><option value="card">کارتخوان</option><option value="bank">انتقال بانکی</option></select></label>
      <label class="fld full"><span>دلیل برگشت</span><input class="inp" id="retReason" placeholder="مثلاً مرجوعی مشتری — بسته‌بندی آسیب‌دیده"></label>
    </div>
    <div id="retLines" style="margin-top:12px"></div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="retSave">ثبت برگشت</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const sel = root.querySelector('#retSale');
  const draw = () => {
    const sale = repo.get('sales', sel.value);
    const returned = returnedQtyByLine(sel.value);
    root.querySelector('#retLines').innerHTML = sale ? table({
      columns: [
        { key: 'name', label: 'کالا' },
        { key: 'qty', label: 'فروش', render: (r) => `${qty(r.qty)} ${esc(r.unit)}` },
        { key: 'returned', label: 'برگشتی', render: (r) => qty(returned[r.id] || 0) },
        { key: 'max', label: 'قابل برگشت', render: (r) => qty(num(r.qty) - num(returned[r.id] || 0)) },
        { key: 'in', label: 'مقدار برگشت', render: (r) => `<input class="inp num" data-ret="${r.id}" value="۰" style="width:76px;min-height:32px" inputmode="decimal">` },
      ],
      rows: sale.lines, dense: true,
    }) : '';
    initInputs(root);
  };
  sel.addEventListener('change', draw);
  draw();
  root.querySelector('#retSave').addEventListener('click', async () => {
    const sale = repo.get('sales', sel.value);
    const items = [...root.querySelectorAll('[data-ret]')].map((inp) => ({ lineId: inp.dataset.ret, qty: num(inp.value) })).filter((i) => i.qty > 0);
    if (!items.length) { toast('مقدار برگشتی را وارد کنید', 'error'); return; }
    await guard(async () => {
      const rec = await returnSale({
        saleId: sale.id, items, date: dateValue(root, 'retDate'), reason: fv(root, 'retReason'),
        refundMethod: root.querySelector('#retRefund').value, fundId: fundForMethod(root.querySelector('#retRefund').value),
      });
      closeModal();
      toast(`برگشت ${rec.no} ثبت شد`, 'success');
      location.hash = '#/sales/returns';
      import('../app.js').then((m) => m.renderRoute());
    }, null);
  });
}

/* ---------------- اتصال رویدادها ---------------- */
/* ---- فرم فروش: رهگیری رویدادها به‌صورت واگذارشده (بازسازی سبد، شنونده‌ها را از دست نمی‌دهد) ---- */
let formRoot = null;
let resultsCloseBound = false;

function rerenderForm() {
  if (!formRoot) return;
  document.body.classList.remove('cart-open');
  formRoot.innerHTML = saleFormHTML();
  initInputs(formRoot);
}

if (typeof document !== 'undefined' && !document.__chawCartEsc) {
  document.__chawCartEsc = true;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('cart-open')) {
      document.body.classList.remove('cart-open');
      document.querySelector('[data-cart-toggle]')?.setAttribute('aria-expanded', 'false');
      document.querySelector('[data-cart-toggle]')?.focus({ preventScroll: true });
    }
  });
}

function mountForm(root, params, ctx) {
  formRoot = root;
  initInputs(root);
  if (root.dataset.saleBound === '1') return;
  root.dataset.saleBound = '1';

  const inForm = () => !!root.querySelector('#saleGrid');
  const lineIndex = (el, attr) => Number(el.getAttribute(attr));

  root.addEventListener('click', async (e) => {
    // سبد موبایل (کشوی پایین) پیش از هر منطق دیگری
    const cartToggle = e.target.closest('[data-cart-toggle]');
    if (cartToggle && inForm()) {
      const open = !document.body.classList.contains('cart-open');
      document.body.classList.toggle('cart-open', open);
      cartToggle.setAttribute('aria-expanded', String(open));
      if (open) root.querySelector('.pos-sheet [data-submit]')?.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest('[data-cart-close]')) {
      document.body.classList.remove('cart-open');
      document.querySelector('[data-cart-toggle]')?.setAttribute('aria-expanded', 'false');
      return;
    }
    if (!inForm()) return;
    const t = e.target;
    const typeBtn = t.closest('[data-type]');
    if (typeBtn) { draft.type = typeBtn.dataset.type; rerenderForm(); return; }
    if (t.closest('[data-toggle-proforma]')) { draft.mode = draft.mode === 'proforma' ? 'sale' : 'proforma'; rerenderForm(); return; }
    if (t.closest('[data-new-customer]')) { quickCustomerModal(rerenderForm); return; }
    if (t.closest('[data-scan]')) {
      const code = window.prompt('بارکد یا کد کالا را وارد کنید:');
      if (!code) return;
      const p = findByBarcode(code.trim());
      if (!p) { toast('کالایی با این بارکد یافت نشد', 'error'); return; }
      addProduct(p.id);
      recalc(root, true);
      return;
    }
    const resetBtn = t.closest('[data-reset]');
    if (resetBtn) {
      if (draft.lines.length && !(await confirmDialog({ title: 'فرم جدید', text: 'اقلام فعلی پاک شود؟' }))) return;
      resetDraft(draft.type, draft.mode);
      rerenderForm();
      return;
    }
    const quick = t.closest('[data-quick-add]');
    if (quick) { addProduct(quick.dataset.quickAdd); recalc(root, true); return; }
    const add = t.closest('[data-add]');
    if (add) {
      addProduct(add.dataset.add);
      const search = root.querySelector('#productSearch');
      const res = root.querySelector('#productResults');
      if (search) search.value = '';
      if (res) res.style.display = 'none';
      recalc(root, true);
      return;
    }
    const rm = t.closest('[data-remove]');
    if (rm) { draft.lines.splice(lineIndex(rm, 'data-remove'), 1); recalc(root, true); return; }
    if (t.closest('[data-add-payment]')) { paymentModal(rerenderForm); return; }
    if (t.closest('[data-pay-cash]')) {
      const plan = planSale(draftPayload());
      draft.payments = [{ method: 'cash', fundId: fundForMethod('cash'), amount: plan.total }];
      rerenderForm();
      return;
    }
    const payRm = t.closest('[data-pay-remove]');
    if (payRm) { draft.payments.splice(lineIndex(payRm, 'data-pay-remove'), 1); rerenderForm(); return; }
    if (t.closest('[data-submit]')) { submitSale(root); return; }
  });

  root.addEventListener('change', (e) => {
    if (!inForm()) return;
    const t = e.target;
    if (t.name === 'warehouseId') { draft.warehouseId = t.value; recalc(root, true); return; }
    if (t.name === 'saleDate') { draft.date = dateValue(root, 'saleDate') || draft.date; return; }
    if (t.name === 'delivery') { draft.delivery = t.value; return; }
    if (t.name === 'validUntil') { draft.validUntil = dateValue(root, 'validUntil'); return; }
    if (t.hasAttribute('data-qty')) { const i = lineIndex(t, 'data-qty'); draft.lines[i].qty = num(t.value); draft.lines[i].unitPrice = null; recalc(root, true); return; }
    if (t.hasAttribute('data-unit')) { const i = lineIndex(t, 'data-unit'); draft.lines[i].unit = t.value; draft.lines[i].unitPrice = null; recalc(root, true); return; }
    if (t.hasAttribute('data-price')) { draft.lines[lineIndex(t, 'data-price')].unitPrice = num(t.value); recalc(root); return; }
    if (t.hasAttribute('data-discount')) { draft.lines[lineIndex(t, 'data-discount')].discount = num(t.value); recalc(root); return; }
    if (t.hasAttribute('data-summary')) { draft[t.dataset.summary] = num(t.value); recalc(root); return; }
    if (t.hasAttribute('data-tax')) { draft.taxEnabled = t.checked; recalc(root); return; }
    if (t.id === 'quickCategory') { drawProductResults(root); return; }
  });

  root.addEventListener('input', (e) => {
    if (!inForm()) return;
    const t = e.target;
    if (t.name === 'note') { draft.note = t.value; return; }
    if (t.id === 'productSearch') { drawProductResults(root); }
  });

  root.addEventListener('picked', (e) => {
    if (!inForm()) return;
    if (!e.target.closest('[data-pick]')) return;
    draft.customerId = pickValue(root, 'customerId');
    const c = customer(draft.customerId);
    if (c) draft.type = c.priceLevel === 'retail' ? 'retail' : 'wholesale';
    rerenderForm();
  });

  root.addEventListener('focusin', (e) => {
    if (e.target.id === 'productSearch') drawProductResults(root);
  });

  if (!resultsCloseBound) {
    resultsCloseBound = true;
    document.addEventListener('click', (e) => {
      const res = document.querySelector('#productResults');
      if (!res || res.style.display === 'none') return;
      if (!res.contains(e.target) && e.target.id !== 'productSearch') res.style.display = 'none';
    });
  }
}

function drawProductResults(root) {
  const search = root.querySelector('#productSearch');
  const results = root.querySelector('#productResults');
  if (!search || !results) return;
  let list = searchProducts(search.value, { limit: 24 });
  const cat = root.querySelector('#quickCategory')?.value;
  if (cat) list = list.filter((p) => p.categoryId === cat);
  results.innerHTML = list.length ? list.map((p) => {
    const stock = stockIn(p.id, draft.warehouseId);
    return `<div class="item" data-add="${p.id}">
      <img src="${productImage(p)}" alt="" style="width:34px;height:34px;border-radius:8px;object-fit:cover">
      <div style="flex:1;min-width:0"><div style="font-size:12.5px">${esc(p.name)}</div>
        <div class="kind">${esc(categoryName(p.categoryId))} · موجودی ${qty(stock)} ${esc(p.baseUnit)} · ${money(resolvePrice(p, { priceLevel: draft.type === 'wholesale' ? 'wholesale' : 'retail', qty: 1, unit: p.baseUnit }).price)}</div></div>
      ${stock <= 0 ? '<span class="badge danger">ناموجود</span>' : `<span class="badge">${money(p.priceRetail)}</span>`}</div>`;
  }).join('') : '<div class="empty">کالایی یافت نشد</div>';
  results.style.display = 'block';
}

function submitSale(root) {
  if (!draft.lines.length) { toast('سبد فاکتور خالی است', 'error'); return; }
  draft.date = dateValue(root, 'saleDate') || draft.date;
  draft.note = fv(root, 'note');
  guard(async () => {
    if (draft.mode === 'proforma') {
      const pf = await saveProforma({ ...draftPayload(), kind: 'proforma', validUntil: draft.validUntil });
      toast(`پیش‌فاکتور ${pf.no} ثبت شد`, 'success');
      draft.lines = []; draft.payments = [];
      location.hash = '#/sales/proformas';
    } else {
      const sale = await postSale({ ...draftPayload(), overrideCredit: true });
      toast(`فاکتور ${sale.no} ثبت شد`, 'success');
      const id = sale.id;
      resetDraft(draft.type, 'sale');
      location.hash = `#/sales/${id}`;
    }
    const { renderRoute } = await import('../app.js');
    renderRoute();
  }, null);
}

/* ---------------- صفحه ---------------- */
export const page = {
  title: 'فروش',
  subtitle: 'عمده و خرده',

  render(params, ctx) {
    const sub = params.segments[0] || '';
    if (sub === 'new') {
      if (params.query.has('type') || params.query.has('mode') || !draft.lines.length) {
        resetDraft(params.query.get('type') === 'wholesale' ? 'wholesale' : 'retail', params.query.get('mode') === 'proforma' ? 'proforma' : 'sale');
      }
      const s = getSettings();
      void s;
      draft.date = draft.date || todayISO();
      return { title: draft.mode === 'proforma' ? 'پیش‌فاکتور جدید' : draft.type === 'wholesale' ? 'فروش عمده جدید' : 'فروش خرده جدید', subtitle: 'ثبت فاکتور با اثر واقعی بر انبار و حساب‌ها', html: saleFormHTML() };
    }
    if (sub === 'invoices') return { title: 'فاکتورهای فروش', subtitle: 'همه اسناد فروش', html: listView('all', params) };
    if (sub === 'wholesale') return { title: 'فروش عمده', subtitle: 'کافه‌ها، فروشگاه‌ها، نمایندگان', html: listView('wholesale', params) };
    if (sub === 'retail') return { title: 'فروش خرده', subtitle: 'فروش سریع به مشتری نهایی', html: listView('retail', params) };
    if (sub === 'proformas') return { title: 'پیش‌فاکتور و سفارش', subtitle: 'مدیریت سفارش‌های باز', html: proformasView() };
    if (sub === 'returns') return { title: 'برگشت از فروش', subtitle: 'اصلاح موجودی و حساب‌ها', html: returnsView() };
    if (sub && sub !== '' && repo.get('sales', sub)) return { title: 'جزئیات فاکتور', subtitle: '', html: saleDetail(sub) };

    // مرکز فروش
    const today = repo.all('sales').filter((s) => s.date === todayISO() && s.status === 'posted');
    const month = presetRange('month');
    const monthSales = repo.all('sales').filter((s) => s.status === 'posted' && inRange(s.date, month.from, month.to));
    const openPf = repo.all('proformas').filter((p) => p.status === 'open');
    return {
      title: 'فروش',
      subtitle: 'عمده و خرده — ثبت، پیگیری و برگشت',
      html: `
      <div class="grid grid-4 section">
        ${kpi({ label: 'فروش امروز', value: money(today.reduce((s, x) => s + num(x.total), 0)), unit: 'تومان', icon: 'cart', tone: 'coffee', hint: `${toFa(today.length)} فاکتور` })}
        ${kpi({ label: 'فروش ماه', value: money(monthSales.reduce((s, x) => s + num(x.total), 0)), unit: 'تومان', icon: 'trend', tone: 'gold', hint: `${toFa(monthSales.length)} فاکتور` })}
        ${kpi({ label: 'سود ناخالص ماه', value: money(monthSales.reduce((s, x) => s + num(x.profit), 0)), unit: 'تومان', icon: 'chart', tone: 'success' })}
        ${kpi({ label: 'سفارش‌های باز', value: toFa(openPf.length), unit: 'مورد', icon: 'receipt', tone: 'info' })}
      </div>
      <div class="grid grid-3 section">
        ${card({ title: 'فروش عمده', sub: 'کافه، فروشگاه، نماینده، سازمانی', body: `<p class="small muted">قیمت اختصاصی مشتری، پله تعداد، سقف اعتبار، نسیه، چک و هزینه ارسال.</p><div class="btn-row" style="margin-top:12px"><a class="btn btn-primary btn-sm" href="#/sales/new?type=wholesale">${icon('plus', 14)} فروش عمده جدید</a><a class="btn btn-sm btn-ghost" href="#/sales/wholesale">فهرست عمده</a></div>` })}
        ${card({ title: 'فروش خرده', sub: 'صندوق سریع', body: `<p class="small muted">جست‌وجوی سریع کالا، بارکد، پرداخت نقدی/کارتخوان و چاپ رسید.</p><div class="btn-row" style="margin-top:12px"><a class="btn btn-primary btn-sm" href="#/sales/new?type=retail">${icon('plus', 14)} فروش خرده جدید</a><a class="btn btn-sm btn-ghost" href="#/sales/retail">فهرست خرده</a></div>` })}
        ${card({ title: 'پیش‌فاکتور و سفارش', sub: 'پیگیری سفارش باز', body: `<p class="small muted">صدور پیش‌فاکتور برای مشتری و تبدیل مستقیم به فاکتور فروش.</p><div class="btn-row" style="margin-top:12px"><a class="btn btn-sm btn-primary" href="#/sales/new?mode=proforma">${icon('plus', 14)} پیش‌فاکتور</a><a class="btn btn-sm btn-ghost" href="#/sales/proformas">فهرست</a></div>` })}
      </div>
      <div class="section">${card({ title: 'آخرین فاکتورها', actions: `<a class="btn btn-sm btn-ghost" href="#/sales/invoices">همه</a>`, body: salesTableHTML(sortBy(repo.all('sales').filter((s) => s.status === 'posted'), (s) => `${s.date}`, -1).slice(0, 8)) })}</div>`,
    };
  },

  mount(root, params, ctx) {
    const sub = params.segments[0] || '';
    if (sub === 'new') {
      if (draft._reset !== true) { draft._reset = true; }
      mountForm(root, params, ctx);
      return;
    }
    if (['invoices', 'wholesale', 'retail', ''].includes(sub)) {
      initInputs(root);
      const draw = () => {
        let rows = repo.all('sales').filter((s) => s.status === 'posted');
        if (sub === 'wholesale') rows = rows.filter((s) => s.type === 'wholesale');
        if (sub === 'retail') rows = rows.filter((s) => s.type === 'retail');
        const q = root.querySelector('#saleSearch')?.value.trim() || '';
        const pf = root.querySelector('#salePayFilter')?.value || '';
        if (q) rows = rows.filter((s) => s.no.includes(q) || s.customerName.includes(q));
        if (pf === 'paid') rows = rows.filter((s) => num(s.total) - num(s.paid) <= 1);
        if (pf === 'partial') rows = rows.filter((s) => num(s.paid) > 0 && num(s.total) - num(s.paid) > 1);
        if (pf === 'credit') rows = rows.filter((s) => num(s.paid) === 0);
        rows = sortBy(rows, (s) => `${s.date}`, -1);
        const holder = root.querySelector('#saleTable');
        if (holder) holder.innerHTML = salesTableHTML(rows);
        root.querySelectorAll('[data-href]').forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.href; }));
      };
      root.querySelector('#saleSearch')?.addEventListener('input', draw);
      root.querySelector('#salePayFilter')?.addEventListener('change', draw);
      draw();
      root.querySelector('[data-export]')?.addEventListener('click', () => guard(async () => {
        const rows = repo.all('sales').filter((s) => s.status === 'posted');
        const { exportReportExcel } = await import('../ui/excel.js');
        await exportReportExcel({
          title: 'فهرست فاکتورهای فروش', subtitle: 'همه اسناد',
          columns: [
            { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'text' }, { key: 'customerName', label: 'مشتری' },
            { key: 'total', label: 'مبلغ کل', type: 'money' }, { key: 'paid', label: 'پرداخت', type: 'money' },
            { key: 'due', label: 'مانده', type: 'money' }, { key: 'profit', label: 'سود', type: 'money' },
          ],
          rows: rows.map((s) => ({ ...s, due: num(s.total) - num(s.paid) })),
          totals: { total: rows.reduce((a, s) => a + num(s.total), 0), paid: rows.reduce((a, s) => a + num(s.paid), 0), profit: rows.reduce((a, s) => a + num(s.profit), 0) },
        });
        toast('فایل اکسل ساخته شد', 'success');
      }, null));
      root.querySelector('[data-print]')?.addEventListener('click', () => {
        const rows = repo.all('sales').filter((s) => s.status === 'posted');
        reportPrintHTML({
          title: 'فهرست فاکتورهای فروش', subtitle: `${toFa(rows.length)} فاکتور`,
          columns: [{ key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ' }, { key: 'customerName', label: 'مشتری' }, { key: 'total', label: 'مبلغ', type: 'money' }],
          rows: rows.map((s) => ({ no: s.no, date: s.date, customerName: s.customerName, total: s.total })),
          totals: { total: rows.reduce((a, s) => a + num(s.total), 0) },
        }, { business: repo.get('meta', 'app')?.business });
        printHTML(document.getElementById('printRoot').innerHTML);
      });
      return;
    }
    if (sub === 'proformas') {
      root.querySelectorAll('[data-convert]').forEach((b) => b.addEventListener('click', async () => {
        const pf = repo.get('proformas', b.dataset.convert);
        const cust = customer(pf.customerId);
        resetDraft(pf.type, 'sale');
        draft.customerId = pf.customerId;
        draft.lines = pf.lines.map((l) => ({ productId: l.productId, name: l.name, unit: l.unit, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount || 0, warehouseId: pf.warehouseId }));
        draft.discount = pf.discount; draft.shipping = pf.shipping; draft.proformaId = pf.id; draft.date = todayISO();
        draft._init = true;
        location.hash = '#/sales/new';
        toast(`پیش‌فاکتور ${pf.no} برای ${cust?.name || ''} بارگذاری شد`, 'success');
      }));
      root.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
        if (!(await confirmDialog({ title: 'لغو پیش‌فاکتور', text: 'این پیش‌فاکتور لغو شود؟' }))) return;
        await guard(() => setProformaStatus(b.dataset.cancel, 'cancelled'), 'لغو شد');
        import('../app.js').then((m) => m.renderRoute());
      }));
      return;
    }
    if (sub === 'returns') {
      root.querySelector('[data-new-return]')?.addEventListener('click', returnModal);
      return;
    }
    // جزئیات فاکتور
    const sale = repo.get('sales', sub);
    if (sale) {
      root.querySelector('[data-print]')?.addEventListener('click', () => {
        printHTML(invoiceHTML(sale, repo.get('meta', 'app'), { title: 'فاکتور فروش' }));
      });
      root.querySelector('[data-receive]')?.addEventListener('click', () => {
        const remaining = num(sale.total) - num(sale.paid);
        openModal({
          title: `ثبت دریافت بابت فاکتور ${sale.no}`, size: 'slim',
          body: `<div class="form-grid" style="grid-template-columns:1fr">
            <label class="fld"><span>روش دریافت</span><select class="sel" id="rcMethod">${PAY_METHODS.map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
            <label class="fld"><span>حساب</span><select class="sel" id="rcFund">${fundsBalances().map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>
            <label class="fld"><span>مبلغ</span><input class="inp money" inputmode="numeric" data-money id="rcAmount" value="${toFa(fmt(remaining))}"></label>
            <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="rcDate" value="${jDate(todayISO(), false)}"></label>
            <div class="hint">این دریافت فقط مانده بدهی را کم می‌کند و فروش جدید محسوب نمی‌شود.</div>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="rcSave">ثبت دریافت</button>`,
        });
        const modal = document.getElementById('modalRoot');
        initInputs(modal);
        modal.querySelector('#rcSave').addEventListener('click', async () => {
          await guard(async () => {
            const method = modal.querySelector('#rcMethod').value;
            const rec = await recordPayment({
              direction: 'in', partyType: 'customer', partyId: sale.customerId, amount: fnum(modal, 'rcAmount'),
              method, fundId: modal.querySelector('#rcFund').value, date: dateValue(modal, 'rcDate'),
              refType: 'sale', refId: sale.id, note: `دریافت بابت فاکتور ${sale.no}`,
            });
            closeModal();
            toast('دریافت ثبت شد', 'success');
            import('../app.js').then((m) => m.renderRoute());
          }, null);
        });
      });
      root.querySelector('[data-return]')?.addEventListener('click', returnModal);
      root.querySelector('[data-void]')?.addEventListener('click', () => {
        openModal({
          title: `ابطال فاکتور ${sale.no}`, sub: 'سند حذف نمی‌شود؛ موجودی، وجه و دفتر اصلاح می‌گردد.', size: 'slim',
          body: `<div class="stack">
            <label class="fld"><span>دلیل ابطال</span><textarea class="inp" id="voidReason" rows="3" placeholder="مثلاً فاکتور اشتباه صادر شده است"></textarea></label>
            <div class="hint">پس از ابطال: اقلام به انبار بازمی‌گردند، سند معکوس حسابداری ثبت می‌شود، وجه دریافتی برگشت می‌خورد و سند اصلی با علامت ابطال باقی می‌ماند.</div>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-danger" id="voidDo">ابطال فاکتور</button>`,
        });
        const mr = document.getElementById('modalRoot');
        mr.querySelector('#voidDo').addEventListener('click', () => guard(async () => {
          await voidSale(sale.id, { reason: mr.querySelector('#voidReason').value.trim() });
          closeModal(); toast('فاکتور ابطال شد و اسناد اصلاح گردید', 'success');
          const { renderRoute } = await import('../app.js'); renderRoute();
        }, null));
      });
    }
  },
};

export { draft, resetDraft, invoiceHTML as saleInvoiceHTML };
