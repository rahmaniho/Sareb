/* ============================================================
   CHAW COFFEE — پشتیبان‌گیری، بازیابی و کنترل سلامت داده
   ============================================================ */

import { repo, STORE_NAMES, replaceStore, destroyDB, exportAll } from '../core/db.js';
import { num, todayISO, nowStamp, uid } from '../core/utils.js';
import { getSettings, saveSettings, logAction } from './settings.js';
import { CODES } from '../core/accounts.js';

export const BACKUP_VERSION = 1;

async function sha256(text) {
  if (globalThis.crypto?.subtle) {
    const buf = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return '';
}

export async function exportBackup({ note = '' } = {}) {
  const data = exportAll();
  data.__meta = {
    app: 'CHAW COFFEE', version: BACKUP_VERSION, createdAt: new Date().toISOString(),
    today: todayISO(), stores: Object.fromEntries(STORE_NAMES.map((s) => [s, (data[s] || []).length])), note,
  };
  const checksum = await sha256(JSON.stringify(data));
  const payload = { ...data, __checksum: checksum };
  await repo.put('meta', { id: 'backup', lastAt: new Date().toISOString(), checksum, note });
  await logAction('backup-export', 'system', 'backup', `${checksum.slice(0, 12)}…`);
  return payload;
}

export function backupFileName() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `CHAW-COFFEE-BACKUP-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}

export async function validateBackup(payload) {
  const problems = [];
  if (!payload || typeof payload !== 'object') throw new Error('فایل پشتیبان معتبر نیست');
  const meta = payload.__meta;
  if (!meta || meta.app !== 'CHAW COFFEE') problems.push('این فایل، نسخه پشتیبان چاو کافی نیست');
  for (const s of STORE_NAMES) {
    if (payload[s] !== undefined && !Array.isArray(payload[s])) problems.push(`ساختار «${s}» نامعتبر است`);
  }
  let checksumOk = null;
  if (payload.__checksum) {
    const clone = { ...payload };
    delete clone.__checksum;
    const sum = await sha256(JSON.stringify(clone));
    checksumOk = sum === payload.__checksum;
    if (!checksumOk) problems.push('چک‌سام فایل پشتیبان مطابقت ندارد (فایل تغییر کرده یا ناقص است)');
  }
  const counts = Object.fromEntries(STORE_NAMES.map((s) => [s, (payload[s] || []).length]));
  return { ok: problems.length === 0, problems, counts, meta, checksumOk };
}

/** بازیابی: ابتدا وضعیت فعلی در نقطه بازگردانی نگه داشته می‌شود */
export async function restoreBackup(payload, { mode = 'replace', takeSnapshot = true, allowChecksumMismatch = false } = {}) {
  const validation = await validateBackup(payload);
  const blocking = validation.problems.filter((p) => !(allowChecksumMismatch && p.includes('چک‌سام')));
  if (blocking.length) throw new Error(blocking.join(' — '));
  if (takeSnapshot) {
    const current = exportAll();
    await repo.put('meta', { id: 'restorePoint', at: new Date().toISOString(), data: current });
  }
  if (mode === 'replace') {
    for (const store of STORE_NAMES) {
      if (payload[store] === undefined) continue;
      await replaceStore(store, payload[store]);
    }
  } else {
    for (const store of STORE_NAMES) {
      if (payload[store] === undefined) continue;
      const existing = repo.all(store);
      const ids = new Set(existing.map((r) => r.id));
      const toAdd = payload[store].filter((r) => r && r.id && !ids.has(r.id));
      if (toAdd.length) await repo.putMany(store, toAdd);
    }
  }
  await logAction('backup-restore', 'system', 'backup', `${mode} — ${validation.counts.sales} فاکتور`);
  return validation;
}

export async function rollbackToRestorePoint() {
  const rp = repo.get('meta', 'restorePoint');
  if (!rp?.data) throw new Error('نقطه بازگردانی موجود نیست');
  for (const store of STORE_NAMES) {
    if (rp.data[store] === undefined) continue;
    await replaceStore(store, rp.data[store]);
  }
  await logAction('backup-rollback', 'system', 'backup', rp.at);
  return rp.at;
}

/** پاک‌سازی کامل و شروع از صفر (با نقطه بازگردانی) */
export async function resetAllData({ keepSettings = true } = {}) {
  const current = exportAll();
  await repo.put('meta', { id: 'restorePoint', at: new Date().toISOString(), data: current });
  const keep = keepSettings ? current : {};
  for (const store of STORE_NAMES) {
    if (store === 'meta') continue;
    if (keepSettings && ['accounts', 'users', 'warehouses', 'funds'].includes(store) && keep[store]) {
      await replaceStore(store, keep[store]);
      continue;
    }
    await replaceStore(store, []);
  }
  if (!keepSettings) {
    await destroyDB();
    return true;
  }
  await logAction('data-reset', 'system', 'reset', 'پاک‌سازی داده‌ها');
  return true;
}

/* ---------------- کنترل سلامت داده ---------------- */

export async function integrityCheck() {
  const problems = [];
  const products = repo.all('products');
  const moves = repo.all('stockMoves');
  const layers = repo.all('costLayers');

  // ۱) توازن اسناد
  for (const j of repo.all('journal')) {
    const dr = j.lines.reduce((s, l) => s + num(l.debit), 0);
    const cr = j.lines.reduce((s, l) => s + num(l.credit), 0);
    if (dr !== cr) problems.push({ level: 'error', area: 'حسابداری', message: `سند ${j.no} نامتوازن است (${dr} / ${cr})` });
  }
  // ۲) موجودی کالا در برابر گردش انبار
  for (const p of products) {
    const wh = {};
    for (const m of moves.filter((x) => x.productId === p.id)) wh[m.warehouseId] = (wh[m.warehouseId] || 0) + num(m.qtyBase);
    const actual = Object.values(wh).reduce((a, b) => a + b, 0);
    if (Math.abs(actual - num(p.stock)) > 0.01) {
      problems.push({ level: 'error', area: 'انبار', message: `موجودی «${p.name}» با گردش انبار نمی‌خواند (ثبت‌شده: ${p.stock}، واقعی: ${actual})`, fix: { productId: p.id, stock: actual, stocks: wh } });
    }
    const layerQty = layers.filter((l) => l.productId === p.id).reduce((s, l) => s + num(l.remaining), 0);
    if (Math.abs(layerQty - actual) > 0.01) {
      problems.push({ level: 'warn', area: 'بهای تمام‌شده', message: `لایه‌های بهای «${p.name}» با موجودی هم‌خوان نیست (لایه: ${layerQty}، انبار: ${actual})` });
    }
  }
  // ۳) شماره‌های تکراری
  const dupSet = (store, field) => {
    const seen = new Map();
    for (const r of repo.all(store)) {
      const k = r[field];
      if (!k) continue;
      if (seen.has(k)) problems.push({ level: 'error', area: 'شماره‌گذاری', message: `شماره ${k} در ${store} تکراری است` });
      seen.set(k, r.id);
    }
  };
  dupSet('sales', 'no'); dupSet('purchases', 'no'); dupSet('journal', 'no'); dupSet('payments', 'no');
  // ۴) اسناد یتیم
  for (const s of repo.all('sales')) {
    if (!s.journalId) problems.push({ level: 'warn', area: 'حسابداری', message: `فروش ${s.no} سند حسابداری ندارد` });
    if (s.customerId && !repo.get('customers', s.customerId)) problems.push({ level: 'error', area: 'مشتریان', message: `فاکتور ${s.no} به مشتری حذف‌شده وصل است` });
  }
  // ۵) تکراری‌های منطقی (فاکتور یکسان در همان ثانیه)
  const sig = new Map();
  for (const s of repo.all('sales')) {
    const k = `${s.date}|${s.customerId}|${s.total}|${s.createdAt}`;
    if (sig.has(k)) problems.push({ level: 'warn', area: 'تکرار', message: `احتمال فاکتور تکراری ${s.no} و ${sig.get(k)}` });
    sig.set(k, s.no);
  }
  // ۶) موجودی منفی
  for (const p of products) {
    if (num(p.stock) < -0.001) problems.push({ level: 'warn', area: 'انبار', message: `موجودی «${p.name}» منفی است (${p.stock})` });
  }
  // ۷) توازن ترازنامه
  const { balanceSheet } = await import('./accounting.js');
  const bs = balanceSheet(todayISO());
  if (Math.abs(bs.diff) > 2) problems.push({ level: 'error', area: 'ترازنامه', message: `ترازنامه ${Math.round(bs.diff).toLocaleString('fa-IR')} تومان اختلاف دارد` });

  return {
    checkedAt: nowStamp(),
    total: problems.length,
    errors: problems.filter((p) => p.level === 'error'),
    warnings: problems.filter((p) => p.level === 'warn'),
    problems,
    counts: Object.fromEntries(STORE_NAMES.map((s) => [s, repo.all(s).length])),
  };
}

/** اصلاح خودکار مشکلات قابل اصلاح */
export async function autoFixIssues(result) {
  let fixed = 0;
  for (const p of result.problems) {
    if (p.fix?.productId) {
      const prod = repo.get('products', p.fix.productId);
      if (prod) {
        await repo.put('products', { ...prod, stock: p.fix.stock, stocks: p.fix.stocks });
        fixed += 1;
      }
    }
  }
  await logAction('integrity-fix', 'system', 'integrity', `${fixed} مورد اصلاح شد`);
  return fixed;
}

export { CODES };
