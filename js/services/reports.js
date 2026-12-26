/* ============================================================
   CHAW COFFEE — گزارش‌ها و تحلیل مدیریتی
   همه اعداد از اسناد واقعی محاسبه می‌شوند (فروش، خرید، پرداخت، چک، انبار، دفتر)
   خروجی هر گزارش ساختار یکسان {columns, rows, totals} دارد تا Excel/PDF/CSV
   از همان منبع ساخته شود (نه از اسکرین‌شات صفحه).
   ============================================================ */

import { repo } from '../core/db.js';
import { num, sum, inRange, todayISO, addDays, diffDays, groupBy, pct, round2 } from '../core/utils.js';
import { jDate, isoToJalali, jMonthLabel, addJalaliMonths, jalaliMonthRange } from '../core/jalaali.js';
import {
  accountMovements, profitAndLoss, trialBalance, balanceSheet, cashFlow, fundsBalances,
  journal, dueCheques, cheques, funds, fundBalance,
} from './accounting.js';
import { partyBalance, customers, suppliers, customer, supplier, customerStats } from './parties.js';
import { products, brands, categories, brandName, categoryName, kindLabel, warehouses } from './catalog.js';
import { inventoryValue, lowStockProducts, expiringBatches, productValue, stockIn } from './inventory.js';
import { equipmentUnits, serviceTickets, expiringWarranties, equipmentStats, warrantyStatus } from './equipment.js';

/* ---------------- پایه ---------------- */

const salesAll = () => repo.all('sales').filter((s) => s.status === 'posted');
const salesReturnsAll = () => repo.all('salesReturns');
const purchasesAll = () => repo.all('purchases').filter((p) => p.status === 'posted');
const purchaseReturnsAll = () => repo.all('purchaseReturns');
const paymentsAll = () => repo.all('payments');
const expensesAll = () => repo.all('expenses');
const incomesAll = () => repo.all('incomes');

const inR = (doc, from, to) => inRange(doc.date, from, to);

export function periodStats(from, to) {
  const sales = salesAll().filter((s) => inR(s, from, to));
  const rets = salesReturnsAll().filter((s) => inR(s, from, to));
  const whole = sales.filter((s) => s.type === 'wholesale');
  const retail = sales.filter((s) => s.type === 'retail');
  const revenue = sum(sales, (s) => s.netAfterDiscount) - sum(rets, (r) => r.net);
  const cogs = sum(sales, (s) => s.costTotal) - sum(rets, (r) => r.cost);
  const purchases = purchasesAll().filter((p) => inR(p, from, to));
  const pRets = purchaseReturnsAll().filter((p) => inR(p, from, to));
  const receipts = paymentsAll().filter((p) => p.direction === 'in' && inR(p, from, to));
  const paids = paymentsAll().filter((p) => p.direction === 'out' && inR(p, from, to));
  const expenses = expensesAll().filter((e) => inR(e, from, to));
  const service = serviceTickets().filter((t) => t.status === 'done' && inR(t, from, to));
  const pl = profitAndLoss(from, to);
  return {
    from, to,
    salesCount: sales.length, salesGross: sum(sales, (s) => s.total), revenue, returns: sum(rets, (r) => r.total),
    cogs, grossProfit: revenue - cogs,
    wholesaleRevenue: sum(whole, (s) => s.netAfterDiscount), wholesaleCount: whole.length,
    retailRevenue: sum(retail, (s) => s.netAfterDiscount), retailCount: retail.length,
    purchases: sum(purchases, (p) => p.total) - sum(pRets, (r) => r.total), purchasesCount: purchases.length,
    receipts: sum(receipts, (p) => p.amount), paymentsOut: sum(paids, (p) => p.amount),
    expenses: sum(expenses, (e) => e.amount), serviceRevenue: sum(service, (t) => t.subtotal),
    netProfit: pl.netProfit, pl,
    avgBasket: sales.length ? Math.round(revenue / sales.length) : 0,
  };
}

/* ---------------- داشبورد ---------------- */

export function dashboardData(range = {}) {
  const today = todayISO();
  const month = jalaliMonthRange(today);
  const from = range.from || month.from;
  const to = range.to || today;
  const todayStats = periodStats(today, today);
  const monthStats = periodStats(month.from, month.to);
  const rangeStats = periodStats(from, to);
  const allTime = periodStats('1900-01-01', '2999-12-31');

  const receivables = customers().reduce((s, c) => s + Math.max(0, partyBalance('customer', c.id)), 0);
  const payables = suppliers().reduce((s, p) => s + Math.max(0, partyBalance('supplier', p.id)), 0);
  const cash = fundsBalances().reduce((s, f) => s + num(f.balance), 0);
  const eq = equipmentStats();
  const openDocs = repo.all('proformas').filter((p) => ['open', 'confirmed'].includes(p.status));
  const due = dueCheques(30);
  const overdueCheques = due.filter((c) => c.daysLeft < 0);
  const wStatus = { in_stock: 0, sold: 0, installed: 0 };
  for (const u of equipmentUnits()) wStatus[u.status] = (wStatus[u.status] || 0) + 1;

  return {
    from, to,
    cards: {
      salesToday: todayStats.revenue,
      salesTodayCount: todayStats.salesCount,
      salesMonth: monthStats.revenue,
      salesMonthCount: monthStats.salesCount,
      wholesale: rangeStats.wholesaleRevenue,
      retail: rangeStats.retailRevenue,
      wholesaleCount: rangeStats.wholesaleCount,
      retailCount: rangeStats.retailCount,
      grossProfit: rangeStats.grossProfit,
      netProfit: rangeStats.netProfit,
      receipts: rangeStats.receipts,
      payments: rangeStats.paymentsOut,
      expenses: rangeStats.expenses,
      cash,
      receivables,
      payables,
      inventoryValue: inventoryValue(),
      coffeeValue: inventoryValue({ kind: 'coffee' }),
      equipmentValue: inventoryValue({ kind: 'equipment' }) + equipmentUnits().filter((u) => u.status === 'in_stock').reduce((s, u) => s + num(u.costPrice), 0),
      openOrders: openDocs.length,
      openOrdersValue: sum(openDocs, (o) => o.total),
      dueCheques: due.length,
      overdueCheques: overdueCheques.length,
      overdueChequesAmount: sum(overdueCheques, (c) => c.amount),
      grossMargin: rangeStats.revenue > 0 ? (rangeStats.grossProfit / rangeStats.revenue) * 100 : 0,
      netMargin: rangeStats.revenue > 0 ? (rangeStats.netProfit / rangeStats.revenue) * 100 : 0,
      allTimeRevenue: allTime.revenue,
      serviceRevenue: rangeStats.serviceRevenue,
      equipmentSold: eq.sold,
      customersCount: customers().length,
      productsCount: products().length,
      ticketsOpen: eq.ticketsOpen,
    },
    charts: {
      daily: dailySeries(rangeStats.from, rangeStats.to, 14),
      monthly: monthlySeries(6),
      mix: { wholesale: rangeStats.wholesaleRevenue, retail: rangeStats.retailRevenue },
      profitTrend: monthlyProfitSeries(6),
      topBrands: topBrands(rangeStats.from, rangeStats.to),
      topEquipment: topEquipment(rangeStats.from, rangeStats.to),
      categoryMix: categoryMix(rangeStats.from, rangeStats.to),
      purchaseTrend: monthlyPurchaseSeries(6),
    },
    alerts: buildAlerts(),
  };
}

/** فروش و سود روزانه */
export function dailySeries(from, to, days = 14) {
  const end = to || todayISO();
  const start = from && diffDays(from, end) < days ? from : addDays(end, -(days - 1));
  const out = [];
  for (let i = 0; i < days; i += 1) {
    const d = addDays(start, i);
    if (d > end) break;
    const s = salesAll().filter((x) => x.date === d);
    const r = salesReturnsAll().filter((x) => x.date === d);
    const revenue = sum(s, (x) => x.netAfterDiscount) - sum(r, (x) => x.net);
    out.push({ date: d, label: jDate(d), revenue, profit: revenue - (sum(s, (x) => x.costTotal) - sum(r, (x) => x.cost)), count: s.length });
  }
  return out;
}

/** روند ماهانه شمسی */
export function monthlySeries(months = 6) {
  const today = todayISO();
  const out = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const anchor = addJalaliMonths(today, -i);
    const r = jalaliMonthRange(anchor);
    const { jy, jm } = isoToJalali(anchor);
    const s = salesAll().filter((x) => inRange(x.date, r.from, r.to));
    const rets = salesReturnsAll().filter((x) => inRange(x.date, r.from, r.to));
    const revenue = sum(s, (x) => x.netAfterDiscount) - sum(rets, (x) => x.net);
    out.push({
      key: `${jy}-${String(jm).padStart(2, '0')}`, label: jMonthLabel(`${jy}-${String(jm).padStart(2, '0')}`),
      revenue, purchases: sum(purchasesAll().filter((x) => inRange(x.date, r.from, r.to)), (x) => x.total),
      profit: revenue - (sum(s, (x) => x.costTotal) - sum(rets, (x) => x.cost)),
      count: s.length, from: r.from, to: r.to,
    });
  }
  return out;
}

export function monthlyProfitSeries(months = 6) {
  return monthlySeries(months).map((m) => {
    const pl = profitAndLoss(m.from, m.to);
    return { label: m.label, gross: pl.grossProfit, net: pl.netProfit, revenue: pl.revenue };
  });
}

export function monthlyPurchaseSeries(months = 6) {
  return monthlySeries(months).map((m) => ({ label: m.label, purchases: m.purchases }));
}

export function topBrands(from, to, limit = 6) {
  const map = new Map();
  for (const s of salesAll().filter((x) => inR(x, from, to))) {
    for (const l of s.lines) {
      const p = repo.get('products', l.productId);
      const key = p?.brandId || 'none';
      const row = map.get(key) || { key, name: brandName(key) || 'بدون برند', revenue: 0, qty: 0, profit: 0 };
      row.revenue += num(l.netFinal);
      row.qty += num(l.baseQty);
      row.profit += num(l.profit);
      map.set(key, row);
    }
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, limit);
}

export function topEquipment(from, to, limit = 6) {
  const map = new Map();
  for (const s of salesAll().filter((x) => inR(x, from, to))) {
    for (const l of s.lines) {
      const p = repo.get('products', l.productId);
      if (!p || p.kind !== 'equipment') continue;
      const row = map.get(p.id) || { key: p.id, name: p.name, revenue: 0, qty: 0, profit: 0 };
      row.revenue += num(l.netFinal);
      row.qty += num(l.qty);
      row.profit += num(l.profit);
      map.set(p.id, row);
    }
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, limit);
}

export function categoryMix(from, to) {
  const map = new Map();
  for (const s of salesAll().filter((x) => inR(x, from, to))) {
    for (const l of s.lines) {
      const p = repo.get('products', l.productId);
      const key = p?.categoryId || 'none';
      const row = map.get(key) || { key, name: categoryName(key) === 'بدون دسته' ? kindLabel(p?.kind) : categoryName(key), revenue: 0 };
      row.revenue += num(l.netFinal);
      map.set(key, row);
    }
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

/* ---------------- هشدارها ---------------- */

export function buildAlerts() {
  const alerts = [];
  const settings = repo.get('meta', 'app') || {};
  const today = todayISO();

  for (const p of lowStockProducts().slice(0, 12)) {
    const qtyleft = num(p.stock);
    alerts.push({
      kind: qtyleft <= 0 ? 'danger' : 'warn', group: 'موجودی',
      title: `${p.name}`, text: qtyleft <= 0 ? 'موجودی صفر است' : `موجودی ${qtyleft} ${p.baseUnit} — زیر نقطه سفارش`,
      route: '#/products', icon: 'box',
    });
  }
  for (const b of expiringBatches(settings.stock?.expiryWarnDays || 30).slice(0, 8)) {
    alerts.push({
      kind: b.daysLeft < 0 ? 'danger' : 'warn', group: 'انقضا',
      title: `${b.product?.name} — بچ ${b.batchNo}`, text: b.daysLeft < 0 ? 'تاریخ انقضا گذشته است' : `${b.daysLeft} روز تا انقضا`,
      route: '#/warehouse/batches', icon: 'clock',
    });
  }
  for (const c of customers()) {
    const bal = partyBalance('customer', c.id);
    const credit = customerCreditOf(c);
    if (credit > 0 && bal > credit) {
      alerts.push({ kind: 'danger', group: 'اعتبار', title: c.name, text: `مانده ${bal.toLocaleString('fa-IR')} از سقف اعتبار ${credit.toLocaleString('fa-IR')} فراتر رفته`, route: `#/customers/${c.id}`, icon: 'users' });
    }
    const overdue = salesAll().filter((s) => s.customerId === c.id && num(s.total) > num(s.paid) + 1 && s.dueDate && s.dueDate < today);
    if (overdue.length) {
      alerts.push({ kind: 'warn', group: 'مطالبات', title: c.name, text: `${overdue.length} فاکتور معوق — ${sum(overdue, (s) => num(s.total) - num(s.paid)).toLocaleString('fa-IR')} تومان`, route: `#/customers/${c.id}`, icon: 'alert' });
    }
  }
  for (const ch of dueCheques(7).slice(0, 8)) {
    alerts.push({
      kind: ch.daysLeft < 0 ? 'danger' : 'warn', group: 'چک',
      title: `${ch.direction === 'received' ? 'چک دریافتی' : 'چک پرداختی'} ${ch.no}`,
      text: ch.daysLeft < 0 ? `${Math.abs(ch.daysLeft)} روز از سررسید گذشته` : `سررسید تا ${ch.daysLeft} روز آینده`,
      route: '#/accounting/cheques', icon: 'cheque',
    });
  }
  for (const w of expiringWarranties(30).slice(0, 5)) {
    alerts.push({ kind: 'info', group: 'گارانتی', title: `${w.name} — ${w.serial}`, text: `گارانتی ${w.daysLeft} روز دیگر پایان می‌یابد`, route: '#/equipment/warranties', icon: 'warranty' });
  }
  const openOrders = repo.all('proformas').filter((p) => ['open', 'confirmed'].includes(p.status));
  if (openOrders.length) {
    alerts.push({ kind: 'info', group: 'سفارش', title: `${openOrders.length} سفارش/پیش‌فاکتور باز`, text: `جمع ${sum(openOrders, (o) => o.total).toLocaleString('fa-IR')} تومان`, route: '#/sales/proformas', icon: 'doc' });
  }
  const slow = slowMovingProducts(90).slice(0, 5);
  for (const s of slow) {
    alerts.push({ kind: 'info', group: 'کم‌گردش', title: s.name, text: `بدون فروش در ۹۰ روز — ارزش ${Math.round(s.value).toLocaleString('fa-IR')}`, route: '#/reports/slow-moving', icon: 'chart' });
  }
  const thisMonth = monthlySeries(1)[0];
  const prevMonth = monthlySeries(2)[0];
  if (prevMonth && prevMonth.revenue > 0) {
    const thisMargin = thisMonth.revenue > 0 ? (thisMonth.profit / thisMonth.revenue) * 100 : 0;
    const prevMargin = prevMonth.revenue > 0 ? (prevMonth.profit / prevMonth.revenue) * 100 : 0;
    if (prevMargin - thisMargin > 8) {
      alerts.push({ kind: 'warn', group: 'سود', title: 'کاهش حاشیه سود', text: `حاشیه ماه جاری ${thisMargin.toFixed(1)}٪ در برابر ${prevMargin.toFixed(1)}٪ ماه قبل`, route: '#/reports/profit-loss', icon: 'trend' });
    }
  }
  const noBackup = backupAge();
  if (noBackup == null || noBackup > 7) {
    alerts.push({ kind: 'info', group: 'پشتیبان', title: 'پشتیبان‌گیری', text: noBackup == null ? 'هنوز نسخه پشتیبان تهیه نشده است' : `${noBackup} روز از آخرین پشتیبان گذشته`, route: '#/settings/backup', icon: 'download' });
  }
  return alerts;
}

function customerCreditOf(c) {
  return num(c.creditLimit, 0);
}

export function backupAge() {
  const meta = repo.get('meta', 'backup');
  if (!meta?.lastAt) return null;
  return Math.round((new Date() - new Date(meta.lastAt)) / 86400000);
}

export function slowMovingProducts(days = 90) {
  const cutoff = addDays(todayISO(), -days);
  const sold = new Set();
  for (const s of salesAll()) if (s.date >= cutoff) for (const l of s.lines) sold.add(l.productId);
  return products()
    .filter((p) => p.active !== false && num(p.stock) > 0 && !sold.has(p.id))
    .map((p) => ({ ...p, value: productValue(p), days }))
    .sort((a, b) => b.value - a.value);
}

/* ---------------- سازنده گزارش‌ها ---------------- */

const C = {
  date: { key: 'date', label: 'تاریخ', type: 'date', width: 100 },
  text: (key, label, width = 160) => ({ key, label, type: 'text', width }),
  num: (key, label, width = 90) => ({ key, label, type: 'num', width }),
  money: (key, label, width = 120) => ({ key, label, type: 'money', width }),
  pct: (key, label, width = 90) => ({ key, label, type: 'percent', width }),
};

function simpleReport(title, subtitle, columns, rows, totals = {}) {
  return { title, subtitle, columns, rows, totals };
}

const f = (s) => jDate(s);

export const REPORTS = {
  'sales-daily': {
    group: 'فروش', label: 'فروش روزانه',
    build: ({ from, to, customerId, type, method }) => {
      let sales = salesAll().filter((s) => inR(s, from, to));
      if (customerId) sales = sales.filter((s) => s.customerId === customerId);
      if (type) sales = sales.filter((s) => s.type === type);
      if (method) {
        const paidBy = new Set(paymentsAll().filter((p) => p.direction === 'in' && p.method === method).map((p) => p.refId));
        sales = sales.filter((s) => paidBy.has(s.id));
      }
      sales = sales.sort((a, b) => (a.date < b.date ? -1 : 1));
      return simpleReport('گزارش فروش روزانه', `${f(from)} تا ${f(to)}`,
        [C.date, C.text('no', 'شماره فاکتور'), C.text('customerName', 'مشتری'), C.text('typeLabel', 'نوع'),
          C.money('netAfterDiscount', 'مبلغ فروش'), C.money('discount', 'تخفیف'), C.money('taxAmount', 'مالیات'),
          C.money('total', 'مبلغ کل'), C.money('paid', 'پرداخت‌شده'), C.money('dueAmt', 'مانده')],
        sales.map((s) => ({
          date: f(s.date), no: s.no, customerName: s.customerName, typeLabel: s.type === 'wholesale' ? 'عمده' : 'خرده',
          netAfterDiscount: s.netAfterDiscount, discount: s.discount, taxAmount: s.taxAmount,
          total: s.total, paid: s.paid, dueAmt: num(s.total) - num(s.paid),
        })),
        { netAfterDiscount: sum(sales, (s) => s.netAfterDiscount), total: sum(sales, (s) => s.total), paid: sum(sales, (s) => s.paid), dueAmt: sum(sales, (s) => num(s.total) - num(s.paid)) });
    },
  },
  'sales-monthly': {
    group: 'فروش', label: 'فروش ماهانه',
    build: () => {
      const rows = monthlySeries(12).map((m) => ({ month: m.label, count: m.count, revenue: m.revenue, purchases: m.purchases, profit: m.profit, margin: m.revenue ? round2((m.profit / m.revenue) * 100) : 0 }));
      return simpleReport('گزارش فروش ماهانه', '۱۲ ماه اخیر', [C.text('month', 'ماه', 110), C.num('count', 'تعداد فاکتور'), C.money('revenue', 'فروش خالص'), C.money('purchases', 'خرید'), C.money('profit', 'سود ناخالص'), C.pct('margin', 'حاشیه سود')], rows,
        { count: sum(rows, (r) => r.count), revenue: sum(rows, (r) => r.revenue), purchases: sum(rows, (r) => r.purchases), profit: sum(rows, (r) => r.profit) });
    },
  },
  'sales-wholesale': {
    group: 'فروش', label: 'فروش عمده',
    build: ({ from, to, customerId }) => salesByType('wholesale', from, to, customerId),
  },
  'sales-retail': {
    group: 'فروش', label: 'فروش خرده',
    build: ({ from, to, customerId }) => salesByType('retail', from, to, customerId),
  },
  'profit-product': {
    group: 'سود', label: 'سود هر محصول',
    build: ({ from, to, categoryId, brandId }) => {
      const map = new Map();
      for (const s of salesAll().filter((x) => inR(x, from, to))) {
        for (const l of s.lines) {
          const p = repo.get('products', l.productId);
          if (!p) continue;
          if (categoryId && p.categoryId !== categoryId) continue;
          if (brandId && p.brandId !== brandId) continue;
          const row = map.get(p.id) || { name: p.name, code: p.code, category: categoryName(p.categoryId), qty: 0, revenue: 0, cost: 0, profit: 0 };
          row.qty += num(l.baseQty);
          row.revenue += num(l.netFinal);
          row.cost += num(l.costTotal);
          row.profit += num(l.profit);
          map.set(p.id, row);
        }
      }
      for (const r of salesReturnsAll().filter((x) => inR(x, from, to))) {
        for (const l of r.lines) {
          const row = map.get(l.productId);
          if (!row) continue;
          row.revenue -= num(l.net);
          row.cost -= num(l.cost);
          row.profit -= (num(l.net) - num(l.cost));
          row.qty -= num(l.baseQty);
        }
      }
      const rows = [...map.values()].map((r) => ({ ...r, margin: r.revenue ? round2((r.profit / r.revenue) * 100) : 0 })).sort((a, b) => b.profit - a.profit);
      return simpleReport('گزارش سود هر محصول', `${f(from)} تا ${f(to)}`, [C.text('name', 'محصول', 200), C.text('category', 'دسته', 130), C.num('qty', 'مقدار (واحد پایه)'), C.money('revenue', 'فروش خالص'), C.money('cost', 'بهای تمام‌شده'), C.money('profit', 'سود'), C.pct('margin', 'حاشیه')], rows,
        { qty: sum(rows, (r) => r.qty), revenue: sum(rows, (r) => r.revenue), cost: sum(rows, (r) => r.cost), profit: sum(rows, (r) => r.profit) });
    },
  },
  'profit-category': {
    group: 'سود', label: 'سود هر دسته کالا',
    build: ({ from, to }) => {
      const map = new Map();
      for (const s of salesAll().filter((x) => inR(x, from, to))) {
        for (const l of s.lines) {
          const p = repo.get('products', l.productId);
          const key = p?.categoryId || 'none';
          const row = map.get(key) || { name: categoryName(key), revenue: 0, cost: 0, profit: 0 };
          row.revenue += num(l.netFinal); row.cost += num(l.costTotal); row.profit += num(l.profit);
          map.set(key, row);
        }
      }
      const rows = [...map.values()].map((r) => ({ ...r, margin: r.revenue ? round2((r.profit / r.revenue) * 100) : 0 })).sort((a, b) => b.profit - a.profit);
      return simpleReport('گزارش سود هر دسته کالا', `${f(from)} تا ${f(to)}`, [C.text('name', 'دسته کالا', 200), C.money('revenue', 'فروش'), C.money('cost', 'بهای تمام‌شده'), C.money('profit', 'سود'), C.pct('margin', 'حاشیه')], rows,
        { revenue: sum(rows, (r) => r.revenue), cost: sum(rows, (r) => r.cost), profit: sum(rows, (r) => r.profit) });
    },
  },
  'profit-equipment': {
    group: 'سود', label: 'سود تجهیزات',
    build: ({ from, to }) => {
      const map = new Map();
      for (const s of salesAll().filter((x) => inR(x, from, to))) {
        for (const l of s.lines) {
          const p = repo.get('products', l.productId);
          if (!p || (p.kind !== 'equipment' && p.kind !== 'part')) continue;
          const row = map.get(p.id) || { name: p.name, kind: kindLabel(p.kind), qty: 0, revenue: 0, cost: 0, profit: 0 };
          row.qty += num(l.qty); row.revenue += num(l.netFinal); row.cost += num(l.costTotal); row.profit += num(l.profit);
          map.set(p.id, row);
        }
      }
      const rows = [...map.values()].sort((a, b) => b.profit - a.profit);
      const tickets = serviceTickets().filter((t) => t.status === 'done' && inR(t, from, to));
      return simpleReport('گزارش سود تجهیزات و خدمات', `${f(from)} تا ${f(to)} — درآمد خدمات: ${sum(tickets, (t) => t.subtotal).toLocaleString('fa-IR')} تومان`,
        [C.text('name', 'کالا/تجهیز', 220), C.text('kind', 'نوع', 100), C.num('qty', 'تعداد'), C.money('revenue', 'فروش'), C.money('cost', 'بهای تمام‌شده'), C.money('profit', 'سود')], rows,
        { qty: sum(rows, (r) => r.qty), revenue: sum(rows, (r) => r.revenue), cost: sum(rows, (r) => r.cost), profit: sum(rows, (r) => r.profit) });
    },
  },
  'customer-performance': {
    group: 'مشتریان', label: 'عملکرد مشتریان',
    build: ({ from, to, customerId }) => {
      const rows = customers().map((c) => {
        const s = salesAll().filter((x) => x.customerId === c.id && inR(x, from, to));
        const p = paymentsAll().filter((x) => x.partyType === 'customer' && x.partyId === c.id && x.direction === 'in' && inR(x, from, to));
        const r = salesReturnsAll().filter((x) => x.customerId === c.id && inR(x, from, to));
        const revenue = sum(s, (x) => x.netAfterDiscount) - sum(r, (x) => x.net);
        return {
          name: c.name, type: c.type, count: s.length, revenue,
          paid: sum(p, (x) => x.amount), profit: sum(s, (x) => x.profit) - sum(r, (x) => x.profit),
          balance: partyBalance('customer', c.id),
        };
      }).filter((r) => (r.count || r.balance) && (!customerId || r.name === customer(customerId)?.name)).sort((a, b) => b.revenue - a.revenue);
      return simpleReport('گزارش عملکرد مشتریان', `${f(from)} تا ${f(to)}`, [C.text('name', 'مشتری', 200), C.num('count', 'تعداد فاکتور'), C.money('revenue', 'فروش خالص'), C.money('paid', 'دریافت'), C.money('profit', 'سود'), C.money('balance', 'مانده بدهی')], rows,
        { count: sum(rows, (r) => r.count), revenue: sum(rows, (r) => r.revenue), paid: sum(rows, (r) => r.paid), profit: sum(rows, (r) => r.profit), balance: sum(rows, (r) => r.balance) });
    },
  },
  'customer-debt': {
    group: 'مشتریان', label: 'بدهی مشتریان',
    build: () => {
      const rows = customers().map((c) => ({ name: c.name, phone: c.phone, type: c.type, limit: num(c.creditLimit), balance: partyBalance('customer', c.id), last: (customerStats(c.id).lastDate || '') }))
        .filter((r) => r.balance > 0).sort((a, b) => b.balance - a.balance)
        .map((r) => ({ ...r, over: r.limit > 0 && r.balance > r.limit ? 'بله' : 'خیر', lastDate: f(r.last) }));
      return simpleReport('گزارش بدهی مشتریان', 'مانده حساب باز', [C.text('name', 'مشتری', 200), C.text('phone', 'تلفن', 120), C.money('limit', 'سقف اعتبار'), C.money('balance', 'مانده بدهی'), C.text('lastDate', 'آخرین خرید'), C.text('over', 'فراتر از سقف')], rows,
        { limit: sum(rows, (r) => r.limit), balance: sum(rows, (r) => r.balance) });
    },
  },
  'overdue-receivables': {
    group: 'مشتریان', label: 'مطالبات معوق',
    build: () => {
      const today = todayISO();
      const rows = [];
      for (const s of salesAll()) {
        const due = num(s.total) - num(s.paid);
        if (due <= 0) continue;
        const ref = s.dueDate || s.date;
        const late = diffDays(ref, today);
        if (late <= 0) continue;
        rows.push({ name: s.customerName, no: s.no, date: f(s.date), dueDate: f(ref), total: num(s.total), paid: num(s.paid), due, late });
      }
      rows.sort((a, b) => b.late - a.late);
      return simpleReport('گزارش مطالبات معوق', 'فاکتورهای سررسید گذشته', [C.text('name', 'مشتری', 180), C.text('no', 'فاکتور'), C.date, C.text('dueDate', 'سررسید'), C.money('total', 'مبلغ فاکتور'), C.money('due', 'مانده'), C.num('late', 'روز تأخیر')], rows,
        { total: sum(rows, (r) => r.total), due: sum(rows, (r) => r.due) });
    },
  },
  'supplier-debt': {
    group: 'تأمین‌کنندگان', label: 'بدهی تأمین‌کنندگان',
    build: () => {
      const rows = suppliers().map((s) => {
        const purchases = purchasesAll().filter((p) => p.supplierId === s.id);
        return { name: s.name, phone: s.phone, count: purchases.length, purchases: sum(purchases, (p) => p.total), balance: partyBalance('supplier', s.id) };
      }).filter((r) => r.count || r.balance).sort((a, b) => b.balance - a.balance);
      return simpleReport('گزارش بدهی تأمین‌کنندگان', 'مانده حساب باز', [C.text('name', 'تأمین‌کننده', 200), C.text('phone', 'تلفن', 120), C.num('count', 'تعداد خرید'), C.money('purchases', 'جمع خرید'), C.money('balance', 'مانده بدهی')], rows,
        { purchases: sum(rows, (r) => r.purchases), balance: sum(rows, (r) => r.balance) });
    },
  },
  purchases: {
    group: 'خرید', label: 'گزارش خرید',
    build: ({ from, to, supplierId, productId }) => {
      const rows = purchasesAll()
        .filter((p) => inR(p, from, to) && (!supplierId || p.supplierId === supplierId) && (!productId || p.lines.some((l) => l.productId === productId)))
        .map((p) => ({
        date: f(p.date), no: p.no, supplier: p.supplierName, items: p.lines.length,
        subtotal: p.subtotal, freight: p.freight, tax: p.taxAmount, total: p.total, paid: p.paid, due: num(p.total) - num(p.paid),
      }));
      return simpleReport('گزارش خرید', `${f(from)} تا ${f(to)}`, [C.date, C.text('no', 'شماره'), C.text('supplier', 'تأمین‌کننده', 180), C.num('items', 'اقلام'), C.money('subtotal', 'جمع اقلام'), C.money('freight', 'حمل'), C.money('tax', 'مالیات'), C.money('total', 'مبلغ کل'), C.money('paid', 'پرداخت'), C.money('due', 'مانده')], rows,
        { subtotal: sum(rows, (r) => r.subtotal), total: sum(rows, (r) => r.total), paid: sum(rows, (r) => r.paid), due: sum(rows, (r) => r.due) });
    },
  },
  inventory: {
    group: 'انبار', label: 'موجودی انبار',
    build: ({ categoryId, brandId, kind }) => {
      const rows = products()
        .filter((p) => p.active !== false && (!categoryId || p.categoryId === categoryId) && (!brandId || p.brandId === brandId) && (!kind || p.kind === kind))
        .map((p) => ({
          name: p.name, code: p.code, category: categoryName(p.categoryId), kind: kindLabel(p.kind),
          stock: num(p.stock), unit: p.baseUnit, avgCost: num(p.avgCost), price: num(p.priceRetail),
          value: Math.round(num(p.stock) * num(p.avgCost)), min: num(p.minStock),
          status: num(p.stock) <= 0 ? 'ناموجود' : num(p.stock) <= num(p.reorderPoint) ? 'کم‌موجود' : 'سالم',
        })).sort((a, b) => b.value - a.value);
      return simpleReport('گزارش موجودی انبار', 'ارزش‌گذاری بر پایه بهای تمام‌شده', [C.text('name', 'کالا', 220), C.text('code', 'کد'), C.text('category', 'دسته', 130), C.num('stock', 'موجودی'), C.text('unit', 'واحد', 70), C.money('avgCost', 'بهای تمام‌شده'), C.money('value', 'ارزش'), C.text('status', 'وضعیت', 90)], rows,
        { stock: sum(rows, (r) => r.stock), value: sum(rows, (r) => r.value) });
    },
  },
  'inventory-value': {
    group: 'انبار', label: 'ارزش انبار',
    build: () => {
      const total = inventoryValue();
      const rows = ['coffee', 'consumable', 'equipment', 'part', 'packaging'].map((k) => {
        const v = inventoryValue({ kind: k });
        return { kind: kindLabel(k), value: v, share: total ? round2((v / total) * 100) : 0 };
      });
      return simpleReport('گزارش ارزش انبار', `ارزش کل: ${total.toLocaleString('fa-IR')} تومان`, [C.text('kind', 'گروه کالا', 180), C.money('value', 'ارزش'), C.pct('share', 'سهم')], rows, { value: total });
    },
  },
  'slow-moving': {
    group: 'انبار', label: 'کالاهای کم‌گردش',
    build: ({ days = 90 } = {}) => {
      const rows = slowMovingProducts(num(days, 90)).map((p) => ({ name: p.name, category: categoryName(p.categoryId), stock: num(p.stock), unit: p.baseUnit, value: Math.round(p.value), avgCost: num(p.avgCost) }));
      return simpleReport('گزارش کالاهای کم‌گردش', 'بدون فروش در بازه انتخابی', [C.text('name', 'کالا', 220), C.text('category', 'دسته', 130), C.num('stock', 'موجودی'), C.text('unit', 'واحد', 70), C.money('avgCost', 'بهای واحد'), C.money('value', 'ارزش راکد')], rows, { value: sum(rows, (r) => r.value) });
    },
  },
  'best-sellers': {
    group: 'انبار', label: 'کالاهای پرفروش',
    build: ({ from, to, limit = 25 }) => {
      const map = new Map();
      for (const s of salesAll().filter((x) => inR(x, from, to))) for (const l of s.lines) {
        const row = map.get(l.productId) || { name: l.name, qty: 0, revenue: 0, count: 0 };
        row.qty += num(l.baseQty); row.revenue += num(l.netFinal); row.count += 1;
        map.set(l.productId, row);
      }
      const rows = [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, num(limit, 25));
      return simpleReport('گزارش کالاهای پرفروش', `${f(from)} تا ${f(to)}`, [C.text('name', 'کالا', 220), C.num('qty', 'مقدار فروش (واحد پایه)'), C.num('count', 'تعداد ردیف'), C.money('revenue', 'فروش')], rows, { qty: sum(rows, (r) => r.qty), revenue: sum(rows, (r) => r.revenue) });
    },
  },
  'cash-flow': {
    group: 'مالی', label: 'گردش صندوق و بانک',
    build: ({ from, to }) => {
      const rows = funds().map((fd) => {
        const lines = journal().filter((j) => inRange(j.date, from, to)).flatMap((j) => j.lines).filter((l) => l.accountCode === fd.accountCode);
        return { name: fd.name, type: fd.type === 'bank' ? 'بانک' : 'صندوق', debit: sum(lines, (l) => l.debit), credit: sum(lines, (l) => l.credit), balance: fundBalance(fd.id) };
      });
      return simpleReport('گزارش گردش صندوق و بانک', `${f(from)} تا ${f(to)}`, [C.text('name', 'حساب', 180), C.text('type', 'نوع', 90), C.money('debit', 'واریز'), C.money('credit', 'برداشت'), C.money('balance', 'مانده')], rows,
        { debit: sum(rows, (r) => r.debit), credit: sum(rows, (r) => r.credit), balance: sum(rows, (r) => r.balance) });
    },
  },
  'bank-report': {
    group: 'مالی', label: 'گردش بانک',
    build: ({ from, to }) => {
      const bankCodes = funds().filter((f2) => f2.type === 'bank').map((f2) => f2.accountCode);
      const entries = journal().filter((j) => inRange(j.date, from, to));
      const rows = [];
      for (const j of entries) for (const l of j.lines) {
        if (!bankCodes.includes(l.accountCode)) continue;
        rows.push({ date: f(j.date), no: j.no, desc: l.desc || j.desc, account: funds().find((x) => x.accountCode === l.accountCode)?.name || l.accountCode, debit: num(l.debit), credit: num(l.credit) });
      }
      rows.sort((a, b) => (a.date < b.date ? -1 : 1));
      return simpleReport('گزارش گردش بانک', `${f(from)} تا ${f(to)}`, [C.date, C.text('no', 'سند'), C.text('account', 'حساب', 140), C.text('desc', 'شرح', 240), C.money('debit', 'واریز'), C.money('credit', 'برداشت')], rows,
        { debit: sum(rows, (r) => r.debit), credit: sum(rows, (r) => r.credit) });
    },
  },
  cheques: {
    group: 'مالی', label: 'گزارش چک‌ها',
    build: ({ from, to }) => {
      const rows = cheques().filter((c) => inRange(c.date, from, to)).map((c) => ({
        no: c.no, direction: c.direction === 'received' ? 'دریافتی' : 'پرداختی',
        party: c.partyType === 'customer' ? customer(c.partyId)?.name : supplier(c.partyId)?.name,
        bank: c.bankName, date: f(c.date), dueDate: f(c.dueDate), amount: num(c.amount),
        status: { held: 'نزد صندوق', deposited: 'در جریان وصول', cleared: 'وصول‌شده', returned: 'برگشتی', cancelled: 'ابطال‌شده' }[c.status] || c.status,
      })).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
      const active = rows.filter((r) => ['نزد صندوق', 'در جریان وصول'].includes(r.status));
      return simpleReport('گزارش چک‌ها', `${f(from)} تا ${f(to)} — در جریان: ${sum(active, (r) => r.amount).toLocaleString('fa-IR')} تومان`,
        [C.text('no', 'شماره چک', 110), C.text('direction', 'نوع', 90), C.text('party', 'طرف حساب', 180), C.text('bank', 'بانک', 110), C.text('dueDate', 'سررسید'), C.money('amount', 'مبلغ'), C.text('status', 'وضعیت', 100)], rows,
        { amount: sum(rows, (r) => r.amount) });
    },
  },
  'profit-loss': {
    group: 'مالی', label: 'سود و زیان',
    build: ({ from, to }) => {
      const pl = profitAndLoss(from, to);
      const rows = pl.rows.filter((r) => ['revenue', 'expense'].includes(r.type)).map((r) => ({
        code: r.code, name: r.name, debit: num(r.debit), credit: num(r.credit),
        balance: r.type === 'revenue' ? num(r.credit) - num(r.debit) : num(r.debit) - num(r.credit),
      })).sort((a, b) => a.code.localeCompare(b.code));
      return {
        ...simpleReport('گزارش سود و زیان', `${f(from)} تا ${f(to)}`, [C.text('code', 'کد', 70), C.text('name', 'عنوان حساب', 260), C.money('debit', 'بدهکار'), C.money('credit', 'بستانکار'), C.money('balance', 'مانده')], rows, { debit: sum(rows, (r) => r.debit), credit: sum(rows, (r) => r.credit) }),
        summary: [
          { label: 'درآمد فروش خالص', value: pl.revenue }, { label: 'بهای تمام‌شده کالای فروش‌رفته', value: pl.cogs },
          { label: 'سود ناخالص', value: pl.grossProfit }, { label: 'هزینه‌های عملیاتی', value: pl.expenses },
          { label: 'ضایعات و کسری', value: pl.waste }, { label: 'سود عملیاتی', value: pl.operatingProfit },
          { label: 'سود خالص', value: pl.netProfit }, { label: 'حاشیه سود ناخالص', value: pl.margin, percent: true },
        ],
      };
    },
  },
  'trial-balance': {
    group: 'مالی', label: 'تراز آزمایشی',
    build: ({ from, to }) => {
      const tb = trialBalance(from, to);
      return {
        ...simpleReport('تراز آزمایشی', `${f(from)} تا ${f(to)} — ${tb.balanced ? 'متوازن' : 'نامتوازن'}`,
          [C.text('code', 'کد حساب', 70), C.text('name', 'نام حساب', 280), C.money('debit', 'بدهکار'), C.money('credit', 'بستانکار')],
          tb.rows.map((r) => ({ code: r.code, name: r.name, debit: r.debit, credit: r.credit })), { debit: tb.totalDr, credit: tb.totalCr }),
        balanced: tb.balanced,
      };
    },
  },
  'balance-sheet': {
    group: 'مالی', label: 'ترازنامه',
    build: ({ to }) => {
      const bs = balanceSheet(to || todayISO());
      const rows = bs.rows.filter((r) => ['asset', 'liability', 'equity'].includes(r.type) && Math.abs(r.balance) > 0.5)
        .map((r) => ({ code: r.code, name: r.name, type: r.type === 'asset' ? 'دارایی' : r.type === 'liability' ? 'بدهی' : 'سرمایه', balance: Math.abs(r.balance) }))
        .sort((a, b) => a.code.localeCompare(b.code));
      return {
        ...simpleReport('ترازنامه', `تا تاریخ ${f(to || todayISO())}`, [C.text('code', 'کد', 70), C.text('name', 'عنوان', 280), C.text('type', 'گروه', 90), C.money('balance', 'مانده')], rows, {}),
        summary: [
          { label: 'جمع دارایی‌ها', value: bs.assets }, { label: 'جمع بدهی‌ها', value: bs.liabilities },
          { label: 'سرمایه', value: bs.equity }, { label: 'سود انباشته دوره', value: bs.profit },
          { label: 'حقوق صاحبان سهام', value: bs.equityTotal }, { label: 'اختلاف تراز', value: bs.diff },
        ],
      };
    },
  },
  'cash-flow-statement': {
    group: 'مالی', label: 'گردش نقدینگی',
    build: ({ from, to }) => {
      const cf = cashFlow(from, to);
      const rows = cf.balances.map((b) => ({ name: b.name, type: b.type === 'bank' ? 'بانک' : 'صندوق', balance: b.balance }));
      return {
        ...simpleReport('گزارش گردش نقدینگی', `${f(from)} تا ${f(to)} — ورود: ${cf.inflow.toLocaleString('fa-IR')} / خروج: ${cf.outflow.toLocaleString('fa-IR')}`,
          [C.text('name', 'حساب', 200), C.text('type', 'نوع', 100), C.money('balance', 'مانده')], rows, { balance: sum(rows, (r) => r.balance) }),
        summary: [{ label: 'جمع ورودی', value: cf.inflow }, { label: 'جمع خروجی', value: cf.outflow }, { label: 'خالص گردش', value: cf.net }],
      };
    },
  },
  expenses: {
    group: 'مالی', label: 'گزارش هزینه‌ها',
    build: ({ from, to, method, category }) => {
      const rows = expensesAll()
        .filter((e) => inR(e, from, to) && (!method || e.method === method) && (!category || e.category === category))
        .map((e) => ({ date: f(e.date), no: e.no, category: e.categoryName, title: e.title, method: e.method, amount: num(e.amount) }));
      const byCat = {};
      for (const r of rows) byCat[r.category] = (byCat[r.category] || 0) + r.amount;
      return {
        ...simpleReport('گزارش هزینه‌ها', `${f(from)} تا ${f(to)}`, [C.date, C.text('no', 'شماره'), C.text('category', 'دسته', 140), C.text('title', 'شرح', 240), C.money('amount', 'مبلغ')], rows, { amount: sum(rows, (r) => r.amount) }),
        breakdown: Object.entries(byCat).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
      };
    },
  },
  'seller-performance': {
    group: 'فروش', label: 'عملکرد فروشندگان',
    build: ({ from, to }) => {
      const map = new Map();
      for (const s of salesAll().filter((x) => inR(x, from, to))) {
        const key = s.user || 'نامشخص';
        const row = map.get(key) || { user: key, count: 0, revenue: 0, profit: 0, wholesale: 0, retail: 0 };
        row.count += 1; row.revenue += num(s.netAfterDiscount); row.profit += num(s.profit);
        row[s.type] = num(row[s.type]) + num(s.netAfterDiscount);
        map.set(key, row);
      }
      const rows = [...map.values()].sort((a, b) => b.revenue - a.revenue);
      return simpleReport('گزارش عملکرد فروشندگان', `${f(from)} تا ${f(to)}`, [C.text('user', 'فروشنده', 180), C.num('count', 'تعداد فاکتور'), C.money('wholesale', 'فروش عمده'), C.money('retail', 'فروش خرده'), C.money('revenue', 'جمع فروش'), C.money('profit', 'سود')], rows,
        { count: sum(rows, (r) => r.count), revenue: sum(rows, (r) => r.revenue), profit: sum(rows, (r) => r.profit) });
    },
  },
};

function salesByType(type, from, to, customerId = '') {
  const sales = salesAll()
    .filter((s) => s.type === type && inR(s, from, to) && (!customerId || s.customerId === customerId))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const map = new Map();
  for (const s of sales) for (const l of s.lines) {
    const row = map.get(l.productId) || { name: l.name, qty: 0, unit: 'واحد پایه', revenue: 0, profit: 0 };
    row.qty += num(l.baseQty); row.revenue += num(l.netFinal); row.profit += num(l.profit);
    map.set(l.productId, row);
  }
  const productsRows = [...map.values()].sort((a, b) => b.revenue - a.revenue);
  return {
    ...simpleReport(`گزارش فروش ${type === 'wholesale' ? 'عمده' : 'خرده'}`, `${f(from)} تا ${f(to)} — ${sales.length} فاکتور`,
      [C.date, C.text('no', 'شماره'), C.text('customerName', 'مشتری', 180), C.money('total', 'مبلغ'), C.money('profit', 'سود'), C.text('user', 'فروشنده', 110)],
      sales.map((s) => ({ date: f(s.date), no: s.no, customerName: s.customerName, total: num(s.total), profit: num(s.profit), user: s.user || '—' })),
      { total: sum(sales, (s) => s.total), profit: sum(sales, (s) => s.profit) }),
    extraTable: {
      title: 'فروش به تفکیک کالا', columns: [C.text('name', 'کالا', 220), C.num('qty', 'مقدار (واحد پایه)'), C.money('revenue', 'فروش'), C.money('profit', 'سود')],
      rows: productsRows, totals: { qty: sum(productsRows, (r) => r.qty), revenue: sum(productsRows, (r) => r.revenue), profit: sum(productsRows, (r) => r.profit) },
    },
  };
}

export function buildReport(key, params = {}) {
  const def = REPORTS[key];
  if (!def) throw new Error(`گزارش ${key} یافت نشد`);
  const range = params.from && params.to ? params : { from: jalaliMonthRange(todayISO()).from, to: todayISO() };
  return def.build({ ...range, ...params });
}

export { warrantyStatus, warehouses, stockIn, groupBy, pct };
