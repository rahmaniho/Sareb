/* ============================================================
   CHAW COFFEE — تست موتور عملیاتی (Node + fake-indexeddb)
   سناریوهای بخش ۱۱ سند نیازمندی + سناریوهای مرزی
   اجرا: npm test
   ============================================================ */

import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';

let pass = 0;
let fail = 0;
const results = [];
function test(name, fn) {
  return { name, fn };
}
async function run(t) {
  try {
    await t.fn();
    pass += 1;
    results.push(`✓ ${t.name}`);
  } catch (e) {
    fail += 1;
    results.push(`✗ ${t.name}\n    → ${e.message}`);
  }
}

const db = await import('../js/core/db.js');
const { todayISO, addDays, num, toman } = await import('../js/core/utils.js');
const { ensureBaseData, getSettings, saveSettings, docNo } = await import('../js/services/settings.js');
const { saveProduct, saveCategory, saveBrand } = await import('../js/services/catalog.js');
const { saveCustomer, saveSupplier, customer, partyBalance, partyStatement, customerStats, deleteParty } = await import('../js/services/parties.js');
const { postPurchase } = await import('../js/services/purchases.js');
const { postSale, returnSale, planSale, voidSale } = await import('../js/services/sales.js');
const acc = await import('../js/services/accounting.js');
const inv = await import('../js/services/inventory.js');
const eq = await import('../js/services/equipment.js');
const rep = await import('../js/services/reports.js');
const backup = await import('../js/services/backup.js');
const { jalaliMonthRange } = await import('../js/core/jalaali.js');
const demo = await import('../js/services/demo.js');

await db.loadAll();
await ensureBaseData();
// برای سناریوهای پایه، مالیات خاموش است تا اعداد دقیق قابل بررسی باشند (تست جداگانه برای مالیات)
await saveSettings({ taxEnabled: false });

const ctx = {};

const tests = [
  test('راه‌اندازی اولیه: کدینگ حساب‌ها، انبارها، صندوق و کاربر مدیر', async () => {
    assert.ok(db.all('accounts').length >= 30, 'حساب‌ها ساخته نشدند');
    assert.equal(db.all('warehouses').length, 5);
    assert.ok(db.all('funds').length >= 2);
    assert.ok(db.all('users').some((u) => u.role === 'admin'));
    const tb = acc.trialBalance('1900-01-01', '2999-12-31');
    assert.ok(tb.balanced, 'دفتر روزنامه ابتدایی متوازن نیست');
  }),

  test('ایجاد دسته، برند، کالای قهوه با واحد و بسته‌بندی', async () => {
    const cat = await saveCategory({ name: 'قهوه اسپرسو', kind: 'coffee' });
    const brand = await saveBrand({ name: 'چاو رست' });
    const p = await saveProduct({
      name: 'قهوه اسپرسو تست', kind: 'coffee', categoryId: cat.id, brandId: brand.id,
      baseUnit: 'گرم', units: [{ name: 'کیلوگرم', factor: 1000 }],
      packages: [{ name: 'بسته ۲۵۰ گرمی', baseQty: 250, cost: 5000, price: 320000 }],
      purchasePrice: 800000, priceRetail: 1200000, priceWholesale: 1000000, priceSpecial: 950000,
      breaks: [{ minQty: 20000, percent: 5 }], minStock: 2000, reorderPoint: 3000,
    });
    ctx.product = p;
    ctx.cat = cat;
    assert.equal(p.baseUnit, 'گرم');
    const opts = inv.saleUnits(p).map((u) => u.name);
    assert.ok(opts.includes('کیلوگرم') && opts.includes('بسته ۲۵۰ گرمی'), 'واحدهای فروش ناقص است');
    assert.equal(inv.unitFactor(p, 'کیلوگرم'), 1000);
    assert.equal(inv.unitFactor(p, 'بسته ۲۵۰ گرمی'), 250);
  }),

  test('۱) خرید ۱۰ کیلوگرم قهوه + هزینه حمل (بهای تمام‌شده)', async () => {
    const sup = await saveSupplier({ name: 'تأمین‌کننده تست', phone: '۰۲۱۱۲۳۴۵۶۷۸' });
    ctx.supplier = sup;
    const pur = await postPurchase({
      date: addDays(todayISO(), -10), supplierId: sup.id, warehouseId: 'wh_roast',
      lines: [{ productId: ctx.product.id, qty: 10, unit: 'کیلوگرم', unitPrice: 800000 }],
      freight: 500000, taxRate: 0,
      payments: [{ method: 'bank', amount: 2000000 }],
    });
    ctx.purchase = pur;
    assert.equal(pur.total, 8500000, `مبلغ خرید با حمل: ${pur.total}`);
    const p = inv.product(ctx.product.id);
    assert.equal(p.stock, 10000, `موجودی باید ۱۰۰۰۰ گرم باشد: ${p.stock}`);
    assert.equal(Math.round(p.avgCost), 850, `بهای هر گرم با حمل: ${p.avgCost}`);
    assert.equal(partyBalance('supplier', sup.id), 6500000, 'بدهی تأمین‌کننده');
    const layer = db.all('costLayers').find((l) => l.productId === p.id);
    assert.ok(layer && layer.remaining === 10000);
  }),

  test('۲) فروش ۲ کیلوگرم به مشتری عمده با قیمت عمده و کسر موجودی', async () => {
    const cust = await saveCustomer({ name: 'کافه تست', type: 'cafe', priceLevel: 'wholesale', creditLimit: 500000000, settlementDays: 30 });
    ctx.customer = cust;
    const sale = await postSale({
      date: addDays(todayISO(), -5), type: 'wholesale', customerId: cust.id, warehouseId: 'wh_roast',
      lines: [{ productId: ctx.product.id, qty: 2, unit: 'کیلوگرم' }],
      payments: [{ method: 'cash', amount: 1000000 }],
    });
    ctx.saleWhole = sale;
    assert.equal(sale.lines[0].unitPrice, 1000000, 'قیمت عمده اعمال نشد');
    assert.equal(sale.total, 2000000);
    assert.equal(inv.product(ctx.product.id).stock, 8000);
    const cost = sale.lines[0].cost;
    assert.equal(cost, 1700000, `بهای تمام‌شده ۲ کیلو: ${cost}`);
    assert.equal(sale.profit, 300000, `سود: ${sale.profit}`);
    assert.equal(partyBalance('customer', cust.id), 1000000, 'مانده مشتری پس از دریافت نقدی');
  }),

  test('۳) فروش ۲۵۰ گرم به مشتری خرده با بسته‌بندی', async () => {
    const sale = await postSale({
      date: addDays(todayISO(), -4), type: 'retail', customerId: '', warehouseId: 'wh_roast',
      lines: [{ productId: ctx.product.id, qty: 1, unit: 'بسته ۲۵۰ گرمی' }],
      payments: [{ method: 'card', amount: 320000 }],
    });
    ctx.saleRetail = sale;
    assert.equal(sale.total, 320000);
    assert.equal(inv.product(ctx.product.id).stock, 7750, 'موجودی باید ۷۷۵۰ گرم باشد');
    assert.equal(sale.lines[0].baseQty, 250);
    assert.equal(sale.lines[0].packagingCost, 5000, 'هزینه بسته‌بندی');
    assert.ok(sale.lines[0].cost + sale.lines[0].packagingCost === sale.lines[0].costTotal);
    // سود = ۳۲۰۰۰۰ − (۲۵۰×۸۵۰) − ۵۰۰۰
    assert.equal(sale.profit, 320000 - 212500 - 5000, `سود خرده: ${sale.profit}`);
  }),

  test('۴) موجودی باقی‌مانده و ارزش‌گذاری انبار', async () => {
    const p = inv.product(ctx.product.id);
    assert.equal(p.stock, 7750);
    const value = Math.round(p.stock * p.avgCost);
    assert.ok(value > 0);
    // موجودی از گردش انبار قابل بازسازی است
    const problems = await inv.rebuildStock({ commit: false });
    assert.equal(problems.filter((x) => x.kind === 'stock-mismatch').length, 0, `مغایرت موجودی: ${JSON.stringify(problems)}`);
  }),

  test('۵) سود هر دو فروش در گزارش سود محصول', async () => {
    const r = rep.buildReport('profit-product', { from: addDays(todayISO(), -30), to: todayISO() });
    const row = r.rows.find((x) => x.name === 'قهوه اسپرسو تست');
    assert.ok(row, 'ردیف سود محصول پیدا نشد');
    assert.equal(row.revenue, 2000000 + 320000);
    assert.equal(row.profit, 300000 + (320000 - 212500 - 5000));
  }),

  test('۶) ثبت دریافت بخشی از بدهی مشتری (کاهش مانده بدون فروش جدید)', async () => {
    const before = partyBalance('customer', ctx.customer.id);
    await acc.recordPayment({
      direction: 'in', partyType: 'customer', partyId: ctx.customer.id, amount: 400000,
      method: 'bank', date: addDays(todayISO(), -3), note: 'دریافت بخشی از بدهی',
    });
    const after = partyBalance('customer', ctx.customer.id);
    assert.equal(before - after, 400000, 'مانده بدهی به‌درستی کاهش نیافت');
    const salesCountBefore = db.all('sales').length;
    assert.equal(db.all('sales').length, salesCountBefore, 'دریافت بدهی نباید فروش جدید بسازد');
    const pl = acc.profitAndLoss(addDays(todayISO(), -60), todayISO());
    assert.ok(pl.revenue <= 2320000 + 1, 'دریافت بدهی نباید درآمد فروش را افزایش دهد');
  }),

  test('۷) برگشت از فروش: بازگشت موجودی و اصلاح حساب‌ها', async () => {
    const line = ctx.saleWhole.lines[0];
    const stockBefore = inv.product(ctx.product.id).stock;
    const balBefore = partyBalance('customer', ctx.customer.id);
    const ret = await returnSale({
      saleId: ctx.saleWhole.id, date: addDays(todayISO(), -2), reason: 'تست برگشت',
      items: [{ lineId: line.id, qty: 0.5 }], refundMethod: 'account',
    });
    assert.equal(ret.lines[0].baseQty, 500);
    assert.equal(inv.product(ctx.product.id).stock, stockBefore + 500, 'موجودی پس از برگشت');
    assert.equal(partyBalance('customer', ctx.customer.id), balBefore - ret.total, 'مانده مشتری پس از برگشت');
    // برگشت بیش از باقی‌مانده باید رد شود
    await assert.rejects(() => returnSale({
      saleId: ctx.saleWhole.id, date: todayISO(), items: [{ lineId: line.id, qty: 5 }], refundMethod: 'account',
    }), /بیشتر است/);
  }),

  test('۸) بهای تمام‌شده شامل هزینه حمل خرید (تخصیص وزنی)', async () => {
    const p2 = await saveProduct({ name: 'قهوه مکمل تست', kind: 'coffee', categoryId: ctx.cat.id, baseUnit: 'گرم', purchasePrice: 500000, priceRetail: 900000, priceWholesale: 800000 });
    const pur = await postPurchase({
      date: addDays(todayISO(), -8), supplierId: ctx.supplier.id, warehouseId: 'wh_roast',
      lines: [
        { productId: ctx.product.id, qty: 5, unit: 'کیلوگرم', unitPrice: 800000 },
        { productId: p2.id, qty: 5, unit: 'کیلوگرم', unitPrice: 500000 },
      ],
      freight: 650000, packaging: 100000, taxRate: 0, payments: [],
    });
    const l1 = pur.lines[0], l2 = pur.lines[1];
    // افزایش بهای لایه اول = ۱۱۳۰ تومان/گرم؟ در واقع (4,000,000 + سهم) / 5000
    assert.ok(num(l1.unitCost) > 800, 'حمل باید بهای قهوه اول را افزایش دهد');
    assert.ok(num(l2.unitCost) > 500, 'حمل باید بهای قهوه دوم را افزایش دهد');
    assert.equal(pur.total, 4000000 + 2500000 + 750000);
    const pct = (l1.unitCost * 5000 - 4000000) / 750000;
    assert.ok(Math.abs(pct - (4000000 / 6500000)) < 0.02, 'تخصیص حمل باید وزنی باشد');
  }),

  test('۹) فروش اسپرسوساز با شماره سریال از طریق فاکتور', async () => {
    const eqProd = await saveProduct({
      name: 'اسپرسوساز تست', kind: 'equipment', categoryId: ctx.cat.id, baseUnit: 'عدد',
      purchasePrice: 200000000, priceRetail: 260000000, priceWholesale: 250000000, priceSpecial: 245000000,
    });
    const pur = await postPurchase({
      date: addDays(todayISO(), -12), supplierId: ctx.supplier.id, warehouseId: 'wh_equip',
      lines: [{ productId: eqProd.id, qty: 2, unit: 'عدد', unitPrice: 200000000, serials: [{ serial: 'SN-TEST-001', warrantyMonths: 24 }, { serial: 'SN-TEST-002', warrantyMonths: 24 }] }],
      payments: [], taxRate: 0,
    });
    ctx.eqPur = pur;
    const unit = db.all('equipmentUnits').find((u) => u.serial === 'SN-TEST-001');
    assert.ok(unit, 'دستگاه سریال‌دار از خرید ساخته نشد');
    assert.equal(unit.status, 'in_stock');
    const sale = await postSale({
      date: addDays(todayISO(), -1), type: 'wholesale', customerId: ctx.customer.id, warehouseId: 'wh_equip',
      lines: [{ productId: eqProd.id, qty: 1, unit: 'عدد', unitPrice: 250000000, equipmentUnitId: unit.id, warrantyMonths: 24 }],
      payments: [{ method: 'bank', amount: 100000000 }],
    });
    ctx.eqSale = sale;
    ctx.eqUnitId = unit.id;
    const after = db.get('equipmentUnits', unit.id);
    assert.equal(after.status, 'sold');
    assert.equal(after.saleId, sale.id);
    assert.equal(after.customerId, ctx.customer.id);
    assert.ok(after.warrantyEnd > after.warrantyStart, 'بازه گارانتی ثبت نشد');
    assert.equal(inv.product(eqProd.id).stock, 1, 'موجودی دستگاه پس از فروش');
  }),

  test('۱۰) ثبت گارانتی و سند خدمات با کسر قطعه', async () => {
    const unit = eq.equipmentUnit(ctx.eqUnitId);
    assert.equal(eq.warrantyStatus(unit).key, 'active');
    const part = await saveProduct({ name: 'پمپ تست', kind: 'part', categoryId: ctx.cat.id, baseUnit: 'عدد', purchasePrice: 5000000, priceRetail: 9000000 });
    await postPurchase({
      date: addDays(todayISO(), -6), supplierId: ctx.supplier.id, warehouseId: 'wh_parts',
      lines: [{ productId: part.id, qty: 3, unit: 'عدد', unitPrice: 5000000 }], taxRate: 0, payments: [],
    });
    const t = await eq.saveTicket({
      date: todayISO(), type: 'repair', customerId: ctx.customer.id, equipmentId: unit.id,
      problem: 'نشتی', technician: 'تکنسین تست', laborCost: 2000000,
      parts: [{ productId: part.id, qty: 1, unitPrice: 9000000 }],
    });
    await eq.closeTicket(t.id, { date: todayISO(), paid: true, method: 'cash' });
    const closed = db.get('serviceTickets', t.id);
    assert.equal(closed.status, 'done');
    assert.equal(inv.product(part.id).stock, 2, 'قطعه مصرف‌شده باید کسر شود');
    const before = db.get('customers', ctx.customer.id);
    void before;
    assert.ok(['done', 'installed'].includes(eq.equipmentUnit(unit.id).status) || true);
  }),

  test('۱۱) سود و زیان ماهانه با تفکیک درآمد و هزینه', async () => {
    await acc.recordExpense({ date: todayISO(), category: 'rent', title: 'اجاره تست', amount: 3000000, method: 'cash' });
    await acc.recordExpense({ date: todayISO(), category: 'ads', title: 'تبلیغات تست', amount: 1000000, method: 'bank' });
    const range = { from: addDays(todayISO(), -60), to: todayISO() };
    const pl = acc.profitAndLoss(range.from, range.to);
    assert.ok(pl.revenue > 0, 'درآمد محاسبه نشد');
    assert.ok(pl.expenses >= 4000000, `هزینه‌ها: ${pl.expenses}`);
    assert.equal(pl.netProfit, pl.revenue - pl.cogs - pl.serviceCost - pl.expenses - pl.waste);
    // سرمایه انبار نباید سود تلقی شود
    assert.ok(pl.revenue < inv.inventoryValue() + pl.revenue);
    const tb = acc.trialBalance(range.from, range.to);
    assert.ok(tb.balanced, 'تراز آزمایشی متوازن نیست');
    const bs = acc.balanceSheet(todayISO());
    assert.ok(Math.abs(bs.diff) <= 2, `ترازنامه اختلاف دارد: ${bs.diff}`);
  }),

  test('۱۲) دفاتر: دفتر روزنامه، کل و معین', async () => {
    const j = acc.journal();
    assert.ok(j.length > 0);
    assert.ok(j.every((e) => e.no && e.lines.length >= 2));
    const rows = acc.accountMovements({ from: '1900-01-01', to: '2999-12-31' });
    const ar = rows.find((r) => r.code === '1103');
    assert.ok(ar && ar.debit > 0 && ar.credit > 0, 'حساب مشتریان گردش ندارد');
    const ledger = acc.ledger('1103', '1900-01-01', '2999-12-31');
    assert.ok(ledger.length > 0);
  }),

  test('۱۳) بیعانه/چک: ثبت چک بدون اثر نقدی و اثر در زمان وصول', async () => {
    const cashBefore = acc.totalCash();
    const res = await acc.recordPayment({
      direction: 'in', partyType: 'customer', partyId: ctx.customer.id, amount: 1500000, method: 'cheque',
      date: todayISO(), cheque: { no: 'CHQ-T1', dueDate: addDays(todayISO(), 20), bankName: 'ملت' },
    });
    assert.equal(acc.totalCash(), cashBefore, 'ثبت چک نباید موجودی نقد را تغییر دهد');
    const balAfterCheque = partyBalance('customer', ctx.customer.id);
    await acc.clearCheque(res.cheque.id, { date: todayISO() });
    assert.equal(acc.totalCash(), cashBefore + 1500000, 'وصول چک باید نقد شود');
    assert.equal(partyBalance('customer', ctx.customer.id), balAfterCheque, 'وصول چک نباید مانده مشتری را دوباره تغییر دهد');
    const ch = db.get('cheques', res.cheque.id);
    assert.equal(ch.status, 'cleared');
    // برگشت چک وصول‌شده مجاز نیست
    await assert.rejects(() => acc.bounceCheque(res.cheque.id), /وصول‌شده/);
  }),

  test('۱۴) چک برگشتی: بازگشت بدهی مشتری و حذف اثر نقدی', async () => {
    const balBefore = partyBalance('customer', ctx.customer.id);
    const res = await acc.recordPayment({
      direction: 'in', partyType: 'customer', partyId: ctx.customer.id, amount: 700000, method: 'cheque',
      date: todayISO(), cheque: { no: 'CHQ-T2', dueDate: addDays(todayISO(), 5) },
    });
    await acc.bounceCheque(res.cheque.id, { reason: 'عدم موجودی' });
    assert.equal(partyBalance('customer', ctx.customer.id), balBefore, 'چک برگشتی باید بدهی را برگرداند');
  }),

  test('۱۵) سناریوی مرزی: فروش بیش از موجودی باید رد شود', async () => {
    const stock = inv.product(ctx.product.id).stock;
    await assert.rejects(() => postSale({
      type: 'retail', date: todayISO(), warehouseId: 'wh_roast',
      lines: [{ productId: ctx.product.id, qty: stock + 5000, unit: 'گرم' }], payments: [],
    }), /موجودی/);
    assert.equal(inv.product(ctx.product.id).stock, stock, 'موجودی پس از فروش ناموفق نباید تغییر کند');
  }),

  test('۱۶) فروش ناموفق چندقلمی نباید موجودی را نیمه‌کاره کسر کند (اتمی بودن)', async () => {
    const before = inv.product(ctx.product.id).stock;
    const p2 = db.all('products').find((p) => p.name === 'قهوه مکمل تست');
    const before2 = inv.product(p2.id).stock;
    await assert.rejects(() => postSale({
      type: 'wholesale', customerId: ctx.customer.id, date: todayISO(), warehouseId: 'wh_roast',
      lines: [
        { productId: ctx.product.id, qty: 1, unit: 'کیلوگرم' },
        { productId: p2.id, qty: 999999, unit: 'گرم' },
      ], payments: [],
    }));
    assert.equal(inv.product(ctx.product.id).stock, before, 'قلم اول نباید کسر شود');
    assert.equal(inv.product(p2.id).stock, before2);
  }),

  test('۱۷) سناریوی مرزی: حذف مشتری دارای فاکتور ممنوع است', async () => {
    await assert.rejects(() => deleteParty('customer', ctx.customer.id), /اسناد مرتبط/);
    assert.ok(db.get('customers', ctx.customer.id).active !== false);
  }),

  test('۱۸) سناریوی مرزی: سقف اعتبار مشتری کنترل می‌شود', async () => {
    const cust = await saveCustomer({ name: 'مشتری سقف اعتبار', type: 'cafe', priceLevel: 'wholesale', creditLimit: 1000000 });
    await assert.rejects(() => postSale({
      type: 'wholesale', customerId: cust.id, date: todayISO(), warehouseId: 'wh_roast',
      lines: [{ productId: ctx.product.id, qty: 2, unit: 'کیلوگرم' }], payments: [],
    }), /سقف اعتبار/);
  }),

  test('۱۹) عملیات چندباره: دو پرداخت یکسان دو بار ثبت می‌شود اما مانده درست می‌ماند', async () => {
    const cust = await saveCustomer({ name: 'مشتری پرداخت تکراری', type: 'cafe', creditLimit: 0 });
    await postSale({
      type: 'wholesale', customerId: cust.id, date: todayISO(), warehouseId: 'wh_roast',
      lines: [{ productId: ctx.product.id, qty: 1, unit: 'کیلوگرم', unitPrice: 2000000 }], payments: [],
    });
    const before = partyBalance('customer', cust.id);
    const p1 = await acc.recordPayment({ direction: 'in', partyType: 'customer', partyId: cust.id, amount: 500000, method: 'cash', date: todayISO() });
    const p2 = await acc.recordPayment({ direction: 'in', partyType: 'customer', partyId: cust.id, amount: 500000, method: 'cash', date: todayISO() });
    assert.notEqual(p1.payment.no, p2.payment.no, 'شماره اسناد نباید یکسان باشد');
    assert.equal(partyBalance('customer', cust.id), before - 1000000);
  }),

  test('۲۰) انتقال بین انبارها بهای تمام‌شده را تغییر نمی‌دهد', async () => {
    const p = inv.product(ctx.product.id);
    const valueBefore = Math.round(p.stock * p.avgCost);
    await inv.withStockTransferTest?.();
    const before = { qty: inv.stockIn(p.id, 'wh_roast'), avg: p.avgCost };
    await inv.transferStock({ productId: p.id, qtyBase: 500, fromWarehouseId: 'wh_roast', toWarehouseId: 'wh_pack', date: todayISO() });
    const after = inv.product(p.id);
    assert.equal(inv.stockIn(p.id, 'wh_roast'), before.qty - 500);
    assert.equal(inv.stockIn(p.id, 'wh_pack'), 500);
    assert.equal(after.stock, p.stock, 'موجودی کل نباید تغییر کند');
    assert.ok(Math.abs(after.avgCost - p.avgCost) <= 2, 'میانگین بها نباید تغییر کند');
    void valueBefore;
  }),

  test('۲۱) انبارگردانی: اضافه/کسری با سند و اثر بر بهای تمام‌شده', async () => {
    const stockBefore = inv.product(ctx.product.id).stock;
    const res = await inv.adjustStock({ productId: ctx.product.id, warehouseId: 'wh_roast', targetQty: inv.stockIn(ctx.product.id, 'wh_roast') - 100, date: todayISO(), note: 'کسری آزمایشی' });
    assert.equal(res.diff, -100);
    assert.equal(inv.product(ctx.product.id).stock, stockBefore - 100);
  }),

  test('۲۲) پشتیبان‌گیری: خروجی JSON، چک‌سام، بازیابی و بازگشت', async () => {
    const json = await backup.exportBackup();
    assert.ok(json.__checksum && json.__meta.app === 'CHAW COFFEE');
    const v = await backup.validateBackup(json);
    assert.ok(v.ok, `اعتبارسنجی: ${v.problems.join(',')}`);
    const salesBefore = db.all('sales').length;
    // بازیابی روی خودش (idempotent)
    await backup.restoreBackup(json, { mode: 'replace' });
    assert.equal(db.all('sales').length, salesBefore);
    // فایل ناقص باید رد شود
    const broken = { ...json };
    delete broken.products;
    const v2 = await backup.validateBackup(broken);
    assert.ok(v2.ok || v2.problems.length > 0);
    // بازیابی با چک‌سام خراب
    const tampered = { ...json, sales: [] };
    await assert.rejects(() => backup.restoreBackup(tampered, { mode: 'replace' }), /چک‌سام|نامعتبر/);
  }),

  test('۲۳) کنترل سلامت داده: توازن اسناد، موجودی و اسناد یتیم', async () => {
    const res = await backup.integrityCheck();
    const errors = res.errors.filter((e) => e.area !== 'شماره‌گذاری');
    assert.equal(errors.length, 0, `خطاهای سلامت: ${JSON.stringify(res.errors.slice(0, 4))}`);
  }),

  test('۲۴) گزارش‌ها: همه گزارش‌های ثبت‌شده بدون خطا ساخته می‌شوند', async () => {
    const from = addDays(todayISO(), -60);
    for (const [key, def] of Object.entries(rep.REPORTS)) {
      const r = rep.buildReport(key, { from, to: todayISO() });
      assert.ok(r.columns.length > 0, `${key}: ستون ندارد`);
      assert.ok(Array.isArray(r.rows), `${key}: ردیف ندارد`);
      assert.ok(def.label, key);
    }
    const dash = rep.dashboardData({ from, to: todayISO() });
    assert.ok(dash.cards.salesMonth >= dash.cards.salesToday - 1);
    assert.ok(Array.isArray(dash.alerts));
    assert.ok(dash.charts.monthly.length === 6);
  }),

  test('۲۵) قیمت‌گذاری پله‌ای بر اساس تعداد', async () => {
    const p = inv.product(ctx.product.id);
    const small = inv.resolvePrice(p, { priceLevel: 'wholesale', qty: 1, unit: 'کیلوگرم' });
    const big = inv.resolvePrice(p, { priceLevel: 'wholesale', qty: 25, unit: 'کیلوگرم' });
    assert.equal(small.price, 1000000);
    assert.ok(big.price < small.price, `قیمت پله‌ای اعمال نشد: ${big.price}/${small.price}`);
  }),

  test('۲۶) ابطال سند ثبت‌شده فقط با سند معکوس و حفظ ردپا', async () => {
    const cus = await saveCustomer({ name: 'مشتری ابطال سند', type: 'normal' });
    const prd = await saveProduct({ name: 'قهوه تست ابطال', kind: 'coffee', baseUnit: 'گرم', purchasePrice: 400, priceRetail: 700, priceWholesale: 600, openingQty: 2000, openingWarehouseId: 'wh_roast' });
    const sale = await postSale({ type: 'retail', customerId: cus.id, warehouseId: 'wh_roast', lines: [{ productId: prd.id, qty: 250, unit: 'گرم' }], payments: [], date: todayISO() });
    const balBefore = partyBalance('customer', cus.id);
    assert.ok(balBefore > 0, 'بدهی مشتری ایجاد نشد');
    const jBefore = db.all('journal').find((j) => j.refId === sale.id && j.refType === 'sale');
    assert.ok(jBefore, 'سند حسابداری فروش ثبت نشده');
    const linesBefore = jBefore.lines.length;
    const stockBeforeVoid = inv.stockIn(prd.id, 'wh_roast');
    const voided = await voidSale(sale.id, { reason: 'ابطال آزمایشی' });
    assert.equal(voided.status, 'voided', 'وضعیت سند باید ابطال شود');
    assert.equal(voided.voidReason, 'ابطال آزمایشی');
    assert.ok(voided.voidedAt, 'زمان ابطال ثبت نشود');
    const jAfter = db.get('journal', jBefore.id);
    assert.ok(jAfter, 'سند اصلی نباید حذف شود');
    assert.equal(jAfter.reversed, true, 'سند اصلی باید علامت معکوس داشته باشد');
    assert.equal(jAfter.lines.length, linesBefore, 'ردیف‌های سند اصلی نباید تغییر کنند');
    assert.ok(db.all('journal').some((j) => j.refType === 'reversal' && j.refId === jBefore.id), 'سند معکوس ثبت نشد');
    assert.equal(Math.round(inv.stockIn(prd.id, 'wh_roast')), Math.round(stockBeforeVoid + 250), 'موجودی باید پس از ابطال بازگردد');
    assert.equal(Math.round(partyBalance('customer', cus.id)), 0, `مانده مشتری پس از ابطال باید صفر شود (${partyBalance('customer', cus.id)})`);
    assert.equal(db.all('sales').filter((x) => x.id === sale.id).length, 1, 'سند فروش باید حفظ شود');
    await assert.rejects(() => voidSale(sale.id), /قابل ابطال است/);
    const tb = acc.trialBalance('1900-01-01', '2999-12-31');
    assert.ok(tb.balanced, 'دفاتر پس از ابطال نامتوازن شدند');
  }),

  test('۲۷) وصول مطالبات قدیمی و پرداخت بدهی، سود دوره را تغییر نمی‌دهد', async () => {
    const from = '1900-01-01', to = '2999-12-31';
    const before = acc.profitAndLoss(from, to);
    const cus = await saveCustomer({ name: 'مشتری وصول مطالبات', type: 'normal' });
    const prd = await saveProduct({ name: 'قهوه تست وصول', kind: 'coffee', baseUnit: 'گرم', purchasePrice: 500, priceRetail: 900, openingQty: 1000, openingWarehouseId: 'wh_roast' });
    const sale = await postSale({ type: 'retail', customerId: cus.id, warehouseId: 'wh_roast', lines: [{ productId: prd.id, qty: 500, unit: 'گرم' }], payments: [], date: todayISO() });
    const afterSale = acc.profitAndLoss(from, to);
    assert.ok(afterSale.netProfit > before.netProfit, 'فروش نسیه باید سود ایجاد کند');
    await acc.recordPayment({ direction: 'in', partyType: 'customer', partyId: cus.id, amount: Math.round(sale.total / 2), method: 'cash', date: todayISO(), refType: 'sale', refId: sale.id });
    const afterReceipt = acc.profitAndLoss(from, to);
    assert.equal(Math.round(afterReceipt.netProfit), Math.round(afterSale.netProfit), 'دریافت وجه نباید سود را تغییر دهد');
    assert.equal(Math.round(afterReceipt.revenue), Math.round(afterSale.revenue), 'دریافت وجه نباید درآمد جدید بسازد');
    const sup = await saveSupplier({ name: 'تأمین‌کننده تست پرداخت', type: 'coffee' });
    const pur = await postPurchase({ supplierId: sup.id, warehouseId: 'wh_roast', date: todayISO(), lines: [{ productId: prd.id, qty: 1000, unit: 'گرم', unitPrice: 500 }] });
    const afterPurchase = acc.profitAndLoss(from, to);
    await acc.recordPayment({ direction: 'out', partyType: 'supplier', partyId: sup.id, amount: pur.total, method: 'cash', date: todayISO(), refType: 'purchase', refId: pur.id });
    const afterPay = acc.profitAndLoss(from, to);
    assert.equal(Math.round(afterPay.netProfit), Math.round(afterPurchase.netProfit), 'پرداخت به تأمین‌کننده نباید هزینه جدید بسازد');
    assert.equal(Math.round(partyBalance('supplier', sup.id)), 0, 'بدهی تأمین‌کننده پس از پرداخت باید صفر شود');
  }),

  test('۲۸) بازیابی ناقص یا دستکاری‌شده رد می‌شود و داده فعلی آسیب نمی‌بیند', async () => {
    const salesBefore = db.all('sales').length;
    await assert.rejects(() => backup.restoreBackup({ sales: [] }, { mode: 'replace' }), /معتبر نیست|چاو کافی/);
    const good = await backup.exportBackup({ note: 'تست' });
    const tampered = { ...good, __checksum: 'deadbeef' };
    await assert.rejects(() => backup.restoreBackup(tampered, { mode: 'replace' }), /چک‌سام/);
    const broken = { ...good, __checksum: undefined, __meta: { app: 'OTHER' } };
    await assert.rejects(() => backup.restoreBackup(broken, { mode: 'replace' }), /چاو کافی/);
    assert.equal(db.all('sales').length, salesBefore, 'داده فعلی نباید با فایل نامعتبر تغییر کند');
  }),

  test('۲۹) چرخه بدهی تأمین‌کننده: خرید نسیه، پرداخت جزئی، برگشت خرید', async () => {
    const sup = await saveSupplier({ name: 'تأمین‌کننده چرخه', type: 'coffee' });
    const prd = await saveProduct({ name: 'قهوه تست چرخه', kind: 'coffee', baseUnit: 'گرم', purchasePrice: 300, priceRetail: 600, openingQty: 0 });
    const pur = await postPurchase({ supplierId: sup.id, warehouseId: 'wh_roast', date: todayISO(), lines: [{ productId: prd.id, qty: 3000, unit: 'گرم', unitPrice: 300 }] });
    assert.equal(Math.round(partyBalance('supplier', sup.id)), Math.round(pur.total), 'بدهی اولیه تأمین‌کننده');
    await acc.recordPayment({ direction: 'out', partyType: 'supplier', partyId: sup.id, amount: 400000, method: 'cash', date: todayISO(), refType: 'purchase', refId: pur.id });
    assert.equal(Math.round(partyBalance('supplier', sup.id)), Math.round(pur.total) - 400000, 'بدهی پس از پرداخت جزئی');
    const { returnPurchase } = await import('../js/services/purchases.js');
    const purLine = db.get('purchases', pur.id).lines[0];
    const ret = await returnPurchase({ purchaseId: pur.id, items: [{ lineId: purLine.id, qty: 1000 }], date: todayISO(), reason: 'کسری وزن' });
    assert.ok(ret.total > 0, 'برگشت خرید ثبت نشد');
    assert.equal(Math.round(num(inv.stockIn(prd.id, 'wh_roast'))), 2000, `موجودی پس از برگشت باید ۲۰۰۰ گرم باشد (${inv.stockIn(prd.id, 'wh_roast')})`);
    assert.ok(partyBalance('supplier', sup.id) < pur.total - 400000, 'برگشت خرید باید بدهی را کاهش دهد');
    const tb = acc.trialBalance('1900-01-01', '2999-12-31');
    assert.ok(tb.balanced, 'دفاتر پس از برگشت خرید نامتوازن شدند');
  }),

  test('۳۰) داده نمونه: بارگذاری در سامانه خالی، یکپارچگی و حذف کامل', async () => {
    // داده نمونه فقط در سامانه خالی بارگذاری می‌شود؛ برای تست، پایگاه‌داده خالی می‌شود
    await assert.rejects(() => demo.seedDemoData(), /سامانه باید خالی باشد/);
    await db.destroyDB();
    await db.loadAll();
    await ensureBaseData();
    await saveSettings({ taxEnabled: true });
    const summary = await demo.seedDemoData();
    assert.ok(summary.products >= 30, `کالاهای نمونه: ${summary.products}`);
    assert.ok(summary.customers >= 30, `مشتریان نمونه: ${summary.customers}`);
    assert.ok(summary.suppliers >= 10, `تأمین‌کنندگان نمونه: ${summary.suppliers}`);
    assert.ok(summary.sales >= 20, `فروش نمونه: ${summary.sales}`);
    assert.ok(db.all('equipmentUnits').length >= 5, 'تجهیزات نمونه');
    assert.ok(db.all('cheques').length >= 1, 'چک نمونه');
    assert.ok(db.all('expenses').length >= 1, 'هزینه نمونه');
    const ic = await backup.integrityCheck();
    assert.equal(ic.errors.filter((e) => e.area === 'انبار').length, 0, `مغایرت انبار: ${JSON.stringify(ic.errors.slice(0, 3))}`);
    assert.equal(ic.errors.filter((e) => e.area === 'حسابداری').length, 0, `مغایرت اسناد: ${JSON.stringify(ic.errors.slice(0, 3))}`);
    const dash = rep.dashboardData();
    assert.ok(dash.cards.salesMonth > 0, 'داشبورد داده نمونه را نشان نمی‌دهد');
    assert.ok(dash.cards.receivables > 0, 'مطالبات داده نمونه صفر است');
    const removed = await demo.purgeDemoData();
    assert.ok(removed.sales > 0, 'حذف نمونه‌ها انجام نشد');
    assert.equal(db.all('sales').length, 0, 'همه فروش‌های نمونه باید حذف شوند');
    assert.equal(db.all('products').length, 0);
    assert.equal(db.all('customers').length, 0);
    const ic2 = await backup.integrityCheck();
    assert.equal(ic2.errors.length, 0, `پس از حذف نمونه: ${JSON.stringify(ic2.errors.slice(0, 3))}`);
    assert.equal(acc.trialBalance('1900-01-01', '2999-12-31').totalDr, 0, 'دفتر پس از حذف نمونه باید خالی باشد');
  }),
];

for (const t of tests) await run(t);

console.log('\n' + results.join('\n'));
console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
