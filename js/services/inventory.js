/* ============================================================
   CHAW COFFEE — موتور انبار و بهای تمام‌شده
   - موجودی بر پایه گردش واقعی ورود/خروج (stockMoves) و لایه‌های بهای تمام‌شده
   - روش‌های بها: میانگین موزون متحرک (WAVG) و FIFO
   - بچ قهوه با تاریخ رست/انقضا و خروج به ترتیب نزدیک‌ترین انقضا (FEFO)
   - تبدیل واحد و بسته‌بندی: همه محاسبات روی «واحد پایه» انجام می‌شود
   ============================================================ */

import { repo, stagePut, stageRemove, inTx } from '../core/db.js';
import { uid, num, round2, BizError, assert, todayISO, nowStamp } from '../core/utils.js';

/* ---------------- خواندن ---------------- */

export function products() { return repo.all('products'); }
export function product(id) { return repo.get('products', id); }
export function layers(productId, warehouseId) {
  return repo.all('costLayers').filter((l) => l.productId === productId && (!warehouseId || l.warehouseId === warehouseId) && num(l.remaining) > 0);
}
export function batchesOf(productId) {
  return repo.all('batches').filter((b) => b.productId === productId);
}

/** موجودی یک کالا در یک انبار (واحد پایه) */
export function stockIn(productId, warehouseId) {
  const p = product(productId);
  if (!p) return 0;
  if (warehouseId) return num((p.stocks || {})[warehouseId], 0);
  return num(p.stock, 0);
}

export function totalStock(productId) {
  return stockIn(productId, null);
}

export function productValue(p) {
  return num(p.stock, 0) * num(p.avgCost, 0);
}

/** ارزش کل موجودی انبار (با فیلتر اختیاری دسته/نوع) */
export function inventoryValue(filter = {}) {
  return products()
    .filter((p) => (!filter.kind || p.kind === filter.kind) && (!filter.categoryId || p.categoryId === filter.categoryId))
    .reduce((s, p) => s + productValue(p), 0);
}

/* ---------------- ابزار داخلی ---------------- */

function updateProductStock(p, warehouseId, delta) {
  const stocks = { ...(p.stocks || {}) };
  stocks[warehouseId] = round2(num(stocks[warehouseId], 0) + delta);
  const stock = Object.values(stocks).reduce((s, v) => s + num(v, 0), 0);
  return { ...p, stocks, stock: round2(stock) };
}

/**
 * ورود کالا (خرید، برگشت از فروش، موجودی اولیه، اصلاح اضافه)
 */
export async function receiveStock(opts) {
  const {
    productId, warehouseId, qtyBase, unitCost, date = todayISO(), refType = 'manual', refId = '',
    note = '', batch = null, layerUnitCost,
  } = opts;
  const p = product(productId);
  assert(p, 'کالای موردنظر یافت نشد');
  assert(num(qtyBase) > 0, 'مقدار ورود باید بیشتر از صفر باشد');
  assert(warehouseId, 'انبار مقصد را انتخاب کنید');
  const qty = round2(num(qtyBase));
  const cost = num(unitCost, 0) < 0 ? 0 : num(unitCost, 0);
  const value = Math.round(qty * cost);

  const oldQty = num(p.stock, 0);
  const oldValue = oldQty > 0 ? oldQty * num(p.avgCost, 0) : 0;
  const newQty = oldQty + qty;
  const avg = newQty > 0 ? (oldValue + value) / newQty : cost;

  let batchRec = null;
  if (batch && (batch.batchNo || batch.expiryDate || batch.roastDate)) {
    const existing = repo.all('batches').find((b) => b.productId === productId && b.warehouseId === warehouseId && b.batchNo === (batch.batchNo || ''));
    if (existing) {
      batchRec = {
        ...existing, qtyBase: round2(num(existing.qtyBase) + qty), unitCost: cost,
        roastDate: batch.roastDate || existing.roastDate, expiryDate: batch.expiryDate || existing.expiryDate,
      };
    } else {
      batchRec = {
        id: uid('bat'), productId, warehouseId, batchNo: batch.batchNo || `B-${date.replaceAll('-', '')}`,
        roastDate: batch.roastDate || '', prodDate: batch.prodDate || '', expiryDate: batch.expiryDate || '',
        qtyBase: qty, unitCost: cost, refType, refId, date,
      };
    }
    if (inTx()) stagePut('batches', batchRec);
    else await repo.put('batches', batchRec);
  }

  const layer = {
    id: uid('lay'), productId, warehouseId, qty, remaining: qty,
    unitCost: layerUnitCost != null ? num(layerUnitCost) : cost,
    date, refType, refId, batchId: batchRec?.id || '', batchNo: batchRec?.batchNo || batch?.batchNo || '',
    expiryDate: batchRec?.expiryDate || batch?.expiryDate || '',
  };

  const move = {
    id: uid('mv'), date, ts: nowStamp(), productId, warehouseId, type: 'in',
    qtyBase: qty, unitCost: layer.unitCost, value, refType, refId, note, batchNo: layer.batchNo,
  };

  const next = { ...updateProductStock(p, warehouseId, qty), avgCost: Math.round(avg), lastPurchaseCost: cost };
  if (inTx()) {
    stagePut('costLayers', layer);
    stagePut('stockMoves', move);
    stagePut('products', next);
  } else {
    await repo.put('costLayers', layer);
    await repo.put('stockMoves', move);
    await repo.put('products', next);
  }
  return { move, layer, batch: batchRec, product: next };
}

/**
 * برنامه‌ریزی خروج (بدون تغییر داده) — برای پیش‌نمایش سود و ثبت اتمیک
 */
export function planIssue(productId, warehouseId, qtyBase) {
  const p = product(productId);
  assert(p, 'کالای موردنظر یافت نشد');
  const qty = round2(Math.abs(num(qtyBase)));
  assert(qty > 0, 'مقدار خروج باید بیشتر از صفر باشد');
  const list = layers(productId, warehouseId).sort((a, b) => {
    const ea = a.expiryDate || a.date;
    const eb = b.expiryDate || b.date;
    if (ea !== eb) return ea < eb ? -1 : 1;
    return String(a.id) < String(b.id) ? -1 : 1;
  });
  const available = round2(list.reduce((s, l) => s + num(l.remaining), 0));
  const settings = repo.get('meta', 'app') || {};
  const method = settings.costMethod || 'WAVG';
  const allocations = [];
  let left = qty;
  let cost = 0;
  for (const l of list) {
    if (left <= 1e-9) break;
    const take = Math.min(num(l.remaining), left);
    const unit = method === 'FIFO' ? num(l.unitCost) : num(p.avgCost, num(l.unitCost));
    allocations.push({ layerId: l.id, qty: round2(take), unitCost: unit, value: Math.round(take * unit) });
    cost += take * unit;
    left = round2(left - take);
  }
  const shortage = left > 1e-9 ? round2(left) : 0;
  if (shortage > 0) {
    const unit = num(p.avgCost) || num(list[list.length - 1]?.unitCost) || 0;
    allocations.push({ layerId: null, qty: shortage, unitCost: unit, value: Math.round(shortage * unit), negative: true });
    cost += shortage * unit;
  }
  return {
    product: p, qty, available, shortage, allocations,
    cost: Math.round(cost), unitCost: qty > 0 ? Math.round(cost / qty) : 0, method,
    negativeAllowed: !!settings.allowNegativeStock,
  };
}

/**
 * اعمال خروج از انبار با بهای تمام‌شده واقعی
 */
export async function issueStock(opts) {
  const {
    productId, warehouseId, qtyBase, date = todayISO(), refType = 'manual', refId = '',
    note = '', type = 'out', allowNegative,
  } = opts;
  const plan = planIssue(productId, warehouseId, qtyBase);
  const settings = repo.get('meta', 'app') || {};
  const canGoNegative = allowNegative ?? !!settings.allowNegativeStock;
  if (plan.shortage > 0 && !canGoNegative) {
    throw new BizError(`موجودی «${plan.product.name}» کافی نیست (موجودی: ${plan.available}، درخواست: ${plan.qty} واحد پایه)`);
  }
  const p = plan.product;
  const qty = plan.qty;

  // کاهش لایه‌های بهای تمام‌شده
  const touched = new Map();
  const allLayers = layers(productId, warehouseId);
  for (const l of allLayers) touched.set(l.id, { ...l });
  for (const a of plan.allocations) {
    if (!a.layerId) continue;
    const l = touched.get(a.layerId);
    if (!l) continue;
    touched.set(l.id, { ...l, remaining: round2(num(l.remaining) - a.qty) });
  }
  const consumed = round2(qty - plan.shortage);
  const remainingQty = round2(allLayers.reduce((s, l) => s + num(l.remaining), 0) - consumed);

  // در روش میانگین موزون، ارزش لایه‌های باقی‌مانده باید معادل موجودی × میانگین باشد
  if (plan.method === 'WAVG' && remainingQty > 0) {
    const avg = num(p.avgCost);
    const rem = [...touched.values()].filter((l) => num(l.remaining) > 0);
    const remValue = rem.reduce((s, l) => s + num(l.remaining) * num(l.unitCost), 0);
    const target = remainingQty * avg;
    if (remValue > 0 && target > 0) {
      const factor = target / remValue;
      for (const l of rem) touched.set(l.id, { ...l, unitCost: num(l.unitCost) * factor });
    }
  }

  const move = {
    id: uid('mv'), date, ts: nowStamp(), productId, warehouseId, type,
    qtyBase: -qty, unitCost: plan.unitCost, value: -plan.cost, refType, refId, note,
    negative: plan.shortage > 0,
  };

  let next = updateProductStock(p, warehouseId, -qty);
  if (plan.method === 'FIFO') {
    const remain = [...touched.values()].filter((l) => num(l.remaining) > 0);
    const rq = remain.reduce((s, l) => s + num(l.remaining), 0);
    const rv = remain.reduce((s, l) => s + num(l.remaining) * num(l.unitCost), 0);
    next = { ...next, avgCost: rq > 0 ? Math.round(rv / rq) : num(p.avgCost, plan.unitCost) };
  }

  const negativeLayer = {
    id: uid('lay'), productId, warehouseId, qty: 0, remaining: -plan.shortage,
    unitCost: plan.unitCost, date, refType, refId, negative: true,
  };
  // کاهش بچ‌ها به ترتیب نزدیک‌ترین انقضا
  const batchUpdates = [];
  let left = qty;
  const bs = repo.all('batches')
    .filter((b) => b.productId === productId && b.warehouseId === warehouseId && num(b.qtyBase) > 0)
    .sort((a, b) => String(a.expiryDate || a.date).localeCompare(String(b.expiryDate || b.date)));
  for (const b of bs) {
    if (left <= 0) break;
    const take = Math.min(num(b.qtyBase), left);
    batchUpdates.push({ ...b, qtyBase: round2(num(b.qtyBase) - take) });
    left = round2(left - take);
  }

  if (inTx()) {
    for (const [id, l] of touched) {
      if (num(l.remaining) <= 1e-9) stageRemove('costLayers', id);
      else stagePut('costLayers', l);
    }
    if (plan.shortage > 0) stagePut('costLayers', negativeLayer);
    stagePut('stockMoves', move);
    stagePut('products', next);
    for (const b of batchUpdates) stagePut('batches', b);
  } else {
    for (const [id, l] of touched) {
      if (num(l.remaining) <= 1e-9) await repo.remove('costLayers', id);
      else await repo.put('costLayers', l);
    }
    if (plan.shortage > 0) await repo.put('costLayers', negativeLayer);
    await repo.put('stockMoves', move);
    await repo.put('products', next);
    for (const b of batchUpdates) await repo.put('batches', b);
  }
  return { ...plan, product: next, move };
}

/** انتقال بین انبارها (بهای تمام‌شده حفظ می‌شود) */
export async function transferStock(opts) {
  const { productId, qtyBase, fromWarehouseId, toWarehouseId, date = todayISO(), refId = '', note = '' } = opts;
  assert(fromWarehouseId && toWarehouseId && fromWarehouseId !== toWarehouseId, 'انبار مبدأ و مقصد باید متفاوت باشند');
  const avgBefore = num(product(productId)?.avgCost);
  const outRes = await issueStock({ productId, warehouseId: fromWarehouseId, qtyBase, date, refType: 'transfer', refId, note, type: 'transfer' });
  await receiveStock({ productId, warehouseId: toWarehouseId, qtyBase, unitCost: outRes.unitCost, date, refType: 'transfer', refId, note });
  // انتقال فقط جابه‌جایی است: میانگین بهای کالا نباید تغییر کند
  const p = product(productId);
  if (inTx() && p) stagePut('products', { ...p, avgCost: avgBefore });
  else if (p) await repo.put('products', { ...p, avgCost: avgBefore });
  return outRes;
}

/** اصلاح موجودی (انبارگردانی/اضافه/کسری) */
export async function adjustStock(opts) {
  const {
    productId, warehouseId, targetQty, date = todayISO(), refType = 'count', refId = '',
    note = '', reason = 'انبارگردانی',
  } = opts;
  const p = product(productId);
  assert(p, 'کالا یافت نشد');
  const current = stockIn(productId, warehouseId);
  const diff = round2(num(targetQty) - current);
  if (Math.abs(diff) < 1e-9) return { diff: 0, value: 0, product: p };
  if (diff > 0) {
    const res = await receiveStock({ productId, warehouseId, qtyBase: diff, unitCost: num(p.avgCost), date, refType, refId, note: note || reason });
    return { diff, value: res.move.value, product: res.product };
  }
  const res = await issueStock({ productId, warehouseId, qtyBase: -diff, date, refType, refId, note: note || reason, type: 'count', allowNegative: true });
  return { diff, value: -res.cost, product: res.product };
}

/** بازسازی موجودی از گردش انبار (ابزار سلامت داده) */
export async function rebuildStock({ commit = false } = {}) {
  const moves = repo.all('stockMoves');
  const productsAll = repo.all('products');
  const problems = [];
  for (const p of productsAll) {
    const pm = moves.filter((m) => m.productId === p.id);
    const byWh = {};
    for (const m of pm) byWh[m.warehouseId] = round2(num(byWh[m.warehouseId]) + num(m.qtyBase));
    const stock = round2(Object.values(byWh).reduce((s, v) => s + num(v, 0), 0));
    const layerQty = round2(repo.all('costLayers').filter((l) => l.productId === p.id).reduce((s, l) => s + num(l.remaining), 0));
    if (Math.abs(stock - num(p.stock)) > 0.01) {
      problems.push({ productId: p.id, name: p.name, kind: 'stock-mismatch', cached: num(p.stock), actual: stock });
      if (commit) await repo.put('products', { ...p, stocks: byWh, stock });
    }
    if (Math.abs(stock - layerQty) > 0.01) {
      problems.push({ productId: p.id, name: p.name, kind: 'layer-mismatch', moves: stock, layers: layerQty });
    }
  }
  return problems;
}

/** موجودی منفی‌ها */
export function negativeStockProducts() {
  return products().filter((p) => num(p.stock) < -0.001);
}

/** اقلام زیر نقطه سفارش / حداقل موجودی */
export function lowStockProducts() {
  return products().filter((p) => p.active !== false && (num(p.stock) <= num(p.reorderPoint, 0) || num(p.stock) <= num(p.minStock, 0)));
}

/** بچ‌های نزدیک/گذشته از انقضا */
export function expiringBatches(days = 30) {
  const today = todayISO();
  const out = [];
  for (const p of products()) {
    for (const b of batchesOf(p.id)) {
      if (num(b.qtyBase) <= 0 || !b.expiryDate) continue;
      const d = Math.round((new Date(b.expiryDate) - new Date(today)) / 86400000);
      if (d <= days) out.push({ ...b, daysLeft: d, product: p });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

/* ---------------- قیمت‌گذاری ---------------- */

export function unitFactor(product, unitName) {
  if (!unitName || unitName === product.baseUnit) return 1;
  const u = (product.units || []).find((x) => x.name === unitName);
  if (u) return num(u.factor, 1);
  const pk = (product.packages || []).find((x) => x.name === unitName);
  if (pk) return num(pk.baseQty, 1);
  return 1;
}

export function packageByUnit(product, unitName) {
  return (product.packages || []).find((x) => x.name === unitName) || null;
}

/** قیمت واحد بر اساس سطح مشتری و پله تعداد */
export function resolvePrice(product, { priceLevel = 'retail', qty = 0, unit = '' } = {}) {
  const factor = unitFactor(product, unit);
  const baseQty = round2(num(qty) * factor);
  const pkg = packageByUnit(product, unit);
  if (pkg && num(pkg.price) > 0) return { price: num(pkg.price), source: 'بسته‌بندی', factor, baseQty };
  const breaks = (product.breaks || []).filter((b) => num(b.minQty) > 0).sort((a, b) => num(a.minQty) - num(b.minQty));
  const byBreak = [...breaks].reverse().find((b) => baseQty >= num(b.minQty));
  if (byBreak) {
    if (num(byBreak.price) > 0) return { price: num(byBreak.price), source: `پله تعداد (${byBreak.minQty})`, factor, baseQty };
    if (num(byBreak.percent) > 0) {
      const levelPrice = num(levelPriceOf(product, priceLevel));
      return { price: Math.round(levelPrice * (1 - num(byBreak.percent) / 100)), source: `تخفیف پله‌ای ${byBreak.percent}٪`, factor, baseQty };
    }
  }
  return { price: num(levelPriceOf(product, priceLevel)), source: 'سطح قیمت', factor, baseQty };
}

export function levelPriceOf(product, level) {
  const map = {
    retail: product.priceRetail,
    wholesale: product.priceWholesale,
    colleague: product.priceColleague,
    agency: product.priceAgency,
    special: product.priceSpecial,
  };
  const v = map[level];
  return num(v) > 0 ? num(v) : num(product.priceRetail);
}

/** واحدهای قابل فروش کالا */
export function saleUnits(product) {
  const list = [{ name: product.baseUnit, factor: 1 }];
  for (const u of product.units || []) if (u.sale !== false && u.name !== product.baseUnit) list.push({ name: u.name, factor: num(u.factor, 1) });
  for (const pk of product.packages || []) list.push({ name: pk.name, factor: num(pk.baseQty, 1), package: true, cost: num(pk.cost, 0) });
  return list;
}
