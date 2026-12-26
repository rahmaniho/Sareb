/* ============================================================
   CHAW COFFEE — خرید و تأمین‌کنندگان
   هزینه حمل/بسته‌بندی/تخفیف خرید در بهای تمام‌شده لحاظ می‌شود،
   مالیات خرید به اعتبار مالیاتی می‌رود و بدهی تأمین‌کننده واقعی است.
   ============================================================ */

import { repo, stagePut, withTx } from '../core/db.js';
import { uid, num, toman, assert, BizError, todayISO, nowStamp, round2 } from '../core/utils.js';
import { CODES } from '../core/accounts.js';
import { docNo, getSettings, currentUser, logAction } from './settings.js';
import { product, unitFactor, receiveStock, issueStock, stockIn, packageByUnit } from './inventory.js';
import { supplier, partyBalance } from './parties.js';
import { postJournal, recordPayment } from './accounting.js';

export function purchases() { return repo.all('purchases'); }
export function purchaseReturns() { return repo.all('purchaseReturns'); }

export function planPurchase(payload) {
  const { lines = [], freight = 0, packaging = 0, discount = 0, taxRate, taxEnabled, supplierId, warehouseId } = payload;
  const settings = repo.get('meta', 'app') || {};
  const sup = supplierId ? supplier(supplierId) : null;
  const computed = lines.filter((l) => l.productId && num(l.qty) > 0).map((l) => {
    const p = product(l.productId);
    assert(p, 'کالای خرید یافت نشد');
    const unit = l.unit || p.baseUnit;
    const factor = unitFactor(p, unit);
    const qty = round2(num(l.qty));
    const baseQty = round2(qty * factor);
    const unitPrice = toman(l.unitPrice);
    const gross = Math.round(unitPrice * qty);
    const lineDiscount = toman(l.discount);
    assert(lineDiscount <= gross, `تخفیف «${p.name}» از مبلغ ردیف بیشتر است`);
    const net = gross - lineDiscount;
    const pkg = packageByUnit(p, unit);
    return {
      productId: p.id, name: p.name, code: p.code || '', kind: p.kind, qty, unit, factor, baseQty,
      unitPrice, gross, discount: lineDiscount, net,
      batch: l.batch || { batchNo: '', roastDate: '', expiryDate: '', prodDate: '' },
      packagingCost: pkg && num(pkg.cost) ? Math.round(num(pkg.cost) * qty) : 0,
      serials: l.serials || [],
      warehouseId: l.warehouseId || warehouseId,
      note: l.note || '',
    };
  });
  const subtotal = computed.reduce((s, l) => s + l.net, 0);
  const invoiceDiscount = toman(discount);
  assert(invoiceDiscount <= subtotal, 'تخفیف خرید از جمع اقلام بیشتر است');
  const freightCost = toman(freight);
  const packagingCost = toman(packaging);
  const extras = freightCost + packagingCost;
  let allocated = 0;
  computed.forEach((l, i) => {
    const share = i === computed.length - 1 ? extras - allocated : subtotal > 0 ? Math.round((l.net / subtotal) * extras) : 0;
    allocated += share;
    l.allocatedExtra = share;
    l.landCost = l.net + share;
    l.unitCost = l.baseQty > 0 ? l.landCost / l.baseQty : 0;
  });
  const useTax = taxEnabled != null ? !!taxEnabled : !!settings.taxEnabled;
  const rate = taxRate != null ? num(taxRate, 0) : num(settings.taxRate, 0);
  const taxable = subtotal - invoiceDiscount + extras;
  const taxAmount = useTax ? Math.round((taxable * rate) / 100) : 0;
  const total = taxable + taxAmount;
  return {
    supplierId, supplierName: sup?.name || 'تأمین‌کننده', warehouseId,
    lines: computed, subtotal, discount: invoiceDiscount, freight: freightCost, packagingCost,
    extras, taxRate: rate, taxAmount, total,
    landCost: computed.reduce((s, l) => s + l.landCost, 0),
  };
}

export async function postPurchase(payload) {
  const plan = planPurchase(payload);
  assert(plan.lines.length > 0, 'فاکتور خرید باید حداقل یک قلم داشته باشد');
  assert(plan.supplierId, 'تأمین‌کننده را انتخاب کنید');
  const payments = (payload.payments || []).map((p) => ({ ...p, amount: toman(p.amount) })).filter((p) => p.amount > 0);
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  assert(paid <= plan.total, 'جمع پرداخت‌ها از مبلغ فاکتور خرید بیشتر است');
  const date = payload.date || todayISO();
  return withTx(['purchases', 'products', 'costLayers', 'stockMoves', 'batches', 'journal', 'payments', 'cheques', 'equipmentUnits'], async () => {
    const id = uid('pur');
    const no = await docNo('purchase', date);
    const rec = {
      id, no, date, supplierId: plan.supplierId, supplierName: plan.supplierName,
      warehouseId: payload.warehouseId || plan.lines[0]?.warehouseId, lines: plan.lines,
      subtotal: plan.subtotal, discount: plan.discount, freight: plan.freight,
      packagingCost: plan.packagingCost, taxRate: plan.taxRate, taxAmount: plan.taxAmount,
      total: plan.total, paid, due: plan.total - paid,
      dueDate: payload.dueDate || '', status: 'posted', note: payload.note || '',
      createdAt: nowStamp(), user: safeUserName(), isDemo: !!payload.isDemo,
    };
    for (const l of plan.lines) {
      const wh = l.warehouseId || payload.warehouseId;
      assert(wh, `انبار دریافت «${l.name}» انتخاب نشده است`);
      await receiveStock({
        productId: l.productId, warehouseId: wh, qtyBase: l.baseQty, unitCost: l.unitCost,
        date, refType: 'purchase', refId: id, note: `خرید ${no}`,
        batch: l.batch,
      });
      // دستگاه‌های سریال‌دار
      for (const s of l.serials || []) {
        if (!s.serial) continue;
        stagePut('equipmentUnits', {
          id: uid('eq'), productId: l.productId, name: l.name, serial: String(s.serial).trim(),
          brand: s.brand || '', model: s.model || '', country: s.country || '', year: s.year || '',
          costPrice: Math.round(l.unitCost * num(l.factor, 1)), status: 'in_stock',
          purchaseId: id, purchaseNo: no, supplierId: plan.supplierId,
          warrantyMonths: num(s.warrantyMonths, 12), note: s.note || '',
          createdAt: nowStamp(), isDemo: !!payload.isDemo,
        });
      }
    }
    stagePut('purchases', rec);
    const lines = [
      { accountCode: CODES.inventory, debit: plan.landCost - plan.discount, desc: `خرید ${no}` },
      { accountCode: CODES.ap, credit: plan.total, desc: `بدهی ${plan.supplierName}`, partyType: 'supplier', partyId: plan.supplierId },
    ];
    if (plan.taxAmount > 0) lines.push({ accountCode: CODES.vatIn, debit: plan.taxAmount, desc: `مالیات خرید ${no}` });
    const entry = await postJournal({ date, desc: `فاکتور خرید ${no} — ${plan.supplierName}`, refType: 'purchase', refId: id, lines });
    rec.journalId = entry.id;
    for (const p of payments) {
      await recordPayment({
        direction: 'out', partyType: 'supplier', partyId: plan.supplierId, amount: p.amount, method: p.method,
        fundId: p.fundId, date, refType: 'purchase', refId: id, note: `پرداخت بابت خرید ${no}`, cheque: p.cheque || null,
      });
    }
    stagePut('purchases', rec);
    await logAction('purchase-post', 'purchase', id, `${no} — ${plan.total}`);
    return rec;
  });
}

function safeUserName() {
  try { return currentUser()?.name || 'سیستم'; } catch { return 'سیستم'; }
}

/* ---------------- برگشت از خرید ---------------- */

export function planPurchaseReturn(purchaseId, items) {
  const pur = repo.get('purchases', purchaseId);
  assert(pur, 'فاکتور خرید یافت نشد');
  const already = {};
  for (const r of repo.all('purchaseReturns')) {
    if (r.purchaseId !== purchaseId) continue;
    for (const l of r.lines) already[l.lineId] = round2(num(already[l.lineId]) + num(l.qty));
  }
  const lines = [];
  for (const it of items) {
    const line = pur.lines.find((l) => l.id === it.lineId || l.productId === it.productId && String(l.id) === String(it.lineId));
    if (!line) continue;
    const qty = round2(num(it.qty));
    if (qty <= 0) continue;
    const remain = round2(num(line.qty) - num(already[line.id]));
    assert(qty <= remain, `مقدار برگشتی «${line.name}» بیشتر از باقی‌مانده خرید است (حداکثر ${remain})`);
    const ratio = qty / num(line.qty);
    const net = Math.round(num(line.net) * ratio);
    const tax = Math.round(num(pur.taxAmount) * (num(line.net) / (num(pur.subtotal) || 1)) * ratio);
    const baseQty = round2(qty * num(line.factor, 1));
    lines.push({
      lineId: line.id, productId: line.productId, name: line.name, qty, unit: line.unit,
      factor: num(line.factor, 1), baseQty, unitPrice: num(line.unitPrice),
      net, tax, costPerBase: num(line.unitCost, 0), cost: Math.round(baseQty * num(line.unitCost, 0)),
      warehouseId: line.warehouseId || pur.warehouseId,
    });
  }
  assert(lines.length > 0, 'حداقل یک قلم برای برگشت انتخاب کنید');
  return {
    purchase: pur, lines,
    net: lines.reduce((s, l) => s + l.net, 0),
    tax: lines.reduce((s, l) => s + l.tax, 0),
    cost: lines.reduce((s, l) => s + l.cost, 0),
  };
}

export async function returnPurchase(payload) {
  const plan = planPurchaseReturn(payload.purchaseId, payload.items || []);
  const date = payload.date || todayISO();
  return withTx(['purchases', 'purchaseReturns', 'products', 'costLayers', 'stockMoves', 'batches', 'journal', 'payments', 'cheques'], async () => {
    const id = uid('pret');
    const no = await docNo('purchaseReturn', date);
    for (const l of plan.lines) {
      await issueStock({
        productId: l.productId, warehouseId: l.warehouseId, qtyBase: l.baseQty, date,
        refType: 'purchaseReturn', refId: id, type: 'out', note: `برگشت از خرید ${no}`, allowNegative: true,
      });
    }
    const total = plan.net + plan.tax;
    const variance = plan.cost - plan.net;
    const lines = [
      { accountCode: CODES.ap, debit: total, desc: `برگشت از خرید ${no}`, partyType: 'supplier', partyId: plan.purchase.supplierId },
      { accountCode: CODES.inventory, credit: plan.cost, desc: `خروج انبار ${no}` },
    ];
    if (plan.tax > 0) lines.push({ accountCode: CODES.vatIn, credit: plan.tax, desc: `اصلاح مالیات ${no}` });
    if (variance > 0) lines.push({ accountCode: CODES.waste, debit: variance, desc: `تعدیل بهای برگشت ${no}` });
    if (variance < 0) lines.push({ accountCode: CODES.waste, credit: -variance, desc: `تعدیل بهای برگشت ${no}` });
    const entry = await postJournal({ date, desc: `برگشت از خرید ${no} — ${plan.purchase.supplierName}`, refType: 'purchaseReturn', refId: id, lines });
    const rec = {
      id, no, date, purchaseId: plan.purchase.id, purchaseNo: plan.purchase.no,
      supplierId: plan.purchase.supplierId, supplierName: plan.purchase.supplierName,
      lines: plan.lines, net: plan.net, tax: plan.tax, total, cost: plan.cost,
      reason: payload.reason || '', journalId: entry.id, createdAt: nowStamp(),
      user: safeUserName(), isDemo: !!payload.isDemo,
    };
    stagePut('purchaseReturns', rec);
    await logAction('purchase-return', 'purchaseReturn', id, `${no} — ${total}`);
    return rec;
  });
}

/** خرید ملزومات بسته‌بندی (بدون ورود به انبار کالا) */
export async function recordPackagingPurchase({ date = todayISO(), title = 'خرید ملزومات بسته‌بندی', amount, method = 'cash', fundId }) {
  const amt = toman(amount);
  assert(amt > 0, 'مبلغ خرید ملزومات باید بیشتر از صفر باشد');
  return withTx(['journal'], async () => postJournal({
    date, desc: title, refType: 'packaging', refId: uid('pkg'),
    lines: [
      { accountCode: CODES.packagingStock, debit: amt, desc: title },
      { accountCode: CODES.cash, credit: amt, desc: 'پرداخت ملزومات' },
    ],
  }));
}
