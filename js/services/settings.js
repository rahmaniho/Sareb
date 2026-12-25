/* ============================================================
   CHAW COFFEE — تنظیمات، شماره‌گذاری اسناد، گزارش فعالیت کاربر
   ============================================================ */

import { repo, get as dbGet, inTx, stagePut } from '../core/db.js';
import { CODES, defaultAccounts } from '../core/accounts.js';
import { nowStamp, uid, dateISO } from '../core/utils.js';
import { jDate, isoToJalali } from '../core/jalaali.js';

export const DEFAULT_SETTINGS = {
  id: 'app',
  business: {
    name: 'چاو کافی',
    nameEn: 'CHAW COFFEE',
    slogan: 'قهوه، تجهیزات، خدمات تخصصی کافی‌شاپ',
    phone: '۰۲۱-۹۱۰۰۰۰۰۰',
    mobile: '۰۹۱۲۳۴۵۶۷۸۹',
    address: 'تهران، خیابان ولیعصر، پلاک ۱۲۴، مجتمع تجاری قهوه',
    city: 'تهران',
    economicCode: '۴۱۱۲۲۳۳۴۴۵۵۶',
    nationalId: '۱۰۳۲۰۴۵۶۷۸۹',
    email: 'info@chawcoffee.ir',
    website: 'chawcoffee.ir',
    logo: '',
    currency: 'تومان',
  },
  costMethod: 'WAVG',        // WAVG | FIFO
  allowNegativeStock: false,
  taxEnabled: true,
  taxRate: 9,
  invoice: {
    footer: 'از خرید شما سپاسگزاریم — چاو کافی، همراه حرفه‌ای کافی‌شاپ شما',
    terms: 'کالای فروخته‌شده تا ۷ روز پس از فروش، در صورت سالم بودن بسته‌بندی، قابل برگشت است.',
    showLogo: true,
    showWords: true,
    paper: 'A4',
    bankInfo: 'بانک ملت — ۱۲۳۴۵۶۷۸۹۰ — به نام چاو کافی',
  },
  stock: { defaultWarehouseId: '', expiryWarnDays: 30, lowStockWarn: true },
  theme: 'light',
  accent: 'gold',
  dashboard: { widgets: null },
  pricing: {
    wholesaleMinQty: 5,
    specialMinQty: 20,
    baseUnitMode: 'perKg',
  },
  loyalty: { enabled: true, pointsPer100k: 1, pointValue: 5000 },
  currentUser: 'u_admin',
  createdAt: new Date().toISOString(),
};

export async function getSettings() {
  let s = repo.get('meta', 'app');
  if (!s) {
    s = structuredClone(DEFAULT_SETTINGS);
    await repo.put('meta', s);
  } else {
    s = { ...structuredClone(DEFAULT_SETTINGS), ...s, business: { ...DEFAULT_SETTINGS.business, ...(s.business || {}) }, invoice: { ...DEFAULT_SETTINGS.invoice, ...(s.invoice || {}) }, stock: { ...DEFAULT_SETTINGS.stock, ...(s.stock || {}) }, loyalty: { ...DEFAULT_SETTINGS.loyalty, ...(s.loyalty || {}) }, pricing: { ...DEFAULT_SETTINGS.pricing, ...(s.pricing || {}) } };
  }
  return s;
}

export async function saveSettings(patch) {
  const cur = await getSettings();
  const next = {
    ...cur,
    ...patch,
    business: { ...cur.business, ...(patch.business || {}) },
    invoice: { ...cur.invoice, ...(patch.invoice || {}) },
    stock: { ...cur.stock, ...(patch.stock || {}) },
    loyalty: { ...cur.loyalty, ...(patch.loyalty || {}) },
    pricing: { ...cur.pricing, ...(patch.pricing || {}) },
    id: 'app',
  };
  await repo.put('meta', next);
  return next;
}

/* ---------------- شماره‌گذاری اسناد ---------------- */
const PREFIX = {
  sales: 'SL', proforma: 'PF', purchase: 'PR', purchaseReturn: 'PT', salesReturn: 'SR',
  payment: 'PY', receipt: 'RC', cheque: 'CH', expense: 'EX', income: 'IN',
  journal: 'JV', transfer: 'TR', count: 'ST', service: 'SV', equipment: 'EQ',
};

export async function docNo(kind, date = dateISO()) {
  const { jy } = isoToJalali(date);
  const counters = repo.get('meta', 'counters') || { id: 'counters', values: {} };
  const key = `${kind}-${jy}`;
  const values = { ...(counters.values || {}) };
  values[key] = (values[key] || 0) + 1;
  const rec = { id: 'counters', values };
  if (inTx()) stagePut('meta', rec);
  else await repo.put('meta', rec);
  return `${PREFIX[kind] || 'DOC'}-${jy}-${String(values[key]).padStart(4, '0')}`;
}

/** شماره بعدی بدون مصرف (برای نمایش در فرم) */
export function peekDocNo(kind, date = dateISO()) {
  const { jy } = isoToJalali(date);
  const counters = repo.get('meta', 'counters') || { values: {} };
  const n = (counters.values?.[`${kind}-${jy}`] || 0) + 1;
  return `${PREFIX[kind] || 'DOC'}-${jy}-${String(n).padStart(4, '0')}`;
}

/* ---------------- کاربر جاری و دسترسی ---------------- */
export function currentUser() {
  const s = repo.get('meta', 'app');
  const id = s?.currentUser || 'u_admin';
  return repo.get('users', id) || { id: 'u_admin', name: 'مدیر سیستم', role: 'admin', perms: ['*'], active: true };
}

export function can(perm) {
  const u = currentUser();
  if (!u || u.active === false) return false;
  if ((u.perms || []).includes('*') || u.role === 'admin') return true;
  return (u.perms || []).includes(perm);
}

export function requirePerm(perm, label) {
  if (!can(perm)) throw new Error(`دسترسی لازم برای «${label || perm}» را ندارید`);
}

/* ---------------- گزارش فعالیت (Audit) ---------------- */
export async function logAction(action, entity, entityId, details = '') {
  let user = 'سیستم';
  try { user = currentUser()?.name || 'سیستم'; } catch { /* در تست بدون تنظیمات */ }
  const rec = { id: uid('aud'), at: nowStamp(), action, entity, entityId: entityId || '', details, user };
  try { await repo.put('audit', rec); } catch { /* لاگ نباید عملیات اصلی را متوقف کند */ }
  return rec;
}

/* ---------------- راه‌اندازی اولیه ---------------- */
export async function ensureBaseData() {
  // تنظیمات
  await getSettings();
  // حساب‌ها
  if (repo.all('accounts').length === 0) {
    await repo.putMany('accounts', defaultAccounts());
  }
  // انبارهای پیش‌فرض
  if (repo.all('warehouses').length === 0) {
    const ws = [
      { id: 'wh_green', name: 'انبار قهوه سبز', kind: 'green', active: true },
      { id: 'wh_roast', name: 'انبار قهوه رست‌شده', kind: 'roasted', active: true },
      { id: 'wh_pack', name: 'انبار محصولات بسته‌بندی‌شده', kind: 'packed', active: true },
      { id: 'wh_equip', name: 'انبار تجهیزات', kind: 'equipment', active: true },
      { id: 'wh_parts', name: 'انبار قطعات یدکی', kind: 'parts', active: true },
    ];
    await repo.putMany('warehouses', ws);
    const s = await getSettings();
    await saveSettings({ stock: { ...s.stock, defaultWarehouseId: 'wh_pack' } });
  }
  // صندوق و بانک
  if (repo.all('funds').length === 0) {
    await repo.putMany('funds', [
      { id: 'fund_cash', name: 'صندوق فروشگاه', type: 'cash', accountCode: '1101', openingBalance: 0, active: true },
      { id: 'fund_bank_mellat', name: 'بانک ملت — جاری', type: 'bank', accountCode: '110201', bankName: 'ملت', cardNo: '1234567890', openingBalance: 0, active: true },
    ]);
    if (!repo.get('accounts', '110201')) {
      await repo.put('accounts', { id: '110201', code: '110201', name: 'بانک ملت — جاری', type: 'asset', parentCode: '1102', nature: 'debit', postable: true, system: true, active: true });
    }
  }
  // کاربر مدیر
  if (repo.all('users').length === 0) {
    await repo.putMany('users', [
      { id: 'u_admin', name: 'مدیر سیستم', username: 'admin', role: 'admin', perms: ['*'], active: true, createdAt: nowStamp() },
      { id: 'u_accountant', name: 'حسابدار', username: 'accountant', role: 'accountant', perms: ['sales.view', 'purchase.view', 'accounting.*', 'reports.*', 'customers.view', 'warehouse.view'], active: true, createdAt: nowStamp() },
      { id: 'u_seller', name: 'فروشنده', username: 'seller', role: 'seller', perms: ['sales.*', 'customers.view', 'products.view'], active: true, createdAt: nowStamp() },
    ]);
  }
}

/** افزودن حساب بانک/صندوق جدید */
export async function ensureFundAccount(fund) {
  if (repo.get('accounts', fund.accountCode)) return;
  await repo.put('accounts', {
    id: fund.accountCode,
    code: fund.accountCode,
    name: fund.name,
    type: 'asset',
    parentCode: fund.type === 'cash' ? CODES.cash : CODES.bank,
    nature: 'debit',
    postable: true,
    system: true,
    active: true,
  });
}

/** حساب جاری مشتری (برای گزارش معین) — همه مشتریان روی 1103 */
export function arCode() { return CODES.ar; }
export function apCode() { return CODES.ap; }

export { dbGet };
