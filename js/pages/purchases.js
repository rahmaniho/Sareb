/* ============================================================
   CHAW COFFEE — خرید، تأمین‌کنندگان و برگشت از خرید
   ============================================================ */

import { repo } from '../core/db.js';
import { money, fmt, num, qty, toFa, esc, sortBy, todayISO, inRange, pct } from '../core/utils.js';
import { jDate, jDateLong, presetRange, parseDateInput } from '../core/jalaali.js';
import {
  icon, card, kpi, table, field, openModal, closeModal, toast, guard, initInputs, fv, fnum, picker, pickValue,
  pageHead, emptyState, printHTML, confirmDialog, dateValue, paymentStatus, optionsFrom,
} from '../ui/components.js';
import { moneyToWords } from '../core/money.js';
import {
  planPurchase, postPurchase, purchases, purchaseReturns, planPurchaseReturn, returnPurchase, recordPackagingPurchase,
} from '../services/purchases.js';
import {
  suppliers, supplier, saveSupplier, partyBalance, partyStatement, partyDependencies, deleteParty,
} from '../services/parties.js';
import { products, warehouses, searchProducts, categoryName, activeProducts, warehouseName } from '../services/catalog.js';
import { stockIn, saleUnits, unitFactor } from '../services/inventory.js';
import { recordPayment, fundsBalances, fundForMethod, PAY_METHODS } from '../services/accounting.js';
import { getSettings } from '../services/settings.js';
import { exportReportExcel, reportPrintHTML } from '../ui/excel.js';

const SUPPLIER_TYPES = { coffee: 'واردکننده قهوه', packaging: 'بسته‌بندی و ملزومات', equipment: 'تجهیزات', service: 'خدمات', other: 'سایر' };
const supplierTypeLabel = (t) => SUPPLIER_TYPES[t] || 'سایر';

/* ---------------- وضعیت فرم خرید ---------------- */
const pd = {
  supplierId: '', warehouseId: 'wh_roast', date: todayISO(), lines: [], freight: 0, packaging: 0,
  discount: 0, taxEnabled: false, payments: [], note: '', dueDate: '',
};

function resetPurchase() {
  Object.assign(pd, {
    supplierId: '', warehouseId: 'wh_roast', date: todayISO(), lines: [], freight: 0, packaging: 0,
    discount: 0, taxEnabled: !!(repo.get('meta', 'app')?.taxEnabled), payments: [], note: '', dueDate: '',
  });
}

/* ---------------- فرم خرید ---------------- */
function purchaseFormHTML() {
  const plan = pd.lines.length ? (() => { try { return planPurchase({ ...pd }); } catch { return null; } })() : null;
  return `
  ${pageHead({
    title: 'فاکتور خرید جدید', sub: 'کرایه حمل و هزینه بسته‌بندی در بهای تمام‌شده کالا سرشکن می‌شود',
    back: '#/purchases',
    actions: `<button class="btn btn-sm btn-ghost" data-pkg-expense>${icon('receipt', 14)} خرید ملزومات</button>
      <button class="btn btn-sm btn-primary" data-submit-purchase>${icon('save', 15)} ثبت فاکتور خرید</button>`,
  })}
  <div class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(300px,1fr);align-items:start">
    <div class="stack">
      <div class="card">
        <div class="form-grid">
          <label class="fld"><span>تأمین‌کننده</span><select class="sel" name="supplierId">
            <option value="">— انتخاب تأمین‌کننده —</option>
            ${suppliers().filter((s) => s.active !== false).map((s) => `<option value="${s.id}" ${pd.supplierId === s.id ? 'selected' : ''}>${esc(s.name)}${s.company ? ` — ${esc(s.company)}` : ''}</option>`).join('')}
          </select></label>
          <label class="fld"><span>تاریخ فاکتور</span><input class="inp" data-jdate name="purDate" value="${jDate(pd.date, false)}"></label>
          <label class="fld"><span>سررسید پرداخت</span><input class="inp" data-jdate name="purDue" value="${pd.dueDate ? jDate(pd.dueDate, false) : ''}"></label>
          <label class="fld"><span>انبار دریافت</span><select class="sel" name="purWh">${warehouses().map((w) => `<option value="${w.id}" ${pd.warehouseId === w.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>
        </div>
        <div class="row" style="margin-top:8px"><button class="btn btn-sm btn-ghost" data-new-supplier>${icon('plus', 14)} تأمین‌کننده جدید</button>
        ${pd.supplierId ? `<span class="badge ${partyBalance('supplier', pd.supplierId) > 0 ? 'danger' : 'success'}">مانده حساب: ${money(partyBalance('supplier', pd.supplierId))} تومان</span>` : ''}</div>
      </div>

      <div class="card">
        <div class="card-head"><h3>اقلام خرید</h3><div class="spacer"></div><span class="small muted">${toFa(pd.lines.length)} قلم</span></div>
        <div style="position:relative;margin-bottom:10px">
          <input class="inp" id="purSearch" placeholder="جست‌وجوی کالا برای افزودن…" autocomplete="off">
          <div id="purResults" class="search-panel" style="display:none;position:absolute;top:calc(100% + 4px);inset-inline:0;max-height:300px;z-index:30"></div>
        </div>
        <div id="purCart">${purchaseCartHTML(plan)}</div>
      </div>

      <div class="card">
        <div class="card-head"><h3>هزینه‌های جانبی و یادداشت</h3></div>
        <div class="form-grid" style="grid-template-columns:1fr 1fr">
          <label class="fld"><span>کرایه حمل (تومان)</span><input class="inp money" data-cost="freight" value="${toFa(fmt(pd.freight))}" inputmode="numeric"></label>
          <label class="fld"><span>هزینه بسته‌بندی (تومان)</span><input class="inp money" data-cost="packaging" value="${toFa(fmt(pd.packaging))}" inputmode="numeric"></label>
          <label class="fld full"><span>یادداشت</span><textarea class="inp" name="purNote" rows="2">${esc(pd.note)}</textarea></label>
        </div>
        <div class="hint">کرایه و بسته‌بندی به نسبت مبلغ هر قلم بین اقلام تقسیم و وارد بهای تمام‌شده می‌شود؛ بنابراین سود فروش واقعی محاسبه می‌گردد.</div>
      </div>
    </div>
    <div class="stack" id="purTotals">${purchaseTotalsHTML(plan)}</div>
  </div>`;
}

function purchaseCartHTML(plan) {
  if (!pd.lines.length) return emptyState({ title: 'فاکتور خرید خالی است', text: 'کالا را جست‌وجو کنید یا از فهرست زیر انتخاب کنید.', icon: 'truck' });
  return `<div class="table-wrap"><table class="tbl">
    <thead><tr><th>کالا</th><th style="width:130px">مقدار / واحد</th><th style="width:110px">قیمت خرید</th><th style="width:96px">تخفیف</th><th style="width:100px">مبلغ</th><th style="width:74px"></th></tr></thead>
    <tbody>${pd.lines.map((l, i) => {
      const p = repo.get('products', l.productId);
      const line = plan?.lines[i];
      const units = p ? saleUnits(p) : [{ name: l.unit, factor: 1 }];
      const hasBatch = p && (p.kind === 'coffee');
      const hasSerial = p && p.kind === 'equipment';
      return `<tr data-line="${i}">
        <td data-label="کالا"><div style="font-weight:600">${esc(l.name)}</div>
          <div class="small muted">${p ? esc(categoryName(p.categoryId)) : ''} ${l.batch?.batchNo ? `· بچ ${esc(l.batch.batchNo)}` : ''} ${(l.serials || []).length ? `· ${toFa(l.serials.length)} سریال` : ''}
          ${line ? `· بهای هر ${esc(p?.baseUnit || '')}: ${money(line.unitCost)}` : ''}</div></td>
        <td data-label="مقدار"><div style="display:flex;gap:4px">
          <input class="inp num" data-qty="${i}" value="${toFa(qty(l.qty))}" style="width:60px;min-height:34px" inputmode="decimal">
          <select class="sel" data-unit="${i}" style="min-height:34px;padding:2px 4px">${units.map((u) => `<option value="${esc(u.name)}" ${u.name === l.unit ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>
        </div></td>
        <td data-label="قیمت"><input class="inp money" inputmode="numeric" data-price="${i}" value="${toFa(fmt(l.unitPrice))}" style="width:100px;min-height:34px"></td>
        <td data-label="تخفیف"><input class="inp money" inputmode="numeric" data-discount="${i}" value="${toFa(fmt(l.discount || 0))}" style="width:84px;min-height:34px"></td>
        <td data-label="مبلغ" class="money">${money(line?.net || 0)}</td>
        <td data-label="" class="no-label"><div class="row" style="gap:3px">
          ${hasBatch ? `<button class="btn btn-sm btn-ghost" data-batch="${i}" title="بچ">${icon('tag', 13)}</button>` : ''}
          ${hasSerial ? `<button class="btn btn-sm btn-ghost" data-serial="${i}" title="شماره سریال">${icon('machine', 13)}</button>` : ''}
          <button class="btn btn-sm btn-danger" data-remove-p="${i}">${icon('trash', 13)}</button></div></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

function purchaseTotalsHTML(plan) {
  const paid = pd.payments.reduce((s, p) => s + num(p.amount), 0);
  return `
    <div class="card">
      <div class="card-head"><h3>جمع فاکتور خرید</h3></div>
      <label class="fld"><span>تخفیف فاکتور</span><input class="inp money" inputmode="numeric" data-ptotal="discount" value="${toFa(fmt(pd.discount))}"></label>
      <label class="check" style="margin-top:8px"><input type="checkbox" data-ptax ${pd.taxEnabled ? 'checked' : ''}><span>مالیات بر ارزش افزوده (اعتبار مالیاتی)</span></label>
      <div class="divider"></div>
      <div class="row between"><span class="small muted">جمع اقلام</span><span>${money(plan?.subtotal || 0)}</span></div>
      ${plan?.discount ? `<div class="row between"><span class="small muted">تخفیف</span><span>− ${money(plan.discount)}</span></div>` : ''}
      ${plan?.freight ? `<div class="row between"><span class="small muted">کرایه حمل</span><span>${money(plan.freight)}</span></div>` : ''}
      ${plan?.packagingCost ? `<div class="row between"><span class="small muted">بسته‌بندی</span><span>${money(plan.packagingCost)}</span></div>` : ''}
      ${plan?.taxAmount ? `<div class="row between"><span class="small muted">مالیات ${toFa(plan.taxRate)}٪</span><span>${money(plan.taxAmount)}</span></div>` : ''}
      <div class="divider"></div>
      <div class="row between" style="align-items:baseline"><b>قابل پرداخت</b><b style="font-size:18px">${money(plan?.total || 0)}</b></div>
      <div class="small muted" style="margin-top:4px">${moneyToWords(plan?.total || 0)}</div>
      <div class="divider"></div>
      <div class="row between"><span class="small muted">بهای تمام‌شده کل اقلام</span><b>${money(plan?.landCost || 0)}</b></div>
    </div>
    <div class="card">
      <div class="card-head"><h3>پرداخت به تأمین‌کننده</h3><div class="spacer"></div><button class="btn btn-sm btn-ghost" data-pay-full>نقدی کامل</button></div>
      ${pd.payments.map((p, i) => `<div class="row between" style="padding:5px 0;border-bottom:1px dashed var(--line)">
        <span><span class="badge info">${PAY_METHODS.find((m) => m.key === p.method)?.label || p.method}</span> ${p.method === 'cheque' ? `چک ${esc(p.cheque?.no || '')}` : ''}</span>
        <span class="row" style="gap:6px"><b>${money(p.amount)}</b><button class="btn btn-sm btn-danger" data-pay-del="${i}">${icon('close', 12)}</button></span></div>`).join('') || '<div class="small muted">بدون پرداخت — خرید نسیه/اعتباری</div>'}
      <div class="row" style="margin-top:8px"><button class="btn btn-sm btn-ghost" data-add-ppay>${icon('plus', 14)} افزودن پرداخت</button></div>
      <div class="divider"></div>
      <div class="row between"><span class="small muted">پرداخت‌شده</span><b>${money(paid)}</b></div>
      <div class="row between"><span class="small muted">مانده بدهی</span><b>${money(Math.max(0, (plan?.total || 0) - paid))}</b></div>
      <button class="btn btn-primary btn-block submit-sticky" style="margin-top:10px" data-submit-purchase>${icon('save', 15)} ثبت فاکتور خرید</button>
    </div>`;
}

function recalcPurchase(root, full = false) {
  let plan = null;
  try { plan = pd.lines.length ? planPurchase({ ...pd }) : null; } catch { plan = null; }
  const cart = root.querySelector('#purCart');
  if (cart) cart.innerHTML = purchaseCartHTML(plan);
  const totals = root.querySelector('#purTotals');
  if (totals) totals.innerHTML = purchaseTotalsHTML(plan);
}

function addPurchaseLine(productId) {
  const p = repo.get('products', productId);
  if (!p) return;
  pd.lines.push({
    productId, name: p.name, unit: p.baseUnit, qty: 1, unitPrice: num(p.purchasePrice) || Math.round(num(p.avgCost)),
    discount: 0, batch: { batchNo: p.coffee?.batchNo || '', roastDate: '', prodDate: '', expiryDate: '' }, serials: [],
  });
}

let purRoot = null;

function rerenderPur() {
  if (!purRoot) return;
  purRoot.innerHTML = purchaseFormHTML();
  initInputs(purRoot);
}

function drawPurResults(root) {
  const search = root.querySelector('#purSearch');
  const results = root.querySelector('#purResults');
  if (!search || !results) return;
  const list = searchProducts(search.value, { limit: 24 });
  results.innerHTML = list.length ? list.map((p) => `<div class="item" data-addp="${p.id}">
      <div style="flex:1"><div style="font-size:12.5px">${esc(p.name)}</div>
      <div class="kind">${esc(categoryName(p.categoryId))} · موجودی ${qty(stockIn(p.id, pd.warehouseId))} · خرید آخر ${money(p.purchasePrice)}</div></div>
      <span class="badge">${esc(p.baseUnit)}</span></div>`).join('') : '<div class="empty">کالایی یافت نشد</div>';
  results.style.display = 'block';
}

function bindPurchaseForm(root, ctx) {
  purRoot = root;
  initInputs(root);
  if (root.dataset.purBound === '1') return;
  root.dataset.purBound = '1';
  const inForm = () => !!root.querySelector('#purTotals');

  root.addEventListener('click', (e) => {
    if (!inForm()) return;
    const t = e.target;
    if (t.closest('[data-new-supplier]')) { supplierModal(null, () => rerenderPur()); return; }
    const addp = t.closest('[data-addp]');
    if (addp) {
      addPurchaseLine(addp.dataset.addp);
      const s = root.querySelector('#purSearch');
      const res = root.querySelector('#purResults');
      if (s) s.value = '';
      if (res) res.style.display = 'none';
      recalcPurchase(root, true);
      return;
    }
    const rm = t.closest('[data-remove-p]');
    if (rm) { pd.lines.splice(Number(rm.dataset.removeP), 1); recalcPurchase(root, true); return; }
    const batchBtn = t.closest('[data-batch]');
    if (batchBtn) { batchModal(Number(batchBtn.dataset.batch), () => { recalcPurchase(root, true); }); return; }
    const serBtn = t.closest('[data-serial]');
    if (serBtn) { serialModal(Number(serBtn.dataset.serial), () => { recalcPurchase(root, true); }); return; }
    if (t.closest('[data-add-ppay]')) { purchasePayModal(() => rerenderPur()); return; }
    if (t.closest('[data-pay-full]')) {
      const plan = planPurchase({ ...pd });
      pd.payments = [{ method: 'cash', amount: plan.total }];
      rerenderPur();
      return;
    }
    const payDel = t.closest('[data-pay-del]');
    if (payDel) { pd.payments.splice(Number(payDel.dataset.payDel), 1); rerenderPur(); return; }
    if (t.closest('[data-submit-purchase]')) { submitPurchase(root); return; }
    if (t.closest('[data-pkg-expense]')) { packagingExpenseModal(); return; }
  });

  root.addEventListener('change', (e) => {
    if (!inForm()) return;
    const t = e.target;
    if (t.name === 'supplierId') {
      pd.supplierId = t.value;
      const sup = supplier(pd.supplierId);
      if (sup?.paymentTermDays) pd.dueDate = addDaysISO(num(sup.paymentTermDays));
      rerenderPur();
      return;
    }
    if (t.name === 'purWh') { pd.warehouseId = t.value; recalcPurchase(root, true); return; }
    if (t.name === 'purDate') { pd.date = dateValue(root, 'purDate') || pd.date; return; }
    if (t.name === 'purDue') { pd.dueDate = dateValue(root, 'purDue'); return; }
    if (t.hasAttribute('data-qty')) { pd.lines[Number(t.dataset.qty)].qty = num(t.value); recalcPurchase(root, true); return; }
    if (t.hasAttribute('data-unit')) { pd.lines[Number(t.dataset.unit)].unit = t.value; recalcPurchase(root, true); return; }
    if (t.hasAttribute('data-price')) { pd.lines[Number(t.dataset.price)].unitPrice = num(t.value); recalcPurchase(root, true); return; }
    if (t.hasAttribute('data-discount')) { pd.lines[Number(t.dataset.discount)].discount = num(t.value); recalcPurchase(root, true); return; }
    if (t.hasAttribute('data-cost')) { pd[t.dataset.cost] = num(t.value); recalcPurchase(root, true); return; }
    if (t.hasAttribute('data-ptotal')) { pd[t.dataset.ptotal] = num(t.value); recalcPurchase(root, true); return; }
    if (t.hasAttribute('data-ptax')) { pd.taxEnabled = t.checked; recalcPurchase(root, true); return; }
  });

  root.addEventListener('input', (e) => {
    if (!inForm()) return;
    if (e.target.name === 'purNote') pd.note = e.target.value;
    if (e.target.id === 'purSearch') drawPurResults(root);
  });
  root.addEventListener('focusin', (e) => {
    if (e.target.id === 'purSearch') drawPurResults(root);
  });
}

function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + num(days));
  return d.toISOString().slice(0, 10);
}


function submitPurchase(root) {
  if (!pd.lines.length) { toast('فاکتور خرید خالی است', 'error'); return; }
  if (!pd.supplierId) { toast('تأمین‌کننده را انتخاب کنید', 'error'); return; }
  pd.note = fv(root, 'purNote');
  pd.date = dateValue(root, 'purDate') || pd.date;
  guard(async () => {
    const rec = await postPurchase({ ...pd });
    toast(`فاکتور خرید ${rec.no} ثبت شد`, 'success');
    resetPurchase();
    location.hash = `#/purchases/${rec.id}`;
    const { renderRoute } = await import('../app.js');
    renderRoute();
  }, null);
}

function batchModal(index, done) {
  const line = pd.lines[index];
  const b = line.batch || {};
  openModal({
    title: `بچ و تاریخ‌های ${esc(line.name)}`, size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      ${field({ label: 'شماره بچ', name: 'bNo', value: b.batchNo, dir: 'ltr', placeholder: 'B-1405-07' })}
      <label class="fld"><span>تاریخ رست</span><input class="inp" data-jdate name="bRoast" value="${b.roastDate ? jDate(b.roastDate, false) : ''}"></label>
      <label class="fld"><span>تاریخ تولید</span><input class="inp" data-jdate name="bProd" value="${b.prodDate ? jDate(b.prodDate, false) : ''}"></label>
      <label class="fld"><span>تاریخ انقضا</span><input class="inp" data-jdate name="bExp" value="${b.expiryDate ? jDate(b.expiryDate, false) : ''}"></label>
      <div class="hint">بچ برای ردیابی و هشدار انقضا در انبار ثبت می‌شود.</div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="bSave">ثبت</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#bSave').addEventListener('click', () => {
    line.batch = {
      batchNo: fv(root, 'bNo'), roastDate: dateValue(root, 'bRoast'),
      prodDate: dateValue(root, 'bProd'), expiryDate: dateValue(root, 'bExp'),
    };
    closeModal(); done();
  });
}

function serialModal(index, done) {
  const line = pd.lines[index];
  openModal({
    title: `شماره سریال دستگاه — ${esc(line.name)}`, size: 'slim',
    body: `<div class="stack">
      <label class="fld"><span>هر سریال در یک خط (اختیاری: سریال|مدل|سال)</span>
        <textarea class="inp" id="serLines" rows="6" dir="ltr">${(line.serials || []).map((s) => [s.serial, s.model, s.year].filter(Boolean).join('|')).join('\n')}</textarea></label>
      <div class="hint">برای هر سریال یک واحد تجهیزات با گارانتی ثبت می‌شود و در فروش قابل انتخاب است.</div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="sSave">ثبت</button>`,
  });
  const root = document.getElementById('modalRoot');
  root.querySelector('#sSave').addEventListener('click', () => {
    const rows = root.querySelector('#serLines').value.split('\n').map((t) => t.trim()).filter(Boolean).map((t) => {
      const [serial, model, year] = t.split('|').map((x) => (x || '').trim());
      return { serial, model: model || '', year: year || '', warrantyMonths: 12 };
    });
    line.serials = rows;
    closeModal(); done();
  });
}

function purchasePayModal(done) {
  const fundList = fundsBalances();
  openModal({
    title: 'پرداخت به تأمین‌کننده', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <label class="fld"><span>روش</span><select class="sel" id="ppMethod">${PAY_METHODS.filter((m) => m.key !== 'barter').map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
      <label class="fld"><span>حساب</span><select class="sel" id="ppFund">${fundList.map((f) => `<option value="${f.id}">${esc(f.name)} (${money(f.balance)})</option>`).join('')}</select></label>
      <label class="fld"><span>مبلغ</span><input class="inp money" inputmode="numeric" data-money id="ppAmount"></label>
      <div id="ppCheque" style="display:none" class="form-grid">
        <label class="fld"><span>شماره چک</span><input class="inp" id="ppNo" dir="ltr"></label>
        <label class="fld"><span>سررسید</span><input class="inp" data-jdate id="ppDue"></label>
        <label class="fld"><span>بانک</span><input class="inp" id="ppBank"></label>
      </div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="ppSave">افزودن</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const m = root.querySelector('#ppMethod');
  m.addEventListener('change', () => { root.querySelector('#ppCheque').style.display = m.value === 'cheque' ? 'grid' : 'none'; });
  const plan = planPurchase({ ...pd });
  root.querySelector('#ppAmount').value = toFa(fmt(Math.max(0, plan.total)));
  root.querySelector('#ppSave').addEventListener('click', () => {
    const amount = fnum(root, 'ppAmount');
    if (amount <= 0) { toast('مبلغ را وارد کنید', 'error'); return; }
    const pay = { method: m.value, fundId: root.querySelector('#ppFund').value, amount };
    if (m.value === 'cheque') {
      const due = parseDateInput(root.querySelector('#ppDue').value);
      if (!due) { toast('تاریخ سررسید چک لازم است', 'error'); return; }
      pay.cheque = { no: root.querySelector('#ppNo').value.trim(), dueDate: due, bankName: root.querySelector('#ppBank').value.trim() };
      pay.fundId = '';
    }
    pd.payments.push(pay);
    closeModal(); done();
  });
}

function packagingExpenseModal() {
  openModal({
    title: 'خرید ملزومات بسته‌بندی', size: 'slim',
    body: `<div class="stack">
      ${field({ label: 'عنوان', name: 'pkTitle', value: 'خرید ملزومات بسته‌بندی' })}
      ${field({ label: 'مبلغ', name: 'pkAmount', type: 'money' })}
      <label class="fld"><span>روش پرداخت</span><select class="sel" name="pkMethod">${PAY_METHODS.map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
      <div class="hint">این سند هزینه بسته‌بندی را به حساب هزینه منتقل می‌کند (بدون افزایش موجودی).</div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="pkSave">ثبت</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#pkSave').addEventListener('click', () => guard(async () => {
    await recordPackagingPurchase({
      title: fv(root, 'pkTitle'), amount: fnum(root, 'pkAmount'),
      method: fv(root, 'pkMethod'), fundId: fundForMethod(fv(root, 'pkMethod')),
    });
    closeModal(); toast('هزینه بسته‌بندی ثبت شد', 'success');
  }, null));
}

/* ---------------- مودال تأمین‌کننده ---------------- */
function supplierModal(rec, done) {
  openModal({
    title: rec ? 'ویرایش تأمین‌کننده' : 'تأمین‌کننده جدید', size: 'wide',
    body: `<div class="form-grid">
      ${field({ label: 'نام', name: 'sName', value: rec?.name, required: true, placeholder: 'بازرگانی دانه طلایی' })}
      ${field({ label: 'شرکت', name: 'sCompany', value: rec?.company })}
      ${field({ label: 'تلفن', name: 'sPhone', value: rec?.phone, dir: 'ltr' })}
      ${field({ label: 'شهر', name: 'sCity', value: rec?.city })}
      <label class="fld"><span>نوع</span><select class="sel" name="sType">
        <option value="coffee" ${rec?.type === 'coffee' ? 'selected' : ''}>واردکننده قهوه</option>
        <option value="packaging" ${rec?.type === 'packaging' ? 'selected' : ''}>بسته‌بندی و ملزومات</option>
        <option value="equipment" ${rec?.type === 'equipment' ? 'selected' : ''}>تجهیزات</option>
        <option value="service" ${rec?.type === 'service' ? 'selected' : ''}>خدمات</option>
        <option value="other" ${!rec || rec?.type === 'other' ? 'selected' : ''}>سایر</option></select></label>
      ${field({ label: 'مهلت پرداخت (روز)', name: 'sTerm', value: rec?.paymentTermDays ?? 0, type: 'number' })}
      ${field({ label: 'شماره حساب / شبا', name: 'sIban', value: rec?.iban, dir: 'ltr' })}
      <label class="fld full"><span>آدرس</span><textarea class="inp" name="sAddress" rows="2">${esc(rec?.address || '')}</textarea></label>
      <label class="fld full"><span>یادداشت</span><input class="inp" name="sNote" value="${esc(rec?.note || '')}"></label>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="sSaveSup">ذخیره</button>`,
  });
  const root = document.getElementById('modalRoot');
  root.querySelector('#sSaveSup').addEventListener('click', () => guard(async () => {
    const saved = await saveSupplier({
      id: rec?.id, name: fv(root, 'sName'), company: fv(root, 'sCompany'), phone: fv(root, 'sPhone'),
      city: fv(root, 'sCity'), type: fv(root, 'sType'), paymentTermDays: fnum(root, 'sTerm'),
      iban: fv(root, 'sIban'), address: fv(root, 'sAddress'), note: fv(root, 'sNote'),
    });
    closeModal();
    toast('تأمین‌کننده ذخیره شد', 'success');
    if (done) done(saved); else { const { renderRoute } = await import('../app.js'); renderRoute(); }
  }, null));
}

/* ---------------- لیست‌ها ---------------- */
function purchaseListView() {
  const list = sortBy(purchases(), (p) => `${p.date}`, -1);
  const total = list.reduce((s, p) => s + num(p.total), 0);
  const due = list.reduce((s, p) => s + num(p.due), 0);
  return `
  ${pageHead({ title: 'فاکتورهای خرید', sub: 'خرید قهوه، ملزومات و تجهیزات با بهای تمام‌شده واقعی',
    actions: `<button class="btn btn-sm btn-ghost" data-export-pur>${icon('download', 14)} اکسل</button>
      <a class="btn btn-sm btn-primary" href="#/purchases/new">${icon('plus', 14)} خرید جدید</a>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'تعداد فاکتور', value: toFa(list.length), icon: 'truck' })}
    ${kpi({ label: 'جمع خرید', value: money(total), unit: 'تومان', icon: 'cart', tone: 'coffee' })}
    ${kpi({ label: 'مانده بدهی', value: money(due), unit: 'تومان', icon: 'alert', tone: due > 0 ? 'danger' : 'success' })}
    ${kpi({ label: 'تأمین‌کنندگان', value: toFa(suppliers().length), unit: 'مورد', icon: 'users', tone: 'info' })}
  </div>
  ${table({
    columns: [
      { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'supplierName', label: 'تأمین‌کننده' },
      { key: 'subtotal', label: 'اقلام', type: 'money' },
      { key: 'freight', label: 'کرایه', type: 'money' },
      { key: 'total', label: 'مبلغ کل', type: 'money' },
      { key: 'paid', label: 'پرداخت', type: 'money' },
      { key: 'due', label: 'مانده', type: 'money' },
      { key: 'status', label: 'وضعیت', render: (r) => num(r.due) <= 1 ? '<span class="badge success">تسویه</span>' : num(r.paid) > 0 ? '<span class="badge gold">پرداخت جزئی</span>' : '<span class="badge danger">بدهکار</span>' },
    ],
    rows: list, rowHref: (r) => `#/purchases/${r.id}`, empty: 'فاکتور خریدی ثبت نشده',
  })}`;
}

function suppliersView() {
  const list = sortBy(suppliers(), (s) => -partyBalance('supplier', s.id));
  return `
  ${pageHead({ title: 'تأمین‌کنندگان', sub: 'پرونده، مانده حساب و گردش', back: '#/purchases',
    actions: `<button class="btn btn-sm btn-primary" data-new-sup>${icon('plus', 14)} تأمین‌کننده جدید</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'تعداد', value: toFa(list.length), unit: 'مورد', icon: 'users' })}
    ${kpi({ label: 'جمع بدهی به تأمین‌کنندگان', value: money(list.reduce((s, x) => s + Math.max(0, partyBalance('supplier', x.id)), 0)), unit: 'تومان', icon: 'wallet', tone: 'danger' })}
    ${kpi({ label: 'پیش‌پرداخت/بستانکار', value: money(list.reduce((s, x) => s + Math.max(0, -partyBalance('supplier', x.id)), 0)), unit: 'تومان', icon: 'wallet', tone: 'success' })}
  </div>
  ${table({
    columns: [
      { key: 'name', label: 'نام' }, { key: 'company', label: 'شرکت' },
      { key: 'type', label: 'نوع', render: (r) => `<span class="badge">${supplierTypeLabel(r.type)}</span>` },
      { key: 'phone', label: 'تلفن', render: (r) => `<span dir="ltr">${esc(r.phone || '—')}</span>` },
      { key: 'term', label: 'مهلت', render: (r) => `${toFa(r.paymentTermDays || 0)} روز` },
      { key: 'bal', label: 'مانده حساب', render: (r) => { const b = partyBalance('supplier', r.id); return `<b class="${b > 0 ? 'text-danger' : ''}">${money(b)}</b>`; } },
      { key: 'count', label: 'خرید', render: (r) => toFa(purchases().filter((p) => p.supplierId === r.id).length) + ' فاکتور' },
    ],
    rows: list, rowHref: (r) => `#/purchases/suppliers/${r.id}`, empty: 'تأمین‌کننده‌ای ثبت نشده',
  })}`;
}

function supplierDetail(id) {
  const s = supplier(id);
  if (!s) return `<div class="card">${emptyState({ title: 'تأمین‌کننده یافت نشد', action: '<a class="btn" href="#/purchases/suppliers">بازگشت</a>' })}</div>`;
  const st = partyStatement('supplier', id);
  const pur = sortBy(purchases().filter((p) => p.supplierId === id), (p) => `${p.date}`, -1);
  const pays = sortBy(repo.all('payments').filter((p) => p.partyType === 'supplier' && p.partyId === id), (p) => `${p.date}`, -1);
  const chqs = repo.all('cheques').filter((c) => c.partyType === 'supplier' && c.partyId === id);
  return `
  ${pageHead({ title: s.name, sub: `${supplierTypeLabel(s.type)}${s.company ? ` — ${esc(s.company)}` : ''}`, back: '#/purchases/suppliers',
    actions: `<button class="btn btn-sm btn-ghost" data-edit-sup>${icon('edit', 14)} ویرایش</button>
      <button class="btn btn-sm btn-ghost" data-pay-sup>${icon('wallet', 14)} پرداخت</button>
      <a class="btn btn-sm btn-primary" href="#/purchases/new">خرید جدید</a>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'مانده حساب', value: money(partyBalance('supplier', id)), unit: 'تومان', icon: 'wallet', tone: 'danger' })}
    ${kpi({ label: 'جمع خرید', value: money(pur.reduce((a, p) => a + num(p.total), 0)), unit: 'تومان', icon: 'truck' })}
    ${kpi({ label: 'جمع پرداخت', value: money(pays.reduce((a, p) => a + num(p.amount), 0)), unit: 'تومان', icon: 'download', tone: 'success' })}
    ${kpi({ label: 'چک‌های صادره', value: money(chqs.reduce((a, c) => a + num(c.amount), 0)), unit: 'تومان', icon: 'receipt', tone: 'gold' })}
  </div>
  <div class="grid grid-2 section" style="align-items:start">
    <div class="card"><div class="card-head"><h3>مشخصات</h3></div>
      <div class="stack small">
        <div class="row between"><span class="muted">تلفن</span><b dir="ltr">${esc(s.phone || '—')}</b></div>
        <div class="row between"><span class="muted">شهر</span><b>${esc(s.city || '—')}</b></div>
        <div class="row between"><span class="muted">آدرس</span><span>${esc(s.address || '—')}</span></div>
        <div class="row between"><span class="muted">شبا</span><b dir="ltr">${esc(s.iban || '—')}</b></div>
        <div class="row between"><span class="muted">مهلت پرداخت</span><b>${toFa(s.paymentTermDays || 0)} روز</b></div>
        <div class="row between"><span class="muted">یادداشت</span><span>${esc(s.note || '—')}</span></div>
      </div></div>
    <div class="card"><div class="card-head"><h3>گردش حساب</h3><div class="spacer"></div><span class="small muted">${toFa(st.rows.length)} سند</span></div>
      ${table({
    columns: [
      { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'desc', label: 'شرح' },
      { key: 'debit', label: 'بدهکار', type: 'money' },
      { key: 'credit', label: 'بستانکار', type: 'money' },
      { key: 'balance', label: 'مانده', type: 'money' },
    ],
    rows: st.rows.slice(-30), dense: true, empty: 'گردشی ثبت نشده',
  })}</div>
  </div>
  <div class="section">${card({
    title: 'فاکتورهای خرید', body: table({
      columns: [
        { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
        { key: 'total', label: 'مبلغ', type: 'money' }, { key: 'paid', label: 'پرداخت', type: 'money' },
        { key: 'due', label: 'مانده', type: 'money' },
      ],
      rows: pur, rowHref: (r) => `#/purchases/${r.id}`, dense: true, empty: 'خریدی ثبت نشده',
    }),
  })}</div>`;
}

/* ---------------- جزئیات خرید ---------------- */
function purchaseDetail(id) {
  const p = repo.get('purchases', id);
  if (!p) return `<div class="card">${emptyState({ title: 'فاکتور خرید یافت نشد', action: '<a class="btn" href="#/purchases">بازگشت</a>' })}</div>`;
  const pays = repo.all('payments').filter((x) => x.refType === 'purchase' && x.refId === id);
  const rets = repo.all('purchaseReturns').filter((r) => r.purchaseId === id);
  return `
  ${pageHead({ title: `فاکتور خرید ${p.no}`, sub: `${jDateLong(p.date)} — ${esc(p.supplierName)}`, back: '#/purchases',
    actions: `<button class="btn btn-sm btn-ghost" data-print-pur>${icon('print', 14)} چاپ</button>
      ${num(p.due) > 1 ? `<button class="btn btn-sm btn-ghost" data-pay-pur>${icon('wallet', 14)} پرداخت</button>` : ''}
      <button class="btn btn-sm btn-ghost" data-return-pur>${icon('refresh', 14)} برگشت از خرید</button>
      <a class="btn btn-sm btn-primary" href="#/purchases/new">خرید جدید</a>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'مبلغ فاکتور', value: money(p.total), unit: 'تومان', icon: 'truck' })}
    ${kpi({ label: 'پرداخت‌شده', value: money(p.paid), unit: 'تومان', icon: 'wallet', tone: 'success' })}
    ${kpi({ label: 'مانده', value: money(p.due), unit: 'تومان', icon: 'alert', tone: num(p.due) > 0 ? 'danger' : 'success' })}
    ${kpi({ label: 'کرایه + بسته‌بندی', value: money(num(p.freight) + num(p.packagingCost)), unit: 'تومان', icon: 'box', tone: 'gold' })}
  </div>
  <div class="grid grid-2 section" style="align-items:start">
    <div class="card"><div class="card-head"><h3>اقلام و بهای تمام‌شده</h3></div>
      ${table({
    columns: [
      { key: 'name', label: 'کالا' },
      { key: 'qty', label: 'مقدار', render: (r) => `${qty(r.qty)} ${esc(r.unit)}` },
      { key: 'unitPrice', label: 'قیمت', type: 'money' },
      { key: 'allocatedExtra', label: 'سهم کرایه', type: 'money' },
      { key: 'landCost', label: 'بهای تمام‌شده', type: 'money' },
      { key: 'unitCost', label: 'بهای واحد پایه', type: 'money' },
    ],
    rows: p.lines, dense: true,
  })}
      <div class="divider"></div>
      ${['جمع اقلام|' + money(p.subtotal), p.discount ? 'تخفیف|− ' + money(p.discount) : '', p.freight ? 'کرایه|' + money(p.freight) : '', p.taxAmount ? 'مالیات|' + money(p.taxAmount) : '', 'مبلغ کل|' + money(p.total)].filter(Boolean).map((r) => {
    const [k, v] = r.split('|');
    return `<div class="row between" style="padding:2px 0"><span class="small muted">${k}</span><span>${v}</span></div>`;
  }).join('')}
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>اطلاعات سند</h3></div>
        <div class="stack small">
          <div class="row between"><span class="muted">تأمین‌کننده</span><a href="#/purchases/suppliers/${p.supplierId}">${esc(p.supplierName)}</a></div>
          <div class="row between"><span class="muted">انبار</span><span>${esc(warehouseName(p.warehouseId))}</span></div>
          <div class="row between"><span class="muted">سررسید</span><span>${p.dueDate ? jDate(p.dueDate) : '—'}</span></div>
          <div class="row between"><span class="muted">ثبت‌کننده</span><span>${esc(p.user || '—')}</span></div>
          <div class="row between"><span class="muted">یادداشت</span><span>${esc(p.note || '—')}</span></div>
        </div></div>
      <div class="card"><div class="card-head"><h3>پرداخت‌ها</h3></div>
        ${pays.length ? pays.map((x) => `<div class="row between" style="padding:4px 0;border-bottom:1px dashed var(--line)"><span class="small">${jDate(x.date)} — ${PAY_METHODS.find((m) => m.key === x.method)?.label || x.method}</span><b>${money(x.amount)}</b></div>`).join('') : '<div class="small muted">پرداختی ثبت نشده (نسیه).</div>'}</div>
      ${rets.length ? `<div class="card"><div class="card-head"><h3>برگشت‌ها</h3></div>${rets.map((r) => `<div class="row between" style="padding:4px 0;border-bottom:1px dashed var(--line)"><span class="small">${esc(r.no)} — ${jDate(r.date)}</span><b>${money(r.total)}</b></div>`).join('')}</div>` : ''}
    </div>
  </div>`;
}

/* ---------------- برگشت از خرید ---------------- */
function purchaseReturnsView() {
  const list = sortBy(purchaseReturns(), (r) => `${r.date}`, -1);
  return `
  ${pageHead({ title: 'برگشت از خرید', sub: 'خروج کالا از انبار و کاهش بدهی تأمین‌کننده', back: '#/purchases',
    actions: `<button class="btn btn-sm btn-primary" data-new-pret>${icon('plus', 14)} برگشت جدید</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'تعداد', value: toFa(list.length), icon: 'refresh' })}
    ${kpi({ label: 'مبلغ برگشت', value: money(list.reduce((s, r) => s + num(r.total), 0)), unit: 'تومان', icon: 'wallet', tone: 'danger' })}
    ${kpi({ label: 'کاهش موجودی (بهای تمام‌شده)', value: money(list.reduce((s, r) => s + num(r.cost), 0)), unit: 'تومان', icon: 'layers' })}
  </div>
  ${table({
    columns: [
      { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'supplierName', label: 'تأمین‌کننده' }, { key: 'purchaseNo', label: 'فاکتور خرید' },
      { key: 'total', label: 'مبلغ', type: 'money' }, { key: 'cost', label: 'بهای تمام‌شده', type: 'money' },
      { key: 'reason', label: 'دلیل' },
    ],
    rows: list, empty: 'برگشتی ثبت نشده',
  })}`;
}

function purchaseReturnModal() {
  const list = sortBy(purchases(), (p) => `${p.date}`, -1).slice(0, 100);
  openModal({
    title: 'ثبت برگشت از خرید', size: 'wide',
    body: `<div class="form-grid">
      <label class="fld full"><span>فاکتور خرید</span><select class="sel" id="pretSel">${list.map((p) => `<option value="${p.id}">${esc(p.no)} — ${esc(p.supplierName)} — ${money(p.total)}</option>`).join('')}</select></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="pretDate" value="${jDate(todayISO(), false)}"></label>
      <label class="fld"><span>دلیل</span><input class="inp" id="pretReason" placeholder="کالای معیوب / اختلاف وزن"></label>
    </div>
    <div id="pretLines" style="margin-top:12px"></div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="pretSave">ثبت برگشت</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const sel = root.querySelector('#pretSel');
  const draw = () => {
    const p = repo.get('purchases', sel.value);
    root.querySelector('#pretLines').innerHTML = p ? table({
      columns: [
        { key: 'name', label: 'کالا' }, { key: 'qty', label: 'خرید', render: (r) => `${qty(r.qty)} ${esc(r.unit)}` },
        { key: 'unitCost', label: 'بهای واحد پایه', type: 'money' },
        { key: 'in', label: 'مقدار برگشت (واحد پایه)', render: (r) => `<input class="inp num" inputmode="decimal" data-pret="${r.productId}" value="۰" style="width:90px;min-height:32px">` },
      ], rows: p.lines, dense: true,
    }) : '';
    initInputs(root);
  };
  sel.addEventListener('change', draw);
  draw();
  root.querySelector('#pretSave').addEventListener('click', () => {
    const p = repo.get('purchases', sel.value);
    const items = [...root.querySelectorAll('[data-pret]')].map((i) => ({ productId: i.dataset.pret, qtyBase: num(i.value) })).filter((i) => i.qtyBase > 0);
    if (!items.length) { toast('مقدار برگشتی را وارد کنید', 'error'); return; }
    guard(async () => {
      const rec = await returnPurchase({ purchaseId: p.id, items, date: dateValue(root, 'pretDate'), reason: fv(root, 'pretReason') });
      closeModal(); toast(`برگشت ${rec.no} ثبت شد`, 'success');
      const { renderRoute } = await import('../app.js'); renderRoute();
    }, null);
  });
}

/* ---------------- صفحه ---------------- */
export const page = {
  title: 'خرید',
  subtitle: 'تأمین‌کنندگان و فاکتور خرید',

  render(params) {
    const sub = params.segments[0] || '';
    if (!sub) return { title: 'خرید', subtitle: 'تأمین‌کنندگان و فاکتور خرید', html: purchaseListView() };
    if (sub === 'new') { if (!pd.lines.length) resetPurchase(); return { title: 'خرید جدید', subtitle: 'ثبت فاکتور خرید', html: purchaseFormHTML() }; }
    if (sub === 'returns') return { title: 'برگشت از خرید', subtitle: 'اصلاح خرید', html: purchaseReturnsView() };
    if (sub === 'suppliers') {
      const id = params.segments[1];
      if (id) return { title: 'پرونده تأمین‌کننده', subtitle: '', html: supplierDetail(id) };
      return { title: 'تأمین‌کنندگان', subtitle: 'پرونده و مانده حساب', html: suppliersView() };
    }
    const p = repo.get('purchases', sub);
    if (p) return { title: `فاکتور خرید ${p.no}`, subtitle: p.supplierName, html: purchaseDetail(sub) };
    return { title: 'خرید', subtitle: '', html: purchaseListView() };
  },

  mount(root, params) {
    const sub = params.segments[0] || '';
    if (sub === 'new') { bindPurchaseForm(root, null); return; }
    if (sub === 'returns') {
      root.querySelector('[data-new-pret]')?.addEventListener('click', purchaseReturnModal);
      return;
    }
    if (sub === 'suppliers') {
      const id = params.segments[1];
      if (!id) {
        root.querySelector('[data-new-sup]')?.addEventListener('click', () => supplierModal(null));
        return;
      }
      root.querySelector('[data-edit-sup]')?.addEventListener('click', () => supplierModal(supplier(id), () => import('../app.js').then((m) => m.renderRoute())));
      root.querySelector('[data-pay-sup]')?.addEventListener('click', () => supplierPayModal(id));
      return;
    }
    const p = repo.get('purchases', sub);
    if (p) {
      root.querySelector('[data-print-pur]')?.addEventListener('click', () => printPurchase(p));
      root.querySelector('[data-return-pur]')?.addEventListener('click', purchaseReturnModal);
      root.querySelector('[data-pay-pur]')?.addEventListener('click', () => supplierPayModal(p.supplierId, p));
      return;
    }
    root.querySelector('[data-export-pur]')?.addEventListener('click', () => guard(async () => {
      const rows = purchases();
      await exportReportExcel({
        title: 'فاکتورهای خرید', subtitle: `${toFa(rows.length)} فاکتور`,
        columns: [
          { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ' }, { key: 'supplierName', label: 'تأمین‌کننده' },
          { key: 'subtotal', label: 'اقلام', type: 'money' }, { key: 'freight', label: 'کرایه', type: 'money' },
          { key: 'total', label: 'کل', type: 'money' }, { key: 'paid', label: 'پرداخت', type: 'money' }, { key: 'due', label: 'مانده', type: 'money' },
        ],
        rows, totals: { subtotal: rows.reduce((a, r) => a + num(r.subtotal), 0), total: rows.reduce((a, r) => a + num(r.total), 0), due: rows.reduce((a, r) => a + num(r.due), 0) },
      });
      toast('فایل اکسل خرید ساخته شد', 'success');
    }, null));
  },
};

/* ---------------- پرداخت به تأمین‌کننده ---------------- */
function supplierPayModal(supplierId, purchase = null) {
  const bal = partyBalance('supplier', supplierId);
  const fundList = fundsBalances();
  openModal({
    title: `پرداخت به ${supplier(supplierId)?.name || 'تأمین‌کننده'}`, size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <div class="row between"><span class="small muted">مانده بدهی</span><b>${money(bal)} تومان</b></div>
      <label class="fld"><span>روش پرداخت</span><select class="sel" id="spMethod">${PAY_METHODS.filter((m) => m.key !== 'barter').map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
      <label class="fld"><span>حساب</span><select class="sel" id="spFund">${fundList.map((f) => `<option value="${f.id}">${esc(f.name)} (${money(f.balance)})</option>`).join('')}</select></label>
      <label class="fld"><span>مبلغ</span><input class="inp money" inputmode="numeric" data-money id="spAmount" value="${toFa(fmt(purchase ? purchase.due : bal))}"></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="spDate" value="${jDate(todayISO(), false)}"></label>
      <div id="spCheque" style="display:none" class="form-grid">
        <label class="fld"><span>شماره چک</span><input class="inp" id="spNo" dir="ltr"></label>
        <label class="fld"><span>سررسید</span><input class="inp" data-jdate id="spDue"></label>
      </div>
      <div class="hint">پرداخت به تأمین‌کننده هزینه جدید نیست؛ فقط بدهی و موجودی نقدی/بانکی را کاهش می‌دهد.</div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="spSave">ثبت پرداخت</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const m = root.querySelector('#spMethod');
  m.addEventListener('change', () => { root.querySelector('#spCheque').style.display = m.value === 'cheque' ? 'grid' : 'none'; });
  root.querySelector('#spSave').addEventListener('click', () => guard(async () => {
    const method = m.value;
    const amount = fnum(root, 'spAmount');
    const data = {
      direction: 'out', partyType: 'supplier', partyId: supplierId, amount, method,
      fundId: root.querySelector('#spFund').value, date: dateValue(root, 'spDate'),
      refType: purchase ? 'purchase' : 'manual', refId: purchase?.id || '',
      note: purchase ? `پرداخت بابت فاکتور ${purchase.no}` : 'پرداخت به تأمین‌کننده',
    };
    if (method === 'cheque') {
      const due = parseDateInput(root.querySelector('#spDue').value);
      if (!due) throw new Error('تاریخ سررسید چک لازم است');
      data.cheque = { no: root.querySelector('#spNo').value.trim(), dueDate: due };
      data.fundId = '';
    }
    await recordPayment(data);
    closeModal(); toast('پرداخت ثبت شد', 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}

function printPurchase(p) {
  const b = getSettings().business || {};
  const rows = p.lines.map((l, i) => `<tr><td style="text-align:center">${toFa(i + 1)}</td><td>${esc(l.name)}</td>
    <td style="text-align:center">${qty(l.qty)} ${esc(l.unit)}</td><td style="text-align:left">${money(l.unitPrice)}</td>
    <td style="text-align:left">${money(l.net)}</td><td style="text-align:left">${money(l.landCost)}</td></tr>`).join('');
  printHTML(`<div class="invoice-sheet print-a4" dir="rtl">
    <div class="invoice-head"><div class="invoice-brand"><img src="./assets/img/icons/logo.png" alt="">
      <div><h3>${esc(b.name || 'چاو کافی')}</h3><p>${esc(b.address || '')}</p><p>${esc(b.phone || '')}</p></div></div>
      <div class="invoice-meta"><b>فاکتور خرید</b><div>شماره: ${esc(p.no)}</div><div>تاریخ: ${jDate(p.date)}</div></div></div>
    <div class="invoice-parties"><div class="invoice-box"><div class="t">تأمین‌کننده</div><div class="n">${esc(p.supplierName)}</div></div>
      <div class="invoice-box"><div class="t">انبار</div><div class="n">${esc(warehouseName(p.warehouseId))}</div></div></div>
    <table class="invoice-table"><thead><tr><th>#</th><th>کالا</th><th>مقدار</th><th>قیمت</th><th>مبلغ</th><th>بهای تمام‌شده</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="invoice-totals"><table>
      <tr><td>جمع اقلام</td><td style="text-align:left">${money(p.subtotal)}</td></tr>
      ${p.freight ? `<tr><td>کرایه حمل</td><td style="text-align:left">${money(p.freight)}</td></tr>` : ''}
      ${p.packagingCost ? `<tr><td>بسته‌بندی</td><td style="text-align:left">${money(p.packagingCost)}</td></tr>` : ''}
      ${p.taxAmount ? `<tr><td>مالیات</td><td style="text-align:left">${money(p.taxAmount)}</td></tr>` : ''}
      <tr class="grand"><td>مبلغ کل</td><td style="text-align:left">${money(p.total)} تومان</td></tr></table></div>
    <div class="invoice-words">${moneyToWords(p.total)}</div>
    <div style="display:flex;gap:10px;margin-top:16px"><div class="sign-box" style="flex:1">مهر فروشنده</div><div class="sign-box" style="flex:1">امضای خریدار</div></div>
  </div>`);
}

export { pd as purchaseDraft, resetPurchase };
