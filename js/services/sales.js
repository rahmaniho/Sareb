/* ============================================================
   CHAW COFFEE — موتور فروش (عمده و خرده)
   هر فاکتور: قیمت‌گذاری چندسطحی، تبدیل واحد، کسر موجودی، بهای تمام‌شده واقعی،
   سند حسابداری، دریافت‌ها، وفاداری و اتصال تجهیزات سریال‌دار
   ============================================================ */

import { repo, stagePut, withTx } from '../core/db.js';
import { uid, num, toman, assert, BizError, todayISO, nowStamp, round2 } from '../core/utils.js';
import { CODES } from '../core/accounts.js';
import { docNo, getSettings, currentUser, logAction } from './settings.js';
import { planIssue, issueStock, receiveStock, product, unitFactor, packageByUnit, resolvePrice, levelPriceOf, stockIn } from './inventory.js';
import { customer, saveCustomer, partyBalance, customerCredit, pointsForAmount, loyaltySettings, priceLevelLabel } from './parties.js';
import { recordPayment, postJournal, reverseJournalByRef, cancelCheque } from './accounting.js';

export const SALES_TYPES = [
  { key: 'wholesale', label: 'فروش عمده' },
  { key: 'retail', label: 'فروش خرده' },
];

export function defaultWarehouseId() {
  const s = repo.get('meta', 'app') || {};
  return s.stock?.defaultWarehouseId || repo.all('warehouses')[0]?.id || '';
}

export function saleTypeLabel(t) {
  return t === 'wholesale' ? 'عمده' : 'خرده';
}

/** سطح قیمت پیش‌فرض برای مشتری و نوع فروش */
export function priceLevelFor(cust, type) {
  if (cust?.priceLevel) return cust.priceLevel;
  return type === 'wholesale' ? 'wholesale' : 'retail';
}

/**
 * محاسبه یک ردیف فروش (بدون نوشتن داده)
 */
export function planLine(line, ctx = {}) {
  const p = product(line.productId);
  assert(p, 'کالای انتخاب‌شده یافت نشد');
  const unit = line.unit || p.baseUnit;
  const factor = unitFactor(p, unit);
  const qty = round2(num(line.qty));
  assert(qty > 0, `تعداد «${p.name}» باید بیشتر از صفر باشد`);
  const pkg = packageByUnit(p, unit);
  const baseQty = round2(qty * factor);
  const priceInfo = line.unitPrice != null && num(line.unitPrice) >= 0
    ? { price: num(line.unitPrice), source: 'دستی', factor, baseQty }
    : resolvePrice(p, { priceLevel: ctx.priceLevel || 'retail', qty, unit });
  const unitPrice = toman(priceInfo.price);
  const gross = Math.round(unitPrice * qty);
  const discountPct = num(line.discountPct, 0);
  const discount = toman(line.discount != null && line.discount !== '' ? line.discount : (gross * discountPct) / 100);
  assert(discount <= gross, `تخفیف «${p.name}» از مبلغ ردیف بیشتر است`);
  const net = gross - discount;
  const issue = planIssue(p.id, line.warehouseId || ctx.warehouseId || defaultWarehouseId(), baseQty);
  const cost = issue.cost;
  const packagingCost = pkg && num(pkg.cost) > 0 ? Math.round(num(pkg.cost) * qty) : 0;
  const costTotal = cost + packagingCost;
  return {
    productId: p.id, name: p.name, code: p.code || '', kind: p.kind, categoryId: p.categoryId,
    qty, unit, factor, baseQty, unitPrice, priceSource: priceInfo.source,
    gross, discount, discountPct, net, netFinal: net,
    costPerBase: baseQty > 0 ? cost / baseQty : 0,
    cost, packagingCost, costTotal,
    profit: net - costTotal,
    shortage: issue.shortage, available: issue.available,
    warehouseId: line.warehouseId || ctx.warehouseId || defaultWarehouseId(),
    batchNo: line.batchNo || '', note: line.note || '',
    equipmentUnitId: line.equipmentUnitId || '', warrantyMonths: num(line.warrantyMonths, 12),
  };
}

/** پیش‌نمایش کامل فاکتور با سود و حاشیه */
export function planSale(payload) {
  const { type = 'retail', customerId = '', lines = [], discount = 0, shipping = 0, taxRate, taxEnabled } = payload;
  const cust = customerId ? customer(customerId) : null;
  const priceLevel = payload.priceLevel || priceLevelFor(cust, type);
  const warehouseId = payload.warehouseId || defaultWarehouseId();
  const computed = lines
    .filter((l) => l.productId && num(l.qty) > 0)
    .map((l) => planLine(l, { priceLevel, warehouseId }));
  const subtotal = computed.reduce((s, l) => s + l.net, 0);
  const invoiceDiscount = toman(discount);
  assert(invoiceDiscount <= subtotal, 'تخفیف فاکتور از جمع اقلام بیشتر است');
  let allocated = 0;
  computed.forEach((l, i) => {
    const share = i === computed.length - 1
      ? invoiceDiscount - allocated
      : subtotal > 0 ? Math.round((l.net / subtotal) * invoiceDiscount) : 0;
    allocated += share;
    l.netFinal = l.net - share;
    l.invoiceDiscountShare = share;
    l.profit = l.netFinal - l.costTotal;
  });
  const netAfterDiscount = subtotal - invoiceDiscount;
  const settings = repo.get('meta', 'app') || {};
  const useTax = taxEnabled != null ? !!taxEnabled : !!settings.taxEnabled;
  const rate = taxRate != null ? num(taxRate, 0) : num(settings.taxRate, 0);
  const taxAmount = useTax ? Math.round((netAfterDiscount * rate) / 100) : 0;
  const shippingCost = toman(shipping);
  const total = netAfterDiscount + shippingCost + taxAmount;
  const costTotal = computed.reduce((s, l) => s + l.costTotal, 0);
  const profit = netAfterDiscount - costTotal;
  return {
    type, customerId, customerName: cust?.name || 'مشتری متفرقه', priceLevel, warehouseId,
    lines: computed, subtotal, discount: invoiceDiscount, netAfterDiscount, shipping: shippingCost,
    taxRate: rate, taxAmount, total, costTotal, profit,
    margin: netAfterDiscount > 0 ? (profit / netAfterDiscount) * 100 : 0,
    totalBaseUnits: computed.reduce((s, l) => s + l.baseQty, 0),
    bounded: computed.some((l) => l.shortage > 0),
  };
}

/** پرداخت‌های معتبر یک فاکتور */
function normalizePayments(payments = [], total) {
  const list = payments
    .map((p) => ({ ...p, amount: toman(p.amount) }))
    .filter((p) => p.amount > 0 && (p.method || 'cash'));
  const sum = list.reduce((s, p) => s + p.amount, 0);
  assert(sum <= total, 'جمع پرداخت‌ها از مبلغ فاکتور بیشتر است');
  return list;
}

/**
 * ثبت نهایی فاکتور فروش
 */
export async function postSale(payload) {
  const plan = planSale(payload);
  assert(plan.lines.length > 0, 'فاکتور باید حداقل یک قلم داشته باشد');
  const settings = await getSettings();
  if (!settings.allowNegativeStock) {
    const bad = plan.lines.find((l) => l.shortage > 0);
    if (bad) throw new BizError(`موجودی «${bad.name}» کافی نیست — موجودی: ${bad.available} واحد پایه، درخواست: ${bad.baseQty}`);
  }
  const cust = plan.customerId ? customer(plan.customerId) : null;
  if (cust && num(cust.creditLimit) > 0) {
    const paid = normalizePayments(payload.payments, plan.total).reduce((s, p) => s + p.amount, 0);
    const newDebt = plan.total - paid;
    const bal = partyBalance('customer', cust.id);
    if (bal + newDebt > num(cust.creditLimit) && !payload.overrideCredit) {
      throw new BizError(`سقف اعتبار «${cust.name}» رعایت نمی‌شود (سقف: ${num(cust.creditLimit).toLocaleString('fa-IR')} — مانده: ${bal.toLocaleString('fa-IR')} — فاکتور: ${newDebt.toLocaleString('fa-IR')})`);
    }
  }
  const payments = normalizePayments(payload.payments, plan.total);

  return withTx(['sales', 'products', 'costLayers', 'stockMoves', 'batches', 'journal', 'payments', 'cheques', 'customers', 'equipmentUnits', 'proformas', 'audit'], async () => {
    const id = uid('sale');
    const no = await docNo('sales', payload.date || todayISO());
    const sale = {
      id, no, type: plan.type, date: payload.date || todayISO(),
      customerId: plan.customerId, customerName: plan.customerName,
      warehouseId: plan.warehouseId, priceLevel: plan.priceLevel, lines: plan.lines,
      subtotal: plan.subtotal, discount: plan.discount, netAfterDiscount: plan.netAfterDiscount,
      shipping: plan.shipping, taxRate: plan.taxRate, taxAmount: plan.taxAmount, total: plan.total,
      costTotal: plan.costTotal, profit: plan.profit, margin: plan.margin,
      paid: payments.reduce((s, p) => s + p.amount, 0),
      due: plan.total - payments.reduce((s, p) => s + p.amount, 0),
      dueDate: payload.dueDate || (cust && num(cust.settlementDays) > 0 ? addDaysISO(payload.date || todayISO(), num(cust.settlementDays)) : ''),
      status: 'posted', note: payload.note || '',
      delivery: payload.delivery || 'delivered', deliveryAddress: payload.deliveryAddress || '',
      createdAt: nowStamp(), user: safeUserName(), isDemo: !!payload.isDemo,
      proformaId: payload.proformaId || '',
    };

    sale.equipmentSerials = [];
    for (const line of plan.lines) {
      const res = await issueStock({
        productId: line.productId, warehouseId: line.warehouseId, qtyBase: line.baseQty,
        date: sale.date, refType: 'sale', refId: id, type: 'out',
        note: `فروش ${sale.no}`, allowNegative: settings.allowNegativeStock,
      });
      line.cost = res.cost;
      line.costTotal = res.cost + line.packagingCost;
      line.costPerBase = line.baseQty > 0 ? res.cost / line.baseQty : 0;
      line.profit = line.netFinal - line.costTotal;
    }
    const goodsCost = plan.lines.reduce((s, l) => s + l.cost, 0);
    const packagingCost = plan.lines.reduce((s, l) => s + l.packagingCost, 0);
    sale.costTotal = goodsCost + packagingCost;
    sale.profit = sale.netAfterDiscount - sale.costTotal;
    sale.margin = sale.netAfterDiscount > 0 ? (sale.profit / sale.netAfterDiscount) * 100 : 0;

    stagePut('sales', sale);

    // اسناد حسابداری فاکتور
    const lines = [
      { accountCode: CODES.ar, debit: sale.total, desc: `فاکتور ${no}`, partyType: 'customer', partyId: sale.customerId },
      { accountCode: CODES.sales, credit: sale.netAfterDiscount + sale.shipping, desc: `فروش ${saleTypeLabel(sale.type)} ${no}` },
    ];
    if (sale.taxAmount > 0) lines.push({ accountCode: CODES.vatOut, credit: sale.taxAmount, desc: `مالیات فروش ${no}` });
    if (goodsCost > 0) {
      lines.push({ accountCode: CODES.cogs, debit: goodsCost, desc: `بهای تمام‌شده ${no}` });
      lines.push({ accountCode: CODES.inventory, credit: goodsCost, desc: `خروج انبار ${no}` });
    }
    if (packagingCost > 0) {
      lines.push({ accountCode: CODES.cogs, debit: packagingCost, desc: `بسته‌بندی ${no}` });
      lines.push({ accountCode: CODES.others, credit: packagingCost, desc: `هزینه بسته‌بندی ${no}` });
    }
    const entry = await postJournal({
      date: sale.date, desc: `فاکتور فروش ${no} — ${sale.customerName}`, refType: 'sale', refId: id, lines,
      meta: { type: sale.type, customerId: sale.customerId },
    });
    sale.journalId = entry.id;

    // پرداخت‌ها
    for (const p of payments) {
      const res = await recordPayment({
        direction: 'in', partyType: 'customer', partyId: sale.customerId, amount: p.amount,
        method: p.method, fundId: p.fundId, date: sale.date, refType: 'sale', refId: id,
        note: `دریافت بابت فاکتور ${no}`, cheque: p.cheque || null,
      });
      sale.paid = num(sale.paid);
    }
    stagePut('sales', sale);

    // تجهیزات سریال‌دار
    for (const [i, line] of plan.lines.entries()) {
      const serialPayload = (payload.equipmentSerials || []).find((s) => s.productId === line.productId && num(s.qty) === num(line.qty)) || (payload.equipmentSerials || [])[i];
      if (line.equipmentUnitId) {
        const unit = repo.get('equipmentUnits', line.equipmentUnitId);
        if (unit) {
          assert(['in_stock', 'returned'].includes(unit.status), `دستگاه ${unit.serial} در وضعیت قابل فروش نیست`);
          stagePut('equipmentUnits', {
            ...unit, status: 'sold', saleId: id, saleNo: no, customerId: sale.customerId,
            customerName: sale.customerName, saleDate: sale.date, salePrice: line.netFinal,
            warrantyMonths: line.warrantyMonths || unit.warrantyMonths || 12,
            warrantyStart: sale.date,
            warrantyEnd: addDaysISO(sale.date, Math.round(30.44 * (line.warrantyMonths || unit.warrantyMonths || 12))),
          });
        }
      } else if (serialPayload && serialPayload.serial) {
        const unitId = uid('eq');
        stagePut('equipmentUnits', {
          id: unitId, productId: line.productId, name: line.name, serial: serialPayload.serial,
          brand: serialPayload.brand || '', model: serialPayload.model || '',
          country: serialPayload.country || '', year: serialPayload.year || '',
          costPrice: line.cost, status: 'sold', saleId: id, saleNo: no,
          customerId: sale.customerId, customerName: sale.customerName, saleDate: sale.date,
          salePrice: line.netFinal, warrantyMonths: num(line.warrantyMonths, 12),
          warrantyStart: sale.date,
          warrantyEnd: addDaysISO(sale.date, Math.round(30.44 * num(line.warrantyMonths, 12))),
          createdAt: nowStamp(), isDemo: !!payload.isDemo,
        });
        sale.equipmentSerials.push({ productId: line.productId, serial: serialPayload.serial, equipmentUnitId: unitId });
      }
    }

    // امتیاز وفاداری
    const loyalty = loyaltySettings();
    if (loyalty.enabled && cust) {
      const pts = pointsForAmount(sale.netAfterDiscount);
      if (pts > 0) stagePut('customers', { ...cust, points: num(cust.points) + pts });
    }

    // تبدیل پیش‌فاکتور
    if (payload.proformaId) {
      const pf = repo.get('proformas', payload.proformaId);
      if (pf) stagePut('proformas', { ...pf, status: 'converted', convertedSaleId: id, convertedAt: todayISO() });
    }

    await logAction('sale-post', 'sale', id, `${no} — ${sale.total}`);
    return sale;
  });
}

function addDaysISO(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const p = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
}

function safeUserName() {
  try { return currentUser()?.name || 'سیستم'; } catch { return 'سیستم'; }
}

/* ---------------- برگشت از فروش ---------------- */

export function returnedQtyByLine(saleId) {
  const map = {};
  for (const r of repo.all('salesReturns')) {
    if (r.saleId !== saleId) continue;
    for (const l of r.lines) map[l.lineId] = round2(num(map[l.lineId]) + num(l.qty));
  }
  return map;
}

export function planReturn(saleId, items) {
  const sale = repo.get('sales', saleId);
  assert(sale, 'فاکتور فروش یافت نشد');
  const already = returnedQtyByLine(saleId);
  const lines = [];
  for (const it of items) {
    const line = sale.lines.find((l) => l.id === it.lineId);
    if (!line) continue;
    const qty = round2(num(it.qty));
    if (qty <= 0) continue;
    const remain = round2(num(line.qty) - num(already[line.id]));
    assert(qty <= remain, `مقدار برگشتی «${line.name}» از باقی‌مانده فاکتور بیشتر است (حداکثر ${remain})`);
    const ratio = qty / num(line.qty);
    const net = Math.round(num(line.netFinal) * ratio);
    const tax = Math.round(num(sale.taxAmount) * (num(line.netFinal) / (num(sale.netAfterDiscount) || 1)) * ratio);
    const costPerBase = num(line.costPerBase);
    const baseQty = round2(qty * num(line.factor, 1));
    lines.push({
      lineId: line.id, productId: line.productId, name: line.name, qty, unit: line.unit,
      factor: num(line.factor, 1), baseQty, unitPrice: num(line.unitPrice),
      net, tax, costPerBase, cost: Math.round(baseQty * costPerBase), warehouseId: line.warehouseId || sale.warehouseId,
    });
  }
  assert(lines.length > 0, 'حداقل یک قلم برای برگشت انتخاب کنید');
  const net = lines.reduce((s, l) => s + l.net, 0);
  const tax = lines.reduce((s, l) => s + l.tax, 0);
  const cost = lines.reduce((s, l) => s + l.cost, 0);
  return { sale, lines, net, tax, total: net + tax, cost, profit: -(net - cost) };
}

/**
 * ابطال فاکتور ثبت‌شده (بدون حذف سند): بازگشت موجودی، سند معکوس، بازگشت وجه و علامت ابطال
 * هیچ سندی حذف نمی‌شود؛ همه‌چیز با ردپای کامل و قابل حسابرسی اصلاح می‌گردد.
 */
export async function voidSale(saleId, { reason = '', date = todayISO() } = {}) {
  const sale = repo.get('sales', saleId);
  assert(sale, 'فاکتور فروش یافت نشد');
  assert(sale.status === 'posted', 'فقط فاکتور ثبت‌شده قابل ابطال است');
  return withTx(['sales', 'payments', 'cheques', 'journal', 'products', 'costLayers', 'stockMoves', 'batches'], async () => {
    // ۱) بازگشت اقلام به انبار با همان بهای تمام‌شده فروش
    for (const l of sale.lines) {
      await receiveStock({
        productId: l.productId, warehouseId: l.warehouseId || sale.warehouseId, qtyBase: l.baseQty,
        unitCost: num(l.costPerBase, num(l.cost) / Math.max(1, num(l.baseQty))), date,
        refType: 'voidSale', refId: sale.id, note: `ابطال فاکتور ${sale.no}`,
        batch: l.batchNo ? { batchNo: l.batchNo } : null,
      });
    }
    // ۲) سند معکوس حسابداری (سند اصلی حفظ و علامت‌گذاری می‌شود)
    await reverseJournalByRef('sale', sale.id, `ابطال فاکتور ${sale.no}`);

    // ۳) بازگرداندن وجه دریافت‌شده (چک‌های در جریان ابطال می‌شوند)
    const pays = repo.all('payments').filter((p) => p.refType === 'sale' && p.refId === sale.id && p.direction === 'in');
    for (const p of pays) {
      if (p.method === 'cheque') {
        const ch = p.chequeId ? repo.get('cheques', p.chequeId) : null;
        if (ch && ['held', 'deposited'].includes(ch.status)) {
          await cancelCheque(ch.id, { date, reason: `ابطال فاکتور ${sale.no}` });
        }
        continue;
      }
      await recordPayment({
        direction: 'out', partyType: 'customer', partyId: sale.customerId, amount: p.amount,
        method: p.method, fundId: p.fundId, date, refType: 'voidSale', refId: sale.id,
        note: `بازگشت وجه — ابطال فاکتور ${sale.no}`,
      });
    }

    // ۴) علامت ابطال روی سند (بدون حذف)
    const voided = {
      ...sale, status: 'voided', voidReason: reason || 'ابطال توسط کاربر',
      voidedAt: nowStamp(), voidedBy: currentUser()?.name || 'سیستم',
      paid: 0, due: 0, profit: 0,
    };
    stagePut('sales', voided);
    await logAction('sale-void', 'sale', sale.id, `${sale.no} — ${reason}`);
    return repo.get('sales', saleId);
  });
}

/** ثبت برگشت از فروش (اصلاح موجودی و حساب‌ها) */
export async function returnSale(payload) {
  const plan = planReturn(payload.saleId, payload.items || []);
  const date = payload.date || todayISO();
  return withTx(['sales', 'salesReturns', 'products', 'costLayers', 'stockMoves', 'batches', 'journal', 'payments', 'cheques', 'customers'], async () => {
    const id = uid('sret');
    const no = await docNo('salesReturn', date);
    for (const l of plan.lines) {
      if (l.baseQty > 0) {
        await receiveStock({
          productId: l.productId, warehouseId: l.warehouseId, qtyBase: l.baseQty,
          unitCost: l.costPerBase, date, refType: 'salesReturn', refId: id,
          note: `برگشت از فروش ${plan.sale.no}`,
        });
      }
    }
    const lines = [
      { accountCode: CODES.sales, debit: plan.net, desc: `برگشت از فروش ${no}`, partyType: 'customer', partyId: plan.sale.customerId },
      { accountCode: CODES.ar, credit: plan.total, desc: `برگشت ${plan.sale.no}`, partyType: 'customer', partyId: plan.sale.customerId },
    ];
    if (plan.tax > 0) lines.push({ accountCode: CODES.vatOut, debit: plan.tax, desc: `اصلاح مالیات ${no}` });
    if (plan.cost > 0) {
      lines.push({ accountCode: CODES.inventory, debit: plan.cost, desc: `بازگشت به انبار ${no}` });
      lines.push({ accountCode: CODES.cogs, credit: plan.cost, desc: `برگشت بهای تمام‌شده ${no}` });
    }
    const entry = await postJournal({ date, desc: `برگشت از فروش ${no} — ${plan.sale.customerName}`, refType: 'salesReturn', refId: id, lines });
    const rec = {
      id, no, date, saleId: plan.sale.id, saleNo: plan.sale.no, customerId: plan.sale.customerId,
      customerName: plan.sale.customerName, lines: plan.lines, net: plan.net, tax: plan.tax,
      total: plan.total, cost: plan.cost, profit: plan.profit, reason: payload.reason || '',
      refundMethod: payload.refundMethod || 'account', fundId: payload.fundId || '',
      journalId: entry.id, createdAt: nowStamp(), user: safeUserName(), isDemo: !!payload.isDemo,
    };
    stagePut('salesReturns', rec);
    if (payload.refundMethod && payload.refundMethod !== 'account') {
      await recordPayment({
        direction: 'out', partyType: 'customer', partyId: plan.sale.customerId, amount: plan.total,
        method: payload.refundMethod, fundId: payload.fundId, date, refType: 'salesReturn', refId: id,
        note: `عودت وجه برگشت ${no}`,
      });
    }
    await logAction('sale-return', 'salesReturn', id, `${no} — ${plan.total}`);
    return rec;
  });
}

/* ---------------- پیش‌فاکتور و سفارش ---------------- */

export async function saveProforma(data) {
  const plan = planSale({ ...data, payments: [] });
  assert(plan.lines.length > 0, 'پیش‌فاکتور باید حداقل یک قلم داشته باشد');
  return withTx(['proformas'], async () => {
    const existing = data.id ? repo.get('proformas', data.id) : null;
    const rec = {
      id: data.id || uid('pf'),
      no: existing?.no || (await docNo('proforma', data.date || todayISO())),
      kind: data.kind === 'order' ? 'order' : 'proforma',
      date: data.date || todayISO(), customerId: plan.customerId, customerName: plan.customerName,
      type: plan.type, priceLevel: plan.priceLevel, warehouseId: plan.warehouseId,
      lines: plan.lines, subtotal: plan.subtotal, discount: plan.discount,
      netAfterDiscount: plan.netAfterDiscount, shipping: plan.shipping, taxRate: plan.taxRate,
      taxAmount: plan.taxAmount, total: plan.total, status: existing?.status || 'open',
      validUntil: data.validUntil || '', note: data.note || '', createdAt: nowStamp(),
      user: safeUserName(), isDemo: !!data.isDemo,
    };
    stagePut('proformas', rec);
    return rec;
  });
}

export async function setProformaStatus(id, status) {
  const pf = repo.get('proformas', id);
  assert(pf, 'پیش‌فاکتور یافت نشد');
  return withTx(['proformas'], async () => {
    const next = { ...pf, status };
    stagePut('proformas', next);
    return next;
  });
}

export function todaySales() {
  return repo.all('sales').filter((s) => s.date === todayISO() && s.status === 'posted');
}
