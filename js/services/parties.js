/* ============================================================
   CHAW COFFEE — مشتریان، تأمین‌کنندگان و CRM
   مانده حساب از اسناد واقعی (فاکتور، برگشت، دریافت، پرداخت، چک) محاسبه می‌شود
   ============================================================ */

import { repo, stagePut, withTx } from '../core/db.js';
import { uid, num, toman, assert, todayISO, nowStamp, dateISO } from '../core/utils.js';
import { CODES } from '../core/accounts.js';
import { logAction, getSettings } from './settings.js';

export const CUSTOMER_TYPES = [
  { key: 'normal', label: 'مشتری عادی' },
  { key: 'cafe', label: 'کافی‌شاپ' },
  { key: 'shop', label: 'فروشگاه' },
  { key: 'colleague', label: 'همکار' },
  { key: 'agent', label: 'نماینده فروش' },
  { key: 'corporate', label: 'مشتری سازمانی' },
];
export const PRICE_LEVELS = [
  { key: 'retail', label: 'خرده‌فروشی' },
  { key: 'wholesale', label: 'عمده' },
  { key: 'colleague', label: 'همکار' },
  { key: 'agency', label: 'نمایندگی' },
  { key: 'special', label: 'ویژه' },
];
export const customerTypeLabel = (k) => CUSTOMER_TYPES.find((t) => t.key === k)?.label || 'مشتری';
export const priceLevelLabel = (k) => PRICE_LEVELS.find((t) => t.key === k)?.label || 'خرده‌فروشی';

export const customers = () => repo.all('customers');
export const suppliers = () => repo.all('suppliers');
export const customer = (id) => repo.get('customers', id);
export const supplier = (id) => repo.get('suppliers', id);

export async function saveCustomer(data) {
  return withTx(['customers'], async () => {
    const existing = data.id ? customer(data.id) : null;
    const rec = {
      id: data.id || uid('cus'),
      name: String(data.name || '').trim(),
      phone: String(data.phone || '').trim(),
      phone2: data.phone2 || '',
      address: data.address || '',
      city: data.city || '',
      type: data.type || 'normal',
      priceLevel: data.priceLevel || (data.type === 'normal' ? 'retail' : 'wholesale'),
      creditLimit: toman(data.creditLimit),
      settlementDays: num(data.settlementDays, 0),
      referrer: data.referrer || '',
      nationalId: data.nationalId || '',
      note: data.note || '',
      active: data.active !== false,
      points: num(existing?.points, 0),
      joinedAt: existing?.joinedAt || data.joinedAt || todayISO(),
      createdAt: existing?.createdAt || nowStamp(),
      isDemo: data.isDemo ?? existing?.isDemo ?? false,
    };
    assert(rec.name, 'نام مشتری الزامی است');
    if (data.id) assert(customer(data.id), 'مشتری یافت نشد');
    stagePut('customers', rec);
    await logAction(existing ? 'customer-update' : 'customer-create', 'customer', rec.id, rec.name);
    return rec;
  });
}

export async function saveSupplier(data) {
  return withTx(['suppliers'], async () => {
    const existing = data.id ? supplier(data.id) : null;
    const rec = {
      id: data.id || uid('sup'),
      name: String(data.name || '').trim(),
      phone: String(data.phone || '').trim(),
      address: data.address || '',
      city: data.city || '',
      economicCode: data.economicCode || '',
      contactName: data.contactName || '',
      note: data.note || '',
      active: data.active !== false,
      createdAt: existing?.createdAt || nowStamp(),
      isDemo: data.isDemo ?? existing?.isDemo ?? false,
    };
    assert(rec.name, 'نام تأمین‌کننده الزامی است');
    stagePut('suppliers', rec);
    await logAction(existing ? 'supplier-update' : 'supplier-create', 'supplier', rec.id, rec.name);
    return rec;
  });
}

/** بررسی امکان حذف طرف حساب (اسناد مرتبط) */
export function partyDependencies(type, id) {
  const deps = [];
  if (type === 'customer') {
    if (repo.all('sales').some((s) => s.customerId === id && s.status !== 'cancelled')) deps.push('فاکتور فروش');
    if (repo.all('salesReturns').some((s) => s.customerId === id)) deps.push('برگشت از فروش');
    if (repo.all('payments').some((p) => p.partyType === 'customer' && p.partyId === id)) deps.push('دریافت/پرداخت');
    if (repo.all('cheques').some((c) => c.partyType === 'customer' && c.partyId === id)) deps.push('چک');
    if (repo.all('equipmentUnits').some((e) => e.customerId === id)) deps.push('تجهیزات');
    if (repo.all('serviceTickets').some((t) => t.customerId === id)) deps.push('خدمات پس از فروش');
  } else {
    if (repo.all('purchases').some((p) => p.supplierId === id && p.status !== 'cancelled')) deps.push('فاکتور خرید');
    if (repo.all('payments').some((p) => p.partyType === 'supplier' && p.partyId === id)) deps.push('پرداخت');
    if (repo.all('cheques').some((c) => c.partyType === 'supplier' && c.partyId === id)) deps.push('چک');
  }
  return deps;
}

export async function deleteParty(type, id) {
  const deps = partyDependencies(type, id);
  assert(deps.length === 0, `این طرف حساب اسناد مرتبط دارد (${deps.join('، ')}) و قابل حذف نیست؛ می‌توانید آن را غیرفعال کنید`);
  return withTx([type === 'customer' ? 'customers' : 'suppliers'], async () => {
    if (type === 'customer') {
      const list = repo.all('customers').filter((c) => c.id !== id);
      const target = repo.get('customers', id);
      assert(target, 'مشتری یافت نشد');
      stagePut('customers', { ...target, active: false });
      void list;
    } else {
      const target = repo.get('suppliers', id);
      assert(target, 'تأمین‌کننده یافت نشد');
      stagePut('suppliers', { ...target, active: false });
    }
    await logAction('party-deactivate', type, id, 'غیرفعال‌سازی');
    return true;
  });
}

/* ---------------- گردش حساب ---------------- */

/**
 * رویدادهای حساب طرف حساب
 * قاعده: فروش/خرید + ، برگشت − ، دریافت از مشتری − ، پرداخت به تأمین‌کننده −
 */
export function partyEvents(type, id) {
  const events = [];
  if (type === 'customer') {
    const c = customer(id);
    if (c && num(c.openingBalance)) events.push({ date: c.joinedAt || todayISO(), kind: 'opening', label: 'مانده اولیه', debit: num(c.openingBalance), credit: 0, refType: 'opening', refId: c.id });
    for (const s of repo.all('sales')) {
      if (s.customerId !== id || ['cancelled', 'draft', 'voided'].includes(s.status)) continue;
      events.push({ date: s.date, kind: 'sale', label: `فاکتور فروش ${s.no}${s.type === 'wholesale' ? ' (عمده)' : ''}`, debit: num(s.total), credit: 0, refType: 'sale', refId: s.id, no: s.no });
    }
    for (const r of repo.all('salesReturns')) {
      if (r.customerId !== id) continue;
      events.push({ date: r.date, kind: 'saleReturn', label: `برگشت از فروش ${r.no}`, debit: 0, credit: num(r.total), refType: 'salesReturn', refId: r.id, no: r.no });
    }
    for (const p of repo.all('payments')) {
      if (p.partyType !== 'customer' || p.partyId !== id) continue;
      const debit = p.direction === 'out' ? num(p.amount) : 0;
      const credit = p.direction === 'in' ? num(p.amount) : 0;
      events.push({ date: p.date, kind: 'payment', label: `${p.direction === 'in' ? 'دریافت' : 'پرداخت'} ${p.no}${p.method === 'cheque' ? ' (چک)' : ''}`, debit, credit, refType: 'payment', refId: p.id, no: p.no });
    }
    for (const ch of repo.all('cheques')) {
      if (ch.direction !== 'received' || ch.partyType !== 'customer' || ch.partyId !== id) continue;
      if (ch.status === 'returned' || ch.status === 'cancelled') {
        events.push({ date: ch.returnedAt || ch.cancelledAt || ch.date, kind: 'chequeBounce', label: `برگشت چک ${ch.no}`, debit: num(ch.amount), credit: 0, refType: 'cheque', refId: ch.id });
      }
    }
  } else {
    const s = supplier(id);
    if (s && num(s.openingBalance)) events.push({ date: s.createdAt?.slice(0, 10) || todayISO(), kind: 'opening', label: 'مانده اولیه', debit: 0, credit: num(s.openingBalance), refType: 'opening', refId: s.id });
    for (const p of repo.all('purchases')) {
      if (p.supplierId !== id || p.status === 'cancelled' || p.status === 'draft') continue;
      events.push({ date: p.date, kind: 'purchase', label: `فاکتور خرید ${p.no}`, debit: 0, credit: num(p.total), refType: 'purchase', refId: p.id, no: p.no });
    }
    for (const r of repo.all('purchaseReturns')) {
      if (r.supplierId !== id) continue;
      events.push({ date: r.date, kind: 'purchaseReturn', label: `برگشت از خرید ${r.no}`, debit: num(r.total), credit: 0, refType: 'purchaseReturn', refId: r.id, no: r.no });
    }
    for (const p of repo.all('payments')) {
      if (p.partyType !== 'supplier' || p.partyId !== id) continue;
      const debit = p.direction === 'out' ? num(p.amount) : 0;
      const credit = p.direction === 'in' ? num(p.amount) : 0;
      events.push({ date: p.date, kind: 'payment', label: `${p.direction === 'out' ? 'پرداخت' : 'دریافت'} ${p.no}${p.method === 'cheque' ? ' (چک)' : ''}`, debit, credit, refType: 'payment', refId: p.id, no: p.no });
    }
    for (const ch of repo.all('cheques')) {
      if (ch.direction !== 'payable' || ch.partyType !== 'supplier' || ch.partyId !== id) continue;
      if (ch.status === 'returned' || ch.status === 'cancelled') {
        events.push({ date: ch.returnedAt || ch.cancelledAt || ch.date, kind: 'chequeBounce', label: `برگشت چک ${ch.no}`, debit: 0, credit: num(ch.amount), refType: 'cheque', refId: ch.id });
      }
    }
  }
  return events.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));
}

/** مانده حساب: مشتری بدهکار مثبت / تأمین‌کننده بستانکار مثبت */
export function partyBalance(type, id) {
  const ev = partyEvents(type, id);
  const dr = ev.reduce((s, e) => s + num(e.debit), 0);
  const cr = ev.reduce((s, e) => s + num(e.credit), 0);
  return type === 'customer' ? dr - cr : cr - dr;
}

export function partyStatement(type, id, from, to) {
  const ev = partyEvents(type, id).filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
  let run = 0;
  const sign = type === 'customer' ? 1 : -1;
  const rows = ev.map((e) => {
    run += sign * (num(e.debit) - num(e.credit));
    return { ...e, balance: run };
  });
  const opening = rows.length ? rows[0].balance - sign * (num(rows[0].debit) - num(rows[0].credit)) : 0;
  return { rows, opening, closing: run, debit: ev.reduce((s, e) => s + num(e.debit), 0), credit: ev.reduce((s, e) => s + num(e.credit), 0) };
}

export function customerCredit(id) {
  const c = customer(id);
  if (!c) return { limit: 0, used: 0, available: 0, over: false };
  const used = Math.max(0, partyBalance('customer', id));
  const limit = num(c.creditLimit, 0);
  return { limit, used, available: limit > 0 ? limit - used : Infinity, over: limit > 0 && used > limit };
}

/** آمار و پرونده مشتری */
export function customerStats(id) {
  const sales = repo.all('sales').filter((s) => s.customerId === id && s.status === 'posted');
  const returns = repo.all('salesReturns').filter((r) => r.customerId === id);
  const payments = repo.all('payments').filter((p) => p.partyType === 'customer' && p.partyId === id);
  const gross = sales.reduce((s, x) => s + num(x.total), 0);
  const returned = returns.reduce((s, x) => s + num(x.total), 0);
  const paid = payments.filter((p) => p.direction === 'in').reduce((s, p) => s + num(p.amount), 0);
  const profit = sales.reduce((s, x) => s + num(x.profit), 0) - returns.reduce((s, x) => s + num(x.profit), 0);
  const items = {};
  for (const s of sales) for (const l of s.lines) {
    const key = l.productId;
    items[key] = items[key] || { productId: key, name: l.name, qty: 0, baseQty: 0, unit: l.unit, amount: 0, count: 0 };
    items[key].qty += num(l.qty);
    items[key].baseQty += num(l.baseQty);
    items[key].amount += num(l.netFinal ?? l.net);
    items[key].count += 1;
  }
  const dates = sales.map((s) => s.date).sort();
  return {
    gross, returned, paid, net: gross - returned,
    balance: partyBalance('customer', id),
    profit,
    count: sales.length,
    lastDate: dates[dates.length - 1] || '',
    firstDate: dates[0] || '',
    avg: sales.length ? Math.round(gross / sales.length) : 0,
    items: Object.values(items).sort((a, b) => b.amount - a.amount),
    sales: [...sales].sort((a, b) => (a.date < b.date ? 1 : -1)),
    cheques: repo.all('cheques').filter((c) => c.partyType === 'customer' && c.partyId === id),
    contacts: repo.all('contacts').filter((c) => c.customerId === id).sort((a, b) => (a.date < b.date ? 1 : -1)),
  };
}

/** ثبت سابقه تماس/پیگیری */
export async function addContact(customerId, data) {
  return withTx(['contacts'], async () => {
    const rec = {
      id: uid('cnt'), customerId, date: data.date || todayISO(), type: data.type || 'call',
      subject: data.subject || '', result: data.result || '', nextDate: data.nextDate || '',
      createdAt: nowStamp(),
    };
    assert(rec.subject.trim(), 'موضوع پیگیری را وارد کنید');
    stagePut('contacts', rec);
    return rec;
  });
}

/** امتیاز باشگاه مشتریان */
export async function rewordPoints(customerId, delta, reason = '') {
  return withTx(['customers'], async () => {
    const c = customer(customerId);
    assert(c, 'مشتری یافت نشد');
    const next = { ...c, points: Math.max(0, num(c.points) + num(delta)) };
    stagePut('customers', next);
    await logAction('loyalty', 'customer', customerId, `${delta} امتیاز — ${reason}`);
    return next;
  });
}

export function pointsForAmount(amount) {
  const s = repo.get('meta', 'app') || {};
  const l = { pointsPer100k: 1, pointValue: 5000, ...(s.loyalty || {}) };
  return Math.floor((num(amount) / 100000) * num(l.pointsPer100k, 1));
}

export function loyaltySettings() {
  const s = repo.get('meta', 'app') || {};
  return { enabled: true, pointsPer100k: 1, pointValue: 5000, ...(s.loyalty || {}) };
}

export { getSettings, CODES, dateISO };
