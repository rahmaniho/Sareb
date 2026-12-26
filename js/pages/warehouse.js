/* ============================================================
   CHAW COFFEE — انبار: موجودی، گردش، انتقال، انبارگردانی، بچ، هشدار
   ============================================================ */

import { repo, withTx, stagePut } from '../core/db.js';
import { money, fmt, num, qty, toFa, esc, sortBy, todayISO, inRange, uid, nowStamp, round2 } from '../core/utils.js';
import { jDate, jDateLong, presetRange, parseDateInput, addJalaliMonths } from '../core/jalaali.js';
import {
  icon, card, kpi, table, field, openModal, closeModal, toast, guard, initInputs, fv, fnum, pickValue,
  pageHead, emptyState, confirmDialog, dateValue, rangeFilter, bindRange, optionsFrom,
} from '../ui/components.js';
import {
  stockIn, totalStock, inventoryValue, productValue, layers, batchesOf, transferStock, adjustStock,
  rebuildStock, lowStockProducts, negativeStockProducts, expiringBatches, saleUnits, unitFactor, resolvePrice,
} from '../services/inventory.js';
import { products, warehouses, categoryName, kindLabel, searchProducts, warehouseName, activeProducts } from '../services/catalog.js';
import { postJournal } from '../services/accounting.js';
import { CODES } from '../core/accounts.js';
import { logAction, currentUser } from '../services/settings.js';
import { exportReportExcel, reportPrintHTML } from '../ui/excel.js';

const MOVE_TYPES = {
  in: 'ورود', out: 'خروج', transfer: 'انتقال', count: 'انبارگردانی', sale: 'فروش', purchase: 'خرید',
  return: 'برگشت', opening: 'موجودی اولیه', waste: 'ضایعات',
};
const moveLabel = (t) => MOVE_TYPES[t] || t || '—';

/* ---------------- موجودی ---------------- */
function inventoryView() {
  const whs = warehouses();
  const stats = {
    value: inventoryValue(), count: products().length,
    out: products().filter((p) => totalStock(p.id) <= 0).length,
    low: lowStockProducts().length,
  };
  return `
  ${pageHead({ title: 'موجودی انبار', sub: 'موجودی لحظه‌ای بر مبنای گردش واقعی انبار',
    actions: `<button class="btn btn-sm btn-ghost" data-export-inv>${icon('download', 14)} اکسل</button>
      <button class="btn btn-sm btn-ghost" data-health>${icon('shield', 14)} سلامت داده</button>
      <a class="btn btn-sm btn-primary" href="#/warehouse/transfer">${icon('arrow', 14)} انتقال</a>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'ارزش موجودی', value: money(stats.value), unit: 'تومان', icon: 'layers', tone: 'gold' })}
    ${kpi({ label: 'تعداد کالا', value: toFa(stats.count), unit: 'قلم', icon: 'box' })}
    ${kpi({ label: 'کالاهای ناموجود', value: toFa(stats.out), unit: 'قلم', icon: 'alert', tone: 'danger' })}
    ${kpi({ label: 'کالاهای کم‌موجود', value: toFa(stats.low), unit: 'قلم', icon: 'bell', tone: 'info' })}
  </div>
  <div class="grid section" style="grid-template-columns:repeat(${Math.min(whs.length, 4)},1fr)">
    ${whs.map((w) => {
    const items = products().filter((p) => stockIn(p.id, w.id) > 0);
    const val = items.reduce((s, p) => s + productValue({ ...p, stock: stockIn(p.id, w.id) }), 0);
    return kpi({ label: w.name, value: money(val), unit: 'تومان', icon: 'warehouse', hint: `${toFa(items.length)} قلم کالا` });
  }).join('')}
  </div>
  <div class="card" style="padding:12px;margin:12px 0">
    <div class="row"><input class="inp" id="invSearch" placeholder="جست‌وجوی کالا…" style="max-width:280px">
      <select aria-label="انبار" class="sel" id="invWh" style="max-width:190px"><option value="">همه انبارها</option>${whs.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>
      <select aria-label="وضعیت موجودی" class="sel" id="invStatus" style="max-width:170px"><option value="">همه</option><option value="out">ناموجود</option><option value="low">کم‌موجود</option></select>
      <div class="btn-row" style="margin-inline-start:auto"><a class="btn btn-sm btn-ghost" href="#/warehouse/alerts">هشدارها</a><a class="btn btn-sm btn-ghost" href="#/warehouse/moves">گردش کالا</a></div></div>
  </div>
  <div id="invTable"></div>`;
}

function inventoryTable(rows, whId) {
  const whs = warehouses();
  return table({
    columns: [
      { key: 'name', label: 'کالا' },
      { key: 'kind', label: 'نوع', render: (r) => `<span class="badge">${kindLabel(r.kind)}</span>` },
      ...(whId ? [] : whs.slice(0, 3).map((w) => ({ key: `wh_${w.id}`, label: w.name, render: (r) => qty(stockIn(r.id, w.id)) }))),
      { key: 'stock', label: 'موجودی کل', render: (r) => `<b class="${num(totalStock(r.id)) <= 0 ? 'text-danger' : ''}">${qty(totalStock(r.id))} ${esc(r.baseUnit)}</b>` },
      { key: 'minStock', label: 'حداقل', type: 'num' },
      { key: 'avgCost', label: 'بهای میانگین', type: 'money' },
      { key: 'value', label: 'ارزش', render: (r) => money(productValue({ ...r, stock: totalStock(r.id) })) },
      { key: 'act', label: '', render: (r) => `<a class="btn btn-sm btn-ghost" href="#/warehouse/cardex?product=${r.id}">کاردکس</a>` },
    ],
    rows, empty: 'کالایی یافت نشد',
  });
}

/* ---------------- گردش کالا ---------------- */
function movesView(params) {
  const range = presetRange('month');
  return `
  ${pageHead({ title: 'گردش کالا', sub: 'همه ورود و خروج‌ها با سند مبدأ', back: '#/warehouse' })}
  <div class="card" style="padding:12px;margin-bottom:12px">
    <div class="row">
      <input class="inp" id="mvSearch" placeholder="کالا، شرح یا شماره سند…" style="max-width:280px">
      <select aria-label="نوع تراکنش" class="sel" id="mvType" style="max-width:170px"><option value="">همه انواع</option>${Object.entries(MOVE_TYPES).filter(([k]) => ['in', 'out', 'transfer', 'count', 'waste'].includes(k)).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <select aria-label="انبار" class="sel" id="mvWh" style="max-width:180px"><option value="">همه انبارها</option>${warehouses().map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>
      <div class="btn-row" style="margin-inline-start:auto"><button class="btn btn-sm btn-ghost" data-export-moves>${icon('download', 14)} اکسل</button></div>
    </div>
  </div>
  <div id="mvTable"></div>`;
}

function movesTable(rows) {
  return table({
    columns: [
      { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'productName', label: 'کالا' },
      { key: 'warehouseId', label: 'انبار', render: (r) => esc(warehouseName(r.warehouseId)) },
      { key: 'type', label: 'نوع', render: (r) => `<span class="badge ${['in', 'purchase', 'opening', 'return'].includes(r.type) ? 'success' : ['out', 'sale', 'waste'].includes(r.type) ? 'danger' : 'info'}">${moveLabel(r.type)}</span>` },
      { key: 'qty', label: 'مقدار', render: (r) => `${num(r.qty) > 0 ? '+' : ''}${qty(r.qty)}` },
      { key: 'unitCost', label: 'بهای واحد', type: 'money' },
      { key: 'value', label: 'ارزش', type: 'money' },
      { key: 'refType', label: 'سند مبدأ', render: (r) => `${moveLabel(r.refType)} ${r.refId ? `<span class="small muted">${esc((r.refId || '').slice(-6))}</span>` : ''}` },
      { key: 'note', label: 'شرح' },
    ],
    rows: rows.slice(0, 300), dense: true, empty: 'گردشی ثبت نشده',
  });
}

/* ---------------- کاردکس ---------------- */
function cardexView(params) {
  const pid = params.query.get('product') || '';
  const p = pid ? repo.get('products', pid) : null;
  const whId = params.query.get('wh') || '';
  return `
  ${pageHead({ title: 'کاردکس کالا', sub: p ? `${p.name} — ${kindLabel(p.kind)}` : 'کالا را انتخاب کنید', back: '#/warehouse',
    actions: p ? `<button class="btn btn-sm btn-ghost" data-print-cardex>${icon('print', 14)} چاپ</button>` : '' })}
  <div class="card" style="padding:12px;margin-bottom:12px">
    <div class="row">
      <select aria-label="انتخاب کالا" class="sel" id="cdProduct" style="max-width:320px"><option value="">— انتخاب کالا —</option>${products().map((x) => `<option value="${x.id}" ${x.id === pid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <select aria-label="انبار شمارش" class="sel" id="cdWh" style="max-width:200px"><option value="">همه انبارها</option>${warehouses().map((w) => `<option value="${w.id}" ${w.id === whId ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select>
      <span class="small muted">${p ? `موجودی: ${qty(totalStock(p.id))} ${esc(p.baseUnit)} — بهای میانگین: ${money(p.avgCost)}` : ''}</span>
    </div>
  </div>
  <div id="cdTable">${p ? cardexTable(pid, whId) : emptyState({ title: 'کالایی انتخاب نشده', text: 'برای دیدن کاردکس، کالا را انتخاب کنید.' })}</div>`;
}

function cardexTable(pid, whId) {
  const moves = sortBy(repo.all('stockMoves').filter((m) => m.productId === pid && (!whId || m.warehouseId === whId)), (m) => `${m.date}-${m.createdAt}`, 1);
  let run = 0;
  const rows = moves.map((m) => {
    run += num(m.qty);
    return { ...m, balance: round2(run) };
  });
  return table({
    columns: [
      { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'warehouseId', label: 'انبار', render: (r) => esc(warehouseName(r.warehouseId)) },
      { key: 'type', label: 'نوع', render: (r) => moveLabel(r.type) },
      { key: 'in', label: 'ورود', render: (r) => num(r.qty) > 0 ? qty(r.qty) : '' },
      { key: 'out', label: 'خروج', render: (r) => num(r.qty) < 0 ? qty(-num(r.qty)) : '' },
      { key: 'balance', label: 'مانده', type: 'num' },
      { key: 'unitCost', label: 'بهای واحد', type: 'money' },
      { key: 'value', label: 'ارزش', type: 'money' },
      { key: 'note', label: 'شرح' },
    ],
    rows: rows.slice(-200).reverse(), dense: true, empty: 'گردشی برای این کالا ثبت نشده',
  });
}

/* ---------------- انتقال ---------------- */
function transferView() {
  const list = sortBy(repo.all('transfers'), (t) => `${t.date}`, -1);
  return `
  ${pageHead({ title: 'انتقال بین انبارها', sub: 'جابه‌جایی موجودی بدون تغییر بهای تمام‌شده', back: '#/warehouse',
    actions: `<button class="btn btn-sm btn-primary" data-new-transfer>${icon('plus', 14)} انتقال جدید</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'تعداد انتقال', value: toFa(list.length), icon: 'arrow' })}
    ${kpi({ label: 'مقدار جابه‌جاشده', value: toFa(list.reduce((s, t) => s + num(t.qtyBase), 0)), unit: 'واحد پایه', icon: 'layers', tone: 'gold' })}
    ${kpi({ label: 'ارزش انتقال‌ها', value: money(list.reduce((s, t) => s + num(t.value), 0)), unit: 'تومان', icon: 'wallet' })}
  </div>
  ${table({
    columns: [
      { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'productName', label: 'کالا' },
      { key: 'fromWarehouseId', label: 'از', render: (r) => esc(warehouseName(r.fromWarehouseId)) },
      { key: 'toWarehouseId', label: 'به', render: (r) => esc(warehouseName(r.toWarehouseId)) },
      { key: 'qtyBase', label: 'مقدار', type: 'num' },
      { key: 'value', label: 'ارزش', type: 'money' },
      { key: 'note', label: 'شرح' },
    ],
    rows: list, empty: 'انتقالی ثبت نشده',
  })}`;
}

function transferModal() {
  openModal({
    title: 'انتقال موجودی بین انبارها', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <label class="fld"><span>کالا</span><select class="sel" id="trProduct">${activeProducts().map((p) => `<option value="${p.id}">${esc(p.name)} — موجودی ${qty(totalStock(p.id))} ${esc(p.baseUnit)}</option>`).join('')}</select></label>
      <div class="form-grid">
        <label class="fld"><span>از انبار</span><select class="sel" id="trFrom">${warehouses().map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select></label>
        <label class="fld"><span>به انبار</span><select class="sel" id="trTo">${warehouses().slice(1).map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select></label>
      </div>
      <label class="fld"><span>مقدار (واحد پایه کالا)</span><input class="inp num" id="trQty" inputmode="decimal"></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="trDate" value="${jDate(todayISO(), false)}"></label>
      ${field({ label: 'توضیح', name: 'trNote', placeholder: 'انتقال برای بسته‌بندی' })}
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="trSave">ثبت انتقال</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#trSave').addEventListener('click', () => guard(async () => {
    const productId = root.querySelector('#trProduct').value;
    const p = repo.get('products', productId);
    const qtyBase = fnum(root, 'trQty');
    const id = uid('trf');
    const no = `TR-${toFa(repo.all('transfers').length + 1)}`;
    const res = await transferStock({
      productId, qtyBase, fromWarehouseId: root.querySelector('#trFrom').value,
      toWarehouseId: root.querySelector('#trTo').value, date: dateValue(root, 'trDate'), refId: id, note: fv(root, 'trNote'),
    });
    await repo.put('transfers', {
      id, no, date: dateValue(root, 'trDate') || todayISO(), productId, productName: p.name,
      fromWarehouseId: root.querySelector('#trFrom').value, toWarehouseId: root.querySelector('#trTo').value,
      qtyBase, value: num(res.cost), unitCost: num(res.unitCost), note: fv(root, 'trNote'),
      user: currentUser()?.name || '', createdAt: nowStamp(),
    });
    await logAction('stock-transfer', 'transfer', id, `${p.name} — ${qtyBase}`);
    closeModal(); toast(`انتقال ${no} ثبت شد`, 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}

/* ---------------- انبارگردانی ---------------- */
function countView() {
  const list = sortBy(repo.all('counts'), (c) => `${c.date}`, -1);
  return `
  ${pageHead({ title: 'انبارگردانی و اصلاح موجودی', sub: 'مغایرت‌ها با سند تعدیل ثبت می‌شوند', back: '#/warehouse',
    actions: `<button class="btn btn-sm btn-primary" data-new-count>${icon('plus', 14)} انبارگردانی جدید</button>
      <button class="btn btn-sm btn-ghost" data-adjust>${icon('edit', 14)} اصلاح دستی</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'تعداد شمارش', value: toFa(list.length), icon: 'check' })}
    ${kpi({ label: 'کسری ثبت‌شده', value: money(list.reduce((s, c) => s + Math.abs(Math.min(0, num(c.diffValue))), 0)), unit: 'تومان', icon: 'alert', tone: 'danger' })}
    ${kpi({ label: 'اضافه ثبت‌شده', value: money(list.reduce((s, c) => s + Math.max(0, num(c.diffValue)), 0)), unit: 'تومان', icon: 'plus', tone: 'success' })}
  </div>
  ${table({
    columns: [
      { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'warehouseId', label: 'انبار', render: (r) => esc(warehouseName(r.warehouseId)) },
      { key: 'items', label: 'اقلام', render: (r) => toFa((r.lines || []).length) },
      { key: 'diffQty', label: 'اختلاف مقدار', type: 'num' },
      { key: 'diffValue', label: 'اختلاف ارزش', type: 'money' },
      { key: 'user', label: 'شمارشگر' },
    ],
    rows: list, empty: 'انبارگردانی ثبت نشده',
  })}`;
}

function countModal() {
  const whs = warehouses();
  openModal({
    title: 'انبارگردانی', sub: 'موجودی واقعی شمارش‌شده را وارد کنید؛ فقط ردیف‌های دارای اختلاف ثبت می‌شوند.', size: 'wide',
    body: `<div class="form-grid">
      <label class="fld"><span>انبار</span><select class="sel" id="ctWh">${whs.map((w) => `<option value="${w.id}" ${w.id === 'wh_roast' ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="ctDate" value="${jDate(todayISO(), false)}"></label>
    </div>
    <div id="ctLines" style="margin-top:10px;max-height:420px;overflow:auto"></div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="ctSave">ثبت شمارش</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const draw = () => {
    const whId = root.querySelector('#ctWh').value;
    const rows = products().filter((p) => stockIn(p.id, whId) !== 0 || p.kind === 'coffee').slice(0, 80);
    root.querySelector('#ctLines').innerHTML = `<table class="tbl dense"><thead><tr><th>کالا</th><th>موجودی سیستم</th><th>شمارش واقعی</th><th>اختلاف</th></tr></thead><tbody>
      ${rows.map((p) => `<tr><td data-label="کالا">${esc(p.name)}</td><td data-label="موجودی سیستم">${qty(stockIn(p.id, whId))}</td>
        <td data-label="شمارش واقعی"><input class="inp num" inputmode="decimal" aria-label="شمارش واقعی ${esc(p.name)}" data-ct="${p.id}" data-sys="${stockIn(p.id, whId)}" value="${toFa(qty(stockIn(p.id, whId)))}" style="width:92px;min-height:32px"></td>
        <td class="small" data-label="اختلاف" data-diff="${p.id}">—</td></tr>`).join('')}</tbody></table>`;
    initInputs(root);
    root.querySelectorAll('[data-ct]').forEach((inp) => inp.addEventListener('input', () => {
      const diff = num(inp.value) - num(inp.dataset.sys);
      const cell = root.querySelector(`[data-diff="${inp.dataset.ct}"]`);
      if (cell) { cell.textContent = diff === 0 ? '—' : `${diff > 0 ? '+' : ''}${toFa(fmt(diff))}`; cell.style.color = diff === 0 ? '' : diff > 0 ? 'var(--success)' : 'var(--danger)'; }
    }));
  };
  root.querySelector('#ctWh').addEventListener('change', draw);
  draw();
  root.querySelector('#ctSave').addEventListener('click', () => guard(async () => {
    const whId = root.querySelector('#ctWh').value;
    const date = dateValue(root, 'ctDate') || todayISO();
    const items = [...root.querySelectorAll('[data-ct]')]
      .map((inp) => ({ productId: inp.dataset.ct, sys: num(inp.dataset.sys), counted: num(inp.value) }))
      .filter((i) => Math.abs(i.counted - i.sys) > 1e-9);
    if (!items.length) throw new Error('هیچ اختلافی ثبت نشد؛ موجودی‌ها مطابق سیستم است');
    const id = uid('cnt');
    const no = `CNT-${toFa(repo.all('counts').length + 1)}`;
    let diffValue = 0, diffQty = 0;
    const lines = [];
    for (const it of items) {
      const p = repo.get('products', it.productId);
      const res = await adjustStock({ productId: it.productId, warehouseId: whId, targetQty: it.counted, date, refType: 'count', refId: id, reason: 'انبارگردانی' });
      const value = num(res.value);
      diffValue += value;
      diffQty += num(res.diff);
      lines.push({ productId: it.productId, name: p.name, system: it.sys, counted: it.counted, diff: num(res.diff), value });
      if (value !== 0) {
        await postJournal({
          date, desc: `انبارگردانی ${no} — ${p.name}`, refType: 'count', refId: id,
          lines: value < 0
            ? [{ accountCode: CODES.waste, debit: Math.abs(value), desc: `کسری انبار ${p.name}` }, { accountCode: CODES.inventory, credit: Math.abs(value), desc: `کاهش موجودی ${p.name}` }]
            : [{ accountCode: CODES.inventory, debit: value, desc: `اضافه انبار ${p.name}` }, { accountCode: CODES.waste, credit: value, desc: `تعدیل انبار ${p.name}` }],
        });
      }
    }
    await repo.put('counts', {
      id, no, date, warehouseId: whId, lines, diffQty, diffValue,
      user: currentUser()?.name || '', createdAt: nowStamp(),
    });
    await logAction('stock-count', 'count', id, `${no} — ${items.length} قلم`);
    closeModal(); toast(`شمارش ${no} ثبت شد`, 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}

function adjustModal() {
  openModal({
    title: 'اصلاح دستی موجودی', sub: 'برای ضایعات، کسری یا اضافه به‌صورت موردی', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <label class="fld"><span>کالا</span><select class="sel" id="adProduct">${activeProducts().map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
      <label class="fld"><span>انبار</span><select class="sel" id="adWh">${warehouses().map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select></label>
      <label class="fld"><span>مقدار جدید (واحد پایه)</span><input class="inp num" inputmode="decimal" id="adQty"></label>
      <label class="fld"><span>دلیل</span><select class="sel" id="adReason"><option value="ضایعات">ضایعات</option><option value="کسری انبار">کسری انبار</option><option value="اضافه انبار">اضافه انبار</option><option value="اصلاح اشتباه ثبت">اصلاح اشتباه ثبت</option></select></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="adDate" value="${jDate(todayISO(), false)}"></label>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="adSave">ثبت اصلاح</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#adSave').addEventListener('click', () => guard(async () => {
    const productId = root.querySelector('#adProduct').value;
    const whId = root.querySelector('#adWh').value;
    const reason = root.querySelector('#adReason').value;
    const p = repo.get('products', productId);
    const id = uid('adj');
    const res = await adjustStock({
      productId, warehouseId: whId, targetQty: fnum(root, 'adQty'), date: dateValue(root, 'adDate'),
      refType: 'adjust', refId: id, reason,
    });
    const value = num(res.value);
    if (value !== 0) {
      await postJournal({
        date: dateValue(root, 'adDate') || todayISO(), desc: `${reason} — ${p.name}`, refType: 'adjust', refId: id,
        lines: value < 0
          ? [{ accountCode: CODES.waste, debit: Math.abs(value), desc: reason }, { accountCode: CODES.inventory, credit: Math.abs(value), desc: reason }]
          : [{ accountCode: CODES.inventory, debit: value, desc: reason }, { accountCode: CODES.waste, credit: value, desc: reason }],
      });
    }
    await logAction('stock-adjust', 'product', productId, `${reason} — ${res.diff}`);
    closeModal(); toast(`اصلاح موجودی ثبت شد (${res.diff > 0 ? '+' : ''}${toFa(fmt(res.diff))})`, 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}

/* ---------------- بچ‌ها ---------------- */
function batchesView() {
  const list = sortBy(repo.all('batches'), (b) => b.expiryDate || '9999', 1);
  const expiring = expiringBatches(30);
  return `
  ${pageHead({ title: 'بچ‌های قهوه', sub: 'ردیابی رست، تولید و انقضا', back: '#/warehouse',
    actions: `<button class="btn btn-sm btn-ghost" data-export-batch>${icon('download', 14)} اکسل</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'تعداد بچ', value: toFa(list.length), icon: 'tag' })}
    ${kpi({ label: 'نزدیک انقضا (۳۰ روز)', value: toFa(expiring.length), unit: 'بچ', icon: 'alert', tone: 'danger' })}
    ${kpi({ label: 'موجودی بچ‌ها', value: money(list.reduce((s, b) => s + num(b.qtyBase) * num(b.unitCost), 0)), unit: 'تومان', icon: 'layers', tone: 'gold' })}
  </div>
  ${table({
    columns: [
      { key: 'batchNo', label: 'شماره بچ' },
      { key: 'productId', label: 'کالا', render: (r) => esc(repo.get('products', r.productId)?.name || '—') },
      { key: 'warehouseId', label: 'انبار', render: (r) => esc(warehouseName(r.warehouseId)) },
      { key: 'qtyBase', label: 'موجودی', type: 'num' },
      { key: 'unitCost', label: 'بهای واحد', type: 'money' },
      { key: 'roastDate', label: 'تاریخ رست', type: 'date' },
      { key: 'prodDate', label: 'تولید', type: 'date' },
      { key: 'expiryDate', label: 'انقضا', type: 'date' },
      { key: 'days', label: 'روز مانده', render: (r) => { if (!r.expiryDate) return '—'; const d = Math.round((new Date(r.expiryDate) - new Date(todayISO())) / 864e5); return `<span class="badge ${d < 0 ? 'danger' : d < 30 ? 'gold' : 'success'}">${toFa(d)}</span>`; } },
    ],
    rows: list, dense: true, empty: 'بچی ثبت نشده',
  })}`;
}

/* ---------------- هشدارها ---------------- */
function alertsView() {
  const low = lowStockProducts();
  const neg = negativeStockProducts();
  const exp = expiringBatches(45);
  return `
  ${pageHead({ title: 'هشدار موجودی', sub: 'کمبود، منفی و انقضا', back: '#/warehouse' })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'کالاهای کم‌موجود', value: toFa(low.length), unit: 'قلم', icon: 'bell', tone: 'gold' })}
    ${kpi({ label: 'موجودی منفی', value: toFa(neg.length), unit: 'قلم', icon: 'alert', tone: 'danger' })}
    ${kpi({ label: 'بچ نزدیک انقضا', value: toFa(exp.length), unit: 'بچ', icon: 'tag', tone: 'info' })}
  </div>
  ${card({
    title: 'کالاهای کم‌موجود / ناموجود',
    body: table({
      columns: [
        { key: 'name', label: 'کالا' },
        { key: 'stock', label: 'موجودی', render: (r) => `${qty(totalStock(r.id))} ${esc(r.baseUnit)}` },
        { key: 'minStock', label: 'حداقل', type: 'num' },
        { key: 'reorderPoint', label: 'نقطه سفارش', type: 'num' },
        { key: 'avgCost', label: 'بهای میانگین', type: 'money' },
        { key: 'act', label: '', render: (r) => `<a class="btn btn-sm btn-ghost" href="#/purchases/new">خرید</a>` },
      ], rows: low, dense: true, empty: 'همه کالاها بالای حداقل موجودی هستند',
    }),
  })}
  <div class="section">${card({
    title: 'بچ‌های نزدیک انقضا', body: table({
      columns: [
        { key: 'batchNo', label: 'بچ' },
        { key: 'productId', label: 'کالا', render: (r) => esc(repo.get('products', r.productId)?.name || '') },
        { key: 'qtyBase', label: 'موجودی', type: 'num' },
        { key: 'expiryDate', label: 'انقضا', type: 'date' },
        { key: 'roastDate', label: 'رست', type: 'date' },
      ], rows: exp, dense: true, empty: 'بچ نزدیک انقضا وجود ندارد',
    }),
  })}</div>
  ${neg.length ? `<div class="section card"><div class="card-head"><h3>موجودی منفی (نیازمند تأیید مدیر)</h3></div>
    ${table({ columns: [{ key: 'name', label: 'کالا' }, { key: 'stock', label: 'موجودی', render: (r) => qty(totalStock(r.id)) }], rows: neg, dense: true })}</div>` : ''}`;
}

/* ---------------- صفحه ---------------- */
export const page = {
  title: 'انبار',

  render(params) {
    const sub = params.segments[0] || '';
    if (sub === 'moves') return { title: 'گردش کالا', subtitle: 'همه ورود و خروج‌ها', html: movesView(params) };
    if (sub === 'cardex') return { title: 'کاردکس کالا', subtitle: 'ریز گردش موجودی', html: cardexView(params) };
    if (sub === 'transfer') return { title: 'انتقال انبار', subtitle: 'جابه‌جایی بین انبارها', html: transferView() };
    if (sub === 'count') return { title: 'انبارگردانی', subtitle: 'شمارش و تعدیل', html: countView() };
    if (sub === 'batches') return { title: 'بچ‌های قهوه', subtitle: 'رست و انقضا', html: batchesView() };
    if (sub === 'alerts') return { title: 'هشدار موجودی', subtitle: 'کمبود و انقضا', html: alertsView() };
    return { title: 'انبار', subtitle: 'موجودی و گردش', html: inventoryView() };
  },

  mount(root, params) {
    const sub = params.segments[0] || '';
    if (sub === 'moves') {
      const draw = () => {
        const q = (root.querySelector('#mvSearch')?.value || '').toLowerCase();
        const t = root.querySelector('#mvType')?.value || '';
        const w = root.querySelector('#mvWh')?.value || '';
        let rows = repo.all('stockMoves');
        if (t) rows = rows.filter((m) => m.type === t);
        if (w) rows = rows.filter((m) => m.warehouseId === w);
        if (q) rows = rows.filter((m) => `${m.productName} ${m.note} ${m.refType}`.toLowerCase().includes(q));
        rows = sortBy(rows, (m) => `${m.date}-${m.createdAt}`, -1);
        root.querySelector('#mvTable').innerHTML = movesTable(rows);
      };
      ['#mvSearch', '#mvType', '#mvWh'].forEach((s) => root.querySelector(s)?.addEventListener('input', draw));
      ['#mvType', '#mvWh'].forEach((s) => root.querySelector(s)?.addEventListener('change', draw));
      draw();
      root.querySelector('[data-export-moves]')?.addEventListener('click', () => guard(async () => {
        const rows = repo.all('stockMoves');
        await exportReportExcel({
          title: 'گردش کالا', subtitle: `${toFa(rows.length)} ردیف`,
          columns: [
            { key: 'date', label: 'تاریخ' }, { key: 'productName', label: 'کالا' },
            { key: 'warehouseId', label: 'انبار', render: null }, { key: 'type', label: 'نوع' },
            { key: 'qty', label: 'مقدار', type: 'num' }, { key: 'unitCost', label: 'بهای واحد', type: 'money' },
            { key: 'value', label: 'ارزش', type: 'money' }, { key: 'note', label: 'شرح' },
          ],
          rows: rows.map((m) => ({ ...m, warehouseId: warehouseName(m.warehouseId), type: moveLabel(m.type) })),
        });
        toast('فایل اکسل ساخته شد', 'success');
      }, null));
      return;
    }
    if (sub === 'cardex') {
      const go = () => {
        const pid = root.querySelector('#cdProduct').value;
        const wh = root.querySelector('#cdWh').value;
        location.hash = `#/warehouse/cardex?product=${pid}${wh ? `&wh=${wh}` : ''}`;
      };
      root.querySelector('#cdProduct')?.addEventListener('change', go);
      root.querySelector('#cdWh')?.addEventListener('change', go);
      root.querySelector('[data-print-cardex]')?.addEventListener('click', () => {
        const pid = params.query.get('product');
        const p = repo.get('products', pid);
        const moves = sortBy(repo.all('stockMoves').filter((m) => m.productId === pid), (m) => `${m.date}`, 1);
        let run = 0;
        const rows = moves.map((m) => { run += num(m.qty); return { date: m.date, type: moveLabel(m.type), qty: m.qty, balance: round2(run), note: m.note }; });
        const html = reportPrintHTML({
          title: `کاردکس ${p.name}`, subtitle: `موجودی فعلی ${qty(totalStock(pid))} ${p.baseUnit}`,
          columns: [{ key: 'date', label: 'تاریخ' }, { key: 'type', label: 'نوع' }, { key: 'qty', label: 'مقدار', type: 'num' }, { key: 'balance', label: 'مانده', type: 'num' }, { key: 'note', label: 'شرح' }],
          rows,
        }, { business: repo.get('meta', 'app')?.business });
        import('../ui/components.js').then((m) => m.printHTML(html));
      });
      return;
    }
    if (sub === 'transfer') {
      root.querySelector('[data-new-transfer]')?.addEventListener('click', transferModal);
      return;
    }
    if (sub === 'count') {
      root.querySelector('[data-new-count]')?.addEventListener('click', countModal);
      root.querySelector('[data-adjust]')?.addEventListener('click', adjustModal);
      return;
    }
    if (sub === 'batches') {
      root.querySelector('[data-export-batch]')?.addEventListener('click', () => guard(async () => {
        const rows = repo.all('batches').map((b) => ({ ...b, product: repo.get('products', b.productId)?.name || '', wh: warehouseName(b.warehouseId) }));
        await exportReportExcel({
          title: 'بچ‌های قهوه', subtitle: `${toFa(rows.length)} بچ`,
          columns: [
            { key: 'product', label: 'کالا' }, { key: 'wh', label: 'انبار' }, { key: 'batchNo', label: 'بچ' },
            { key: 'qtyBase', label: 'موجودی', type: 'num' }, { key: 'unitCost', label: 'بهای واحد', type: 'money' },
            { key: 'roastDate', label: 'رست' }, { key: 'expiryDate', label: 'انقضا' },
          ], rows,
        });
        toast('فایل اکسل ساخته شد', 'success');
      }, null));
      return;
    }
    if (sub === 'alerts') return;

    // موجودی
    const draw = () => {
      const q = (root.querySelector('#invSearch')?.value || '').toLowerCase();
      const wh = root.querySelector('#invWh')?.value || '';
      const st = root.querySelector('#invStatus')?.value || '';
      let rows = products();
      if (q) rows = rows.filter((p) => `${p.name} ${p.code} ${p.barcode}`.toLowerCase().includes(q));
      if (st === 'out') rows = rows.filter((p) => totalStock(p.id) <= 0);
      if (st === 'low') rows = rows.filter((p) => totalStock(p.id) <= num(p.minStock) && totalStock(p.id) > 0);
      rows = sortBy(rows, (p) => -productValue({ ...p, stock: totalStock(p.id) }));
      root.querySelector('#invTable').innerHTML = inventoryTable(rows, wh);
      root.querySelectorAll('[data-href]').forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.href; }));
    };
    root.querySelector('#invSearch')?.addEventListener('input', draw);
    root.querySelector('#invStatus')?.addEventListener('change', draw);
    root.querySelector('#invWh')?.addEventListener('change', draw);
    draw();
    root.querySelector('[data-health]')?.addEventListener('click', () => guard(async () => {
      const problems = await rebuildStock({ commit: false });
      openModal({
        title: 'سلامت داده انبار', size: 'slim',
        body: `<div class="stack small">
          <p>مقایسه موجودی ثبت‌شده کالاها با مجموع گردش انبار:</p>
          ${problems.length ? table({
          columns: [{ key: 'name', label: 'کالا' }, { key: 'cached', label: 'ثبت‌شده', type: 'num' }, { key: 'actual', label: 'محاسبه‌شده', type: 'num' }],
          rows: problems.map((x) => ({ name: x.name, cached: x.cached ?? '-', actual: x.actual ?? x.layers ?? '-' })).slice(0, 20), dense: true,
        }) : '<div class="badge success">همه موجودی‌ها با گردش انبار مطابقت دارد</div>'}
        </div>`,
        footer: problems.length ? `<button class="btn btn-ghost" data-close>بستن</button><div class="spacer"></div><button class="btn btn-primary" id="fixStock">بازسازی</button>` : `<button class="btn btn-primary" data-close>باشه</button>`,
      });
      document.getElementById('modalRoot').querySelector('#fixStock')?.addEventListener('click', async () => {
        await rebuildStock({ commit: true });
        closeModal(); toast('موجودی‌ها بازسازی شد', 'success');
        const { renderRoute } = await import('../app.js'); renderRoute();
      });
    }, null));
    root.querySelector('[data-export-inv]')?.addEventListener('click', () => guard(async () => {
      const rows = products().map((p) => ({ ...p, stock: totalStock(p.id), value: productValue({ ...p, stock: totalStock(p.id) }) }));
      await exportReportExcel({
        title: 'موجودی انبار', subtitle: `تاریخ ${jDate(todayISO())}`,
        columns: [
          { key: 'name', label: 'کالا' }, { key: 'code', label: 'کد' }, { key: 'stock', label: 'موجودی', type: 'num' },
          { key: 'baseUnit', label: 'واحد' }, { key: 'avgCost', label: 'بهای میانگین', type: 'money' },
          { key: 'value', label: 'ارزش', type: 'money' },
        ], rows,
      });
      toast('فایل اکسل ساخته شد', 'success');
    }, null));
  },
};
