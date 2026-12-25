/* ============================================================
   CHAW COFFEE — کالا، دسته‌بندی، برند، واحد، بسته‌بندی و قیمت‌گذاری
   ============================================================ */

import { repo, stagePut, withTx, all } from '../core/db.js';
import { uid, num, toman, assert, nowStamp, todayISO, normalize, round2 } from '../core/utils.js';
import { CODES } from '../core/accounts.js';
import { logAction } from './settings.js';
import { receiveStock, stockIn, product as getProduct, inventoryValue } from './inventory.js';
import { postJournal } from './accounting.js';

export const PRODUCT_KINDS = [
  { key: 'coffee', label: 'قهوه', group: 'محصولات قهوه' },
  { key: 'consumable', label: 'مصرفی', group: 'محصولات مصرفی' },
  { key: 'equipment', label: 'تجهیزات', group: 'تجهیزات صنعتی' },
  { key: 'part', label: 'قطعه یدکی', group: 'قطعات و لوازم' },
  { key: 'packaging', label: 'ملزومات بسته‌بندی', group: 'بسته‌بندی' },
];
export const kindLabel = (k) => PRODUCT_KINDS.find((x) => x.key === k)?.label || k || '—';

export const DEFAULT_UNITS = [
  { name: 'کیلوگرم', factor: 1000, base: 'گرم' },
  { name: 'گرم', factor: 1, base: 'گرم' },
  { name: 'نیم‌کیلو', factor: 500, base: 'گرم' },
  { name: 'ربع‌کیلو', factor: 250, base: 'گرم' },
  { name: 'بسته', factor: 1, base: 'بسته' },
  { name: 'کارتن', factor: 12, base: 'بسته' },
  { name: 'عدد', factor: 1, base: 'عدد' },
  { name: 'دستگاه', factor: 1, base: 'عدد' },
  { name: 'ست', factor: 1, base: 'عدد' },
  { name: 'جعبه', factor: 1, base: 'عدد' },
];

export function categories() { return repo.all('categories'); }
export function brands() { return repo.all('brands'); }
export function products() { return repo.all('products'); }
export function warehouses() { return repo.all('warehouses'); }
export function categoryName(id) { return repo.get('categories', id)?.name || 'بدون دسته'; }
export function brandName(id) { return repo.get('brands', id)?.name || ''; }
export function warehouseName(id) { return repo.get('warehouses', id)?.name || '—'; }
export function activeProducts() { return products().filter((p) => p.active !== false); }

export async function saveCategory(data) {
  return withTx(['categories'], async () => {
    const rec = {
      id: data.id || uid('cat'),
      name: String(data.name || '').trim(),
      parentId: data.parentId || '',
      kind: data.kind || 'coffee',
      sort: num(data.sort, 0),
      note: data.note || '',
    };
    assert(rec.name, 'نام دسته‌بندی الزامی است');
    stagePut('categories', rec);
    return rec;
  });
}

export async function deleteCategory(id) {
  const used = products().filter((p) => p.categoryId === id);
  assert(used.length === 0, `این دسته‌بندی برای ${used.length} کالا استفاده شده و قابل حذف نیست`);
  const children = categories().filter((c) => c.parentId === id);
  assert(children.length === 0, 'ابتدا زیردسته‌ها را حذف یا منتقل کنید');
  return withTx(['categories'], async () => {
    const c = repo.get('categories', id);
    assert(c, 'دسته‌بندی یافت نشد');
    stagePut('categories', { ...c, deleted: true, active: false });
    return true;
  });
}

export async function saveBrand(data) {
  return withTx(['brands'], async () => {
    const rec = { id: data.id || uid('brd'), name: String(data.name || '').trim(), country: data.country || '', note: data.note || '' };
    assert(rec.name, 'نام برند الزامی است');
    stagePut('brands', rec);
    return rec;
  });
}

export async function deleteBrand(id) {
  const used = products().filter((p) => p.brandId === id);
  assert(used.length === 0, `این برند برای ${used.length} کالا استفاده شده است`);
  return withTx(['brands'], async () => {
    const b = repo.get('brands', id);
    assert(b, 'برند یافت نشد');
    stagePut('brands', { ...b, deleted: true });
    return true;
  });
}

function normalizeUnits(list, baseUnit) {
  const out = (list || [])
    .filter((u) => u && u.name)
    .map((u) => ({ name: String(u.name).trim(), factor: num(u.factor, 1), sale: u.sale !== false }))
    .filter((u) => u.name !== baseUnit && u.factor > 0);
  return out;
}
function normalizePackages(list) {
  return (list || [])
    .filter((p) => p && p.name)
    .map((p) => ({
      name: String(p.name).trim(),
      baseQty: num(p.baseQty, 0),
      cost: toman(p.cost),
      price: toman(p.price),
      barcode: p.barcode || '',
    }))
    .filter((p) => p.baseQty > 0);
}
function normalizeBreaks(list) {
  return (list || [])
    .filter((b) => num(b.minQty) > 0)
    .map((b) => ({ minQty: num(b.minQty), price: toman(b.price), percent: num(b.percent, 0), label: b.label || '' }))
    .sort((a, b) => a.minQty - b.minQty);
}

export async function saveProduct(data) {
  let saved;
  await withTx(['products', 'costLayers', 'stockMoves', 'batches', 'journal'], async () => {
    const existing = data.id ? getProduct(data.id) : null;
    if (data.id) assert(existing, 'کالا یافت نشد');
    const kind = data.kind || existing?.kind || 'coffee';
    const baseUnit = String(data.baseUnit || existing?.baseUnit || (kind === 'equipment' || kind === 'part' ? 'عدد' : 'گرم')).trim();
    const rec = {
      id: data.id || uid('prd'),
      name: String(data.name || '').trim(),
      code: String(data.code || existing?.code || '').trim(),
      barcode: String(data.barcode || '').trim(),
      brandId: data.brandId || '',
      categoryId: data.categoryId || '',
      kind,
      description: data.description || '',
      image: data.image || '',
      baseUnit,
      units: normalizeUnits(data.units ?? existing?.units, baseUnit),
      packages: normalizePackages(data.packages ?? existing?.packages),
      purchasePrice: toman(data.purchasePrice ?? existing?.purchasePrice),
      priceRetail: toman(data.priceRetail ?? existing?.priceRetail),
      priceWholesale: toman(data.priceWholesale ?? existing?.priceWholesale),
      priceColleague: toman(data.priceColleague ?? existing?.priceColleague),
      priceAgency: toman(data.priceAgency ?? existing?.priceAgency),
      priceSpecial: toman(data.priceSpecial ?? existing?.priceSpecial),
      breaks: normalizeBreaks(data.breaks ?? existing?.breaks),
      minStock: num(data.minStock ?? existing?.minStock, 0),
      reorderPoint: num(data.reorderPoint ?? existing?.reorderPoint, 0),
      storageLocation: data.storageLocation || existing?.storageLocation || '',
      active: data.active !== false,
      coffee: kind === 'coffee' ? {
        origin: data.coffee?.origin || '', region: data.coffee?.region || '', beanType: data.coffee?.beanType || '',
        arabicaPct: num(data.coffee?.arabicaPct, 0), robustaPct: num(data.coffee?.robustaPct, 0),
        roastLevel: data.coffee?.roastLevel || '', roastDate: data.coffee?.roastDate || '',
        prodDate: data.coffee?.prodDate || '', expiryDate: data.coffee?.expiryDate || '',
        batchNo: data.coffee?.batchNo || '', packWeight: num(data.coffee?.packWeight, 0),
        packType: data.coffee?.packType || '', grind: data.coffee?.grind || '', flavor: data.coffee?.flavor || '',
      } : (existing?.coffee || null),
      equipment: kind === 'equipment' ? {
        model: data.equipment?.model || '', country: data.equipment?.country || '',
        warrantyMonths: num(data.equipment?.warrantyMonths, 12), power: data.equipment?.power || '',
      } : (existing?.equipment || null),
      avgCost: existing?.avgCost ?? toman(data.purchasePrice),
      stock: existing?.stock ?? 0,
      stocks: existing?.stocks || {},
      createdAt: existing?.createdAt || nowStamp(),
      updatedAt: nowStamp(),
      isDemo: data.isDemo ?? existing?.isDemo ?? false,
    };
    assert(rec.name, 'نام کالا الزامی است');
    if (rec.barcode) {
      const dup = products().find((p) => p.barcode === rec.barcode && p.id !== rec.id);
      assert(!dup, `بارکد ${rec.barcode} برای کالای «${dup?.name}» ثبت شده است`);
    }
    if (!rec.code) rec.code = `P-${String(products().length + 1001)}`;
    const dupCode = products().find((p) => p.code === rec.code && p.id !== rec.id);
    assert(!dupCode, `کد کالا ${rec.code} تکراری است`);
    assert(rec.priceRetail >= 0, 'قیمت خرده نمی‌تواند منفی باشد');
    stagePut('products', rec);

    // موجودی اولیه
    const openingQty = num(data.openingQty, 0);
    if (openingQty > 0 && !existing) {
      const wh = data.openingWarehouseId || 'wh_pack';
      const unitCost = toman(data.purchasePrice || data.avgCost);
      await receiveStock({
        productId: rec.id, warehouseId: wh, qtyBase: openingQty, unitCost, date: todayISO(),
        refType: 'opening', refId: rec.id, note: 'موجودی اولیه کالا',
        batch: rec.kind === 'coffee' ? { batchNo: rec.coffee?.batchNo || 'OPENING', roastDate: rec.coffee?.roastDate, expiryDate: rec.coffee?.expiryDate } : null,
      });
      const value = Math.round(openingQty * unitCost);
      if (value > 0) {
        await postJournal({
          date: todayISO(), desc: `موجودی اولیه کالا — ${rec.name}`, refType: 'opening', refId: rec.id,
          lines: [
            { accountCode: CODES.inventory, debit: value, desc: `موجودی اولیه ${rec.name}` },
            { accountCode: CODES.retainedOpening, credit: value, desc: 'مانده افتتاحیه' },
          ],
        });
      }
    }
    saved = repo.get('products', rec.id);
    await logAction(existing ? 'product-update' : 'product-create', 'product', rec.id, rec.name);
  });
  return saved;
}

export async function deleteProduct(id) {
  const used = repo.all('stockMoves').some((m) => m.productId === id && m.refType !== 'opening')
    || repo.all('sales').some((s) => s.lines?.some((l) => l.productId === id))
    || repo.all('purchases').some((s) => s.lines?.some((l) => l.productId === id));
  assert(!used, 'این کالا در اسناد خرید/فروش استفاده شده و قابل حذف نیست؛ می‌توانید آن را غیرفعال کنید');
  return withTx(['products'], async () => {
    const p = getProduct(id);
    assert(p, 'کالا یافت نشد');
    stagePut('products', { ...p, active: false, deleted: true });
    return true;
  });
}

export async function setProductActive(id, active) {
  return withTx(['products'], async () => {
    const p = getProduct(id);
    assert(p, 'کالا یافت نشد');
    stagePut('products', { ...p, active: !!active });
    return repo.get('products', id);
  });
}

/** جست‌وجوی کالا (نام/کد/بارکد/برند) */
export function searchProducts(q, opts = {}) {
  const nq = normalize(q);
  return activeProducts()
    .filter((p) => !opts.kind || p.kind === opts.kind)
    .filter((p) => {
      if (!nq) return true;
      return normalize(p.name).includes(nq) || normalize(p.code).includes(nq)
        || normalize(p.barcode).includes(nq) || normalize(brandName(p.brandId)).includes(nq)
        || normalize(categoryName(p.categoryId)).includes(nq);
    })
    .slice(0, opts.limit || 200);
}

export function findByBarcode(code) {
  const c = String(code || '').trim();
  if (!c) return null;
  return products().find((p) => p.barcode === c || p.code === c
    || (p.packages || []).some((pk) => pk.barcode === c)) || null;
}

/** حفظ انبارها */
export async function saveWarehouse(data) {
  return withTx(['warehouses'], async () => {
    const rec = { id: data.id || uid('wh'), name: String(data.name || '').trim(), kind: data.kind || 'packed', active: data.active !== false, note: data.note || '' };
    assert(rec.name, 'نام انبار الزامی است');
    stagePut('warehouses', rec);
    return rec;
  });
}

export function stockByWarehouse(productId) {
  const p = getProduct(productId);
  if (!p) return [];
  return warehouses().map((w) => ({ warehouseId: w.id, name: w.name, qty: num((p.stocks || {})[w.id], 0) }));
}

export function catalogStats() {
  const ps = products();
  return {
    count: ps.length,
    active: ps.filter((p) => p.active !== false).length,
    coffee: ps.filter((p) => p.kind === 'coffee').length,
    consumables: ps.filter((p) => p.kind === 'consumable').length,
    equipment: ps.filter((p) => p.kind === 'equipment').length,
    parts: ps.filter((p) => p.kind === 'part').length,
    inventoryValue: inventoryValue(),
    coffeeValue: inventoryValue({ kind: 'coffee' }),
    equipmentValue: inventoryValue({ kind: 'equipment' }),
    outOfStock: ps.filter((p) => num(p.stock) <= 0 && p.active !== false).length,
  };
}

export { all };
