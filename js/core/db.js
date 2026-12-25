/* ============================================================
   CHAW COFFEE — لایه ذخیره‌سازی (Repository)
   IndexedDB + کش درون‌حافظه‌ای.
   همه منطق تجاری فقط از طریق این لایه می‌نویسد تا:
   ۱) هر عملیات یا کامل ثبت شود یا هیچ‌کدام (تراکنش چند-استور)
   ۲) نوشتن‌ها بلافاصله در حافظه و پایگاه‌داده هم‌گام شوند
   ============================================================ */

export const DB_NAME = 'chaw-coffee-db';
export const DB_VERSION = 1;

export const STORES = {
  meta: {},
  users: { indexes: { role: 'role' } },
  audit: { indexes: { at: 'at', entity: 'entity' } },
  categories: { indexes: { parentId: 'parentId', kind: 'kind' } },
  brands: {},
  products: { indexes: { categoryId: 'categoryId', kind: 'kind', barcode: 'barcode', code: 'code' } },
  warehouses: {},
  stockMoves: { indexes: { productId: 'productId', date: 'date', refId: 'refId', warehouseId: 'warehouseId' } },
  batches: { indexes: { productId: 'productId', expiryDate: 'expiryDate' } },
  costLayers: { indexes: { productId: 'productId' } },
  customers: { indexes: { phone: 'phone', type: 'type', level: 'level' } },
  suppliers: {},
  purchases: { indexes: { date: 'date', supplierId: 'supplierId', status: 'status' } },
  purchaseReturns: { indexes: { date: 'date', purchaseId: 'purchaseId' } },
  sales: { indexes: { date: 'date', customerId: 'customerId', type: 'type', status: 'status' } },
  salesReturns: { indexes: { date: 'date', saleId: 'saleId' } },
  proformas: { indexes: { date: 'date', status: 'status' } },
  payments: { indexes: { date: 'date', partyId: 'partyId', direction: 'direction' } },
  cheques: { indexes: { dueDate: 'dueDate', status: 'status', direction: 'direction' } },
  expenses: { indexes: { date: 'date', category: 'category' } },
  incomes: { indexes: { date: 'date' } },
  funds: {},
  accounts: { indexes: { parentCode: 'parentCode' } },
  journal: { indexes: { date: 'date', refId: 'refId', refType: 'refType' } },
  equipmentUnits: { indexes: { status: 'status', productId: 'productId', serial: 'serial' } },
  serviceTickets: { indexes: { date: 'date', status: 'status', customerId: 'customerId' } },
  transfers: { indexes: { date: 'date' } },
  counts: { indexes: { date: 'date' } },
  contacts: { indexes: { customerId: 'customerId' } },
};

export const STORE_NAMES = Object.keys(STORES);

let _dbP = null;
let _demoMode = false;
const DEMO_MARKABLE = new Set(['products','categories','brands','stockMoves','batches','costLayers','customers','suppliers','purchases','purchaseReturns','sales','salesReturns','proformas','payments','cheques','expenses','incomes','journal','equipmentUnits','serviceTickets','transfers','counts','contacts']);

export function setDemoMode(v) { _demoMode = !!v; }
export function isDemoMode() { return _demoMode; }
export function demoTouch(store, rec) {
  if (_demoMode && DEMO_MARKABLE.has(store)) return { ...rec, isDemo: true };
  return rec;
}
const cache = new Map();
let _loaded = false;

export function idbAvailable() {
  return typeof indexedDB !== 'undefined';
}

export function openDB() {
  if (_dbP) return _dbP;
  if (!idbAvailable()) return Promise.reject(new Error('IndexedDB در این محیط پشتیبانی نمی‌شود'));
  _dbP = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      for (const [name, def] of Object.entries(STORES)) {
        let os;
        if (!db.objectStoreNames.contains(name)) os = db.createObjectStore(name, { keyPath: 'id' });
        else os = e.target.transaction.objectStore(name);
        for (const [idx, path] of Object.entries(def.indexes || {})) {
          if (!os.indexNames.contains(idx)) os.createIndex(idx, path, { unique: false });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('باز کردن پایگاه داده ناموفق بود'));
    req.onblocked = () => reject(new Error('پایگاه داده در حال استفاده است؛ تب‌های دیگر برنامه را ببندید.'));
  });
  return _dbP;
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('تراکنش لغو شد'));
  });
}

/** بارگذاری همه داده‌ها در حافظه */
export async function loadAll() {
  const db = await openDB();
  for (const name of STORE_NAMES) {
    const rows = await reqP(db.transaction(name, 'readonly').objectStore(name).getAll());
    cache.set(name, rows);
  }
  _loaded = true;
  return true;
}

export function isLoaded() {
  return _loaded;
}

/** همه رکوردهای یک استور (کپی سبک از کش) */
export function all(store) {
  return cache.get(store) || [];
}

export function get(store, id) {
  return all(store).find((r) => r.id === id) || null;
}

export function where(store, pred) {
  return all(store).filter(pred);
}

export async function put(store, record) {
  const rec = demoTouch(store, { ...record });
  if (!rec.id) throw new Error('رکورد بدون شناسه قابل ذخیره نیست');
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(rec);
  await txDone(tx);
  const list = all(store).slice();
  const i = list.findIndex((x) => x.id === rec.id);
  if (i >= 0) list[i] = rec;
  else list.push(rec);
  cache.set(store, list);
  return rec;
}

export async function putMany(store, records) {
  const recs = records.map((r) => demoTouch(store, { ...r }));
  for (const r of recs) if (!r.id) throw new Error('رکورد بدون شناسه قابل ذخیره نیست');
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const r of recs) os.put(r);
  await txDone(tx);
  const map = new Map(all(store).map((r) => [r.id, r]));
  for (const r of recs) map.set(r.id, r);
  cache.set(store, [...map.values()]);
  return recs;
}

export async function remove(store, id) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  await txDone(tx);
  cache.set(store, all(store).filter((r) => r.id !== id));
}

/**
 * نوشتن اتمیک چند-استور
 * @param {{store:string, records:object[]}[]} upserts
 * @param {{store:string, ids:string[]}[]} deletes
 */
export async function bulk(upserts = [], deletes = []) {
  const db = await openDB();
  const names = [...new Set([...upserts.map((u) => u.store), ...deletes.map((d) => d.store)])];
  const tx = db.transaction(names, 'readwrite');
  for (const u of upserts) {
    const os = tx.objectStore(u.store);
    for (const r of u.records) {
      if (!r.id) throw new Error('رکورد بدون شناسه قابل ذخیره نیست');
      os.put({ ...r });
    }
  }
  for (const d of deletes) {
    const os = tx.objectStore(d.store);
    for (const id of d.ids) os.delete(id);
  }
  await txDone(tx);
  for (const u of upserts) {
    const map = new Map(all(u.store).map((r) => [r.id, r]));
    for (const r of u.records) map.set(r.id, r);
    cache.set(u.store, [...map.values()]);
  }
  for (const d of deletes) {
    const set = new Set(d.ids);
    cache.set(d.store, all(d.store).filter((r) => !set.has(r.id)));
  }
}

/** جایگزینی کامل یک استور (برای بازیابی پشتیبان/حذف داده نمونه) */
export async function replaceStore(store, records) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  os.clear();
  for (const r of records) os.put({ ...r });
  await txDone(tx);
  cache.set(store, records.map((r) => ({ ...r })));
}

export async function clearStore(store) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  await txDone(tx);
  cache.set(store, []);
}

/** وضعیت حجم داده‌ها (برای صفحه پشتیبان‌گیری) */
export function stats() {
  return Object.fromEntries(STORE_NAMES.map((s) => [s, all(s).length]));
}

export function totalRecords() {
  return STORE_NAMES.reduce((n, s) => n + all(s).length, 0);
}

/** صادرات کل داده‌ها */
export function exportAll() {
  const data = {};
  for (const s of STORE_NAMES) data[s] = all(s);
  return data;
}

/** حذف کامل پایگاه‌داده (بازنشانی سخت) */
export async function destroyDB() {
  if (_dbP) {
    try { const db = await _dbP; db.close(); } catch { /* ignore */ }
  }
  _dbP = null;
  cache.clear();
  _loaded = false;
  await new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

export const repo = { all, get, where, put, putMany, remove, bulk, replaceStore, clearStore, loadAll, exportAll, stats, totalRecords };

/* ============================================================
   تراکنش منطقی روی کش حافظه:
   begin → stagePut/stageRemove (فقط حافظه) → commit (یک تراکنش IDB)
   در صورت خطا rollback کش را دقیقاً به قبل برمی‌گرداند.
   ============================================================ */
let _tx = null;

export function beginTx(stores) {
  if (_tx) { _tx.depth += 1; return; }
  const snap = new Map();
  for (const s of stores) snap.set(s, all(s).map((r) => ({ ...r })));
  _tx = { depth: 1, snap, dirty: new Map(), removed: new Map() };
}

export function stagePut(store, record) {
  if (!_tx) throw new Error('تراکنش باز نیست');
  const rec = demoTouch(store, { ...record });
  if (!rec.id) throw new Error('رکورد بدون شناسه قابل ذخیره نیست');
  const list = all(store).slice();
  const i = list.findIndex((x) => x.id === rec.id);
  if (i >= 0) list[i] = rec; else list.push(rec);
  cache.set(store, list);
  const d = _tx.dirty.get(store) || new Map();
  d.set(rec.id, rec);
  _tx.dirty.set(store, d);
  const rm = _tx.removed.get(store);
  if (rm) rm.delete(rec.id);
}

export function stagePutMany(store, records) {
  for (const r of records) stagePut(store, r);
}

export function stageRemove(store, id) {
  if (!_tx) throw new Error('تراکنش باز نیست');
  cache.set(store, all(store).filter((r) => r.id !== id));
  const rm = _tx.removed.get(store) || new Set();
  rm.add(id);
  _tx.removed.set(store, rm);
  const d = _tx.dirty.get(store);
  if (d) d.delete(id);
}

/** نوشتن همه تغییرات staged در یک تراکنش IndexedDB */
export async function commitTx() {
  if (!_tx) return;
  if (_tx.depth > 1) { _tx.depth -= 1; return; }
  const upserts = [..._tx.dirty.entries()].map(([store, m]) => ({ store, records: [...m.values()] })).filter((u) => u.records.length);
  const deletes = [..._tx.removed.entries()].map(([store, set]) => ({ store, ids: [...set] })).filter((d) => d.ids.length);
  _tx = null;
  if (upserts.length || deletes.length) await bulk(upserts, deletes);
}

export function rollbackTx() {
  if (!_tx) return;
  if (_tx.depth > 1) { _tx.depth -= 1; return; }
  for (const [store, rows] of _tx.snap) cache.set(store, rows);
  _tx = null;
}

/** اجرای اتمیک یک عملیات چند-استوری */
export async function withTx(stores, fn) {
  beginTx(stores);
  try {
    const res = await fn();
    await commitTx();
    return res;
  } catch (err) {
    rollbackTx();
    throw err;
  }
}

export function inTx() {
  return !!_tx;
}
