/* ============================================================
   CHAW COFFEE — تجهیزات صنعتی، گارانتی و خدمات پس از فروش
   هر دستگاه سریال‌دار به فاکتور خرید/فروش، مشتری و سوابق تعمیر متصل است.
   ============================================================ */

import { repo, stagePut, withTx } from '../core/db.js';
import { uid, num, toman, assert, todayISO, nowStamp, dateISO } from '../core/utils.js';
import { CODES } from '../core/accounts.js';
import { docNo, currentUser, logAction, getSettings } from './settings.js';
import { issueStock, stockIn, product } from './inventory.js';
import { postJournal, recordPayment } from './accounting.js';
import { customer } from './parties.js';

export const EQUIPMENT_STATUS = [
  { key: 'in_stock', label: 'موجود در انبار' },
  { key: 'sold', label: 'فروخته‌شده' },
  { key: 'installed', label: 'نصب‌شده' },
  { key: 'repair', label: 'در تعمیر' },
  { key: 'returned', label: 'مرجوعی' },
  { key: 'scrapped', label: 'اسقاط' },
];
export const equipmentStatusLabel = (k) => EQUIPMENT_STATUS.find((s) => s.key === k)?.label || k;

export const TICKET_TYPES = [
  { key: 'install', label: 'نصب و راه‌اندازی' },
  { key: 'repair', label: 'تعمیر' },
  { key: 'maintenance', label: 'سرویس دوره‌ای' },
  { key: 'inspection', label: 'بازدید' },
  { key: 'training', label: 'آموزش باریستا' },
];
export const TICKET_STATUS = [
  { key: 'open', label: 'باز' },
  { key: 'in_progress', label: 'در حال انجام' },
  { key: 'done', label: 'تحویل‌شده' },
  { key: 'cancelled', label: 'لغو‌شده' },
];
export const ticketTypeLabel = (k) => TICKET_TYPES.find((t) => t.key === k)?.label || k;
export const ticketStatusLabel = (k) => TICKET_STATUS.find((t) => t.key === k)?.label || k;

export const equipmentUnits = () => repo.all('equipmentUnits');
export const serviceTickets = () => repo.all('serviceTickets');
export const equipmentUnit = (id) => repo.get('equipmentUnits', id);

export async function saveEquipmentUnit(data) {
  return withTx(['equipmentUnits'], async () => {
    const existing = data.id ? equipmentUnit(data.id) : null;
    const rec = {
      id: data.id || uid('eq'),
      productId: data.productId || existing?.productId || '',
      name: data.name || product(data.productId)?.name || 'دستگاه',
      serial: String(data.serial || '').trim(),
      brand: data.brand || '', model: data.model || '', country: data.country || '',
      year: data.year || '', costPrice: toman(data.costPrice), salePrice: toman(data.salePrice),
      status: data.status || existing?.status || 'in_stock',
      warehouseId: data.warehouseId || 'wh_equip',
      customerId: data.customerId || existing?.customerId || '',
      customerName: customer(data.customerId)?.name || existing?.customerName || '',
      saleId: existing?.saleId || '', saleNo: existing?.saleNo || '',
      saleDate: existing?.saleDate || '', warrantyMonths: num(data.warrantyMonths, existing?.warrantyMonths ?? 12),
      warrantyStart: data.warrantyStart || existing?.warrantyStart || '',
      warrantyEnd: data.warrantyEnd || existing?.warrantyEnd || '',
      note: data.note || existing?.note || '',
      createdAt: existing?.createdAt || nowStamp(), isDemo: data.isDemo ?? existing?.isDemo ?? false,
    };
    assert(rec.name, 'نام دستگاه را وارد کنید');
    assert(rec.serial, 'شماره سریال دستگاه الزامی است');
    const dup = equipmentUnits().find((e) => e.serial === rec.serial && e.id !== rec.id && e.productId === rec.productId);
    assert(!dup, `شماره سریال ${rec.serial} قبلاً برای این کالا ثبت شده است`);
    if (rec.warrantyStart && rec.warrantyMonths && !data.warrantyEnd) {
      const [y, m, d] = rec.warrantyStart.split('-').map(Number);
      const dt = new Date(y, m - 1, d + Math.round(30.44 * rec.warrantyMonths));
      rec.warrantyEnd = dateISO(dt);
    }
    stagePut('equipmentUnits', rec);
    await logAction('equipment-save', 'equipment', rec.id, `${rec.name} — ${rec.serial}`);
    return rec;
  });
}

export function warrantyStatus(unit) {
  if (!unit.warrantyEnd) return { label: 'بدون گارانتی', daysLeft: null, key: 'none' };
  const daysLeft = Math.round((new Date(unit.warrantyEnd) - new Date(todayISO())) / 86400000);
  if (daysLeft < 0) return { label: 'پایان‌یافته', daysLeft, key: 'expired' };
  if (daysLeft <= 30) return { label: 'نزدیک پایان', daysLeft, key: 'soon' };
  return { label: 'فعال', daysLeft, key: 'active' };
}

export function expiringWarranties(days = 30) {
  return equipmentUnits()
    .filter((u) => u.warrantyEnd)
    .map((u) => ({ ...u, ...warrantyStatus(u) }))
    .filter((u) => u.daysLeft != null && u.daysLeft <= days && u.daysLeft >= 0 && u.status !== 'returned')
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export function equipmentServiceHistory(equipmentId) {
  return serviceTickets().filter((t) => t.equipmentId === equipmentId).sort((a, b) => (a.date < b.date ? 1 : -1));
}

/* ---------------- درخواست/سند خدمات ---------------- */

export function planTicket(data) {
  const parts = (data.parts || []).filter((p) => p.productId && num(p.qty) > 0).map((p) => {
    const pr = product(p.productId);
    assert(pr, 'قطعه یافت نشد');
    const qty = num(p.qty);
    const factor = p.factor || 1;
    const baseQty = num((qty * factor).toFixed(3));
    const unitPrice = toman(p.unitPrice ?? pr.priceRetail);
    const cost = Math.round(baseQty * num(pr.avgCost));
    return { productId: pr.id, name: pr.name, qty, baseQty, unitPrice, amount: Math.round(unitPrice * qty), cost };
  });
  const partsRevenue = parts.reduce((s, p) => s + p.amount, 0);
  const partsCost = parts.reduce((s, p) => s + p.cost, 0);
  const labor = toman(data.laborCost);
  const settings = repo.get('meta', 'app') || {};
  const rate = data.taxRate != null ? num(data.taxRate, 0) : 0;
  const subtotal = partsRevenue + labor;
  const tax = Math.round((subtotal * rate) / 100);
  return { parts, partsRevenue, partsCost, labor, subtotal, tax, total: subtotal + tax };
}

export async function saveTicket(data) {
  const plan = planTicket(data);
  const date = data.date || todayISO();
  return withTx(['serviceTickets', 'products', 'costLayers', 'stockMoves', 'batches', 'journal', 'payments', 'cheques', 'equipmentUnits', 'customers'], async () => {
    const existing = data.id ? repo.get('serviceTickets', data.id) : null;
    const id = existing?.id || uid('svc');
    const no = existing?.no || (await docNo('service', date));
    const unit = data.equipmentId ? equipmentUnit(data.equipmentId) : null;
    const rec = {
      id, no, date, type: data.type || 'repair', status: data.status || 'open',
      customerId: data.customerId || unit?.customerId || '',
      customerName: customer(data.customerId)?.name || unit?.customerName || '',
      equipmentId: data.equipmentId || '', equipmentName: unit?.name || data.equipmentName || '',
      serial: unit?.serial || data.serial || '',
      problem: data.problem || '', solution: data.solution || '',
      technician: data.technician || '', warranty: !!data.warranty,
      parts: plan.parts, partsRevenue: plan.partsRevenue, partsCost: plan.partsCost,
      laborCost: plan.labor, taxRate: num(data.taxRate, 0), taxAmount: plan.tax,
      subtotal: plan.subtotal, total: plan.total, paid: 0,
      costTotal: plan.partsCost, profit: plan.subtotal - plan.partsCost,
      createdAt: existing?.createdAt || nowStamp(), closedAt: existing?.closedAt || '',
      user: safeUserName(), isDemo: !!data.isDemo, note: data.note || '',
    };
    stagePut('serviceTickets', rec);
    if (unit && rec.type === 'install' && rec.status === 'done') {
      stagePut('equipmentUnits', { ...unit, status: 'installed', installDate: date });
    }
    await logAction('service-save', 'service', id, `${no} — ${rec.customerName}`);
    return rec;
  });
}

/** بستن سند خدمات: کسر قطعات، صدور سند درآمد و بهای تمام‌شده */
export async function closeTicket(ticketId, { date = todayISO(), paid = false, method = 'cash', fundId } = {}) {
  const t = repo.get('serviceTickets', ticketId);
  assert(t, 'سند خدمات یافت نشد');
  assert(t.status !== 'done', 'این سند قبلاً بسته شده است');
  return withTx(['serviceTickets', 'products', 'costLayers', 'stockMoves', 'batches', 'journal', 'payments', 'cheques', 'equipmentUnits', 'customers'], async () => {
    for (const p of t.parts) {
      await issueStock({
        productId: p.productId, warehouseId: 'wh_parts', qtyBase: p.baseQty, date,
        refType: 'service', refId: ticketId, type: 'out', note: `مصرف در سند ${t.no}`, allowNegative: true,
      });
    }
    const lines = [
      { accountCode: CODES.serviceRevenue, credit: t.subtotal, desc: `درآمد خدمات ${t.no}` },
      { accountCode: t.customerId ? CODES.ar : CODES.cash, debit: t.total, desc: `سند خدمات ${t.no}`, partyType: t.customerId ? 'customer' : '', partyId: t.customerId },
    ];
    if (t.taxAmount > 0) lines.push({ accountCode: CODES.vatOut, credit: t.taxAmount, desc: `مالیات خدمات ${t.no}` });
    if (t.costTotal > 0) {
      lines.push({ accountCode: CODES.serviceCost, debit: t.costTotal, desc: `بهای قطعات ${t.no}` });
      lines.push({ accountCode: CODES.inventory, credit: t.costTotal, desc: `خروج قطعات ${t.no}` });
    }
    const entry = await postJournal({ date, desc: `سند خدمات ${t.no} — ${t.customerName}`, refType: 'service', refId: ticketId, lines });
    stagePut('serviceTickets', { ...t, status: 'done', closedAt: date, journalId: entry.id });
    if (paid && t.customerId) {
      await recordPayment({
        direction: 'in', partyType: 'customer', partyId: t.customerId, amount: t.total, method,
        fundId, date, refType: 'service', refId: ticketId, note: `دریافت بابت خدمات ${t.no}`,
      });
    }
    await logAction('service-close', 'service', ticketId, t.no);
    return repo.get('serviceTickets', ticketId);
  });
}

function safeUserName() {
  try { return currentUser()?.name || 'سیستم'; } catch { return 'سیستم'; }
}

export function equipmentStats() {
  const units = equipmentUnits();
  const byStatus = {};
  for (const u of units) byStatus[u.status] = (byStatus[u.status] || 0) + 1;
  const sold = units.filter((u) => u.saleId);
  const revenue = sold.reduce((s, u) => s + num(u.salePrice), 0);
  const cost = sold.reduce((s, u) => s + num(u.costPrice), 0);
  return {
    total: units.length, byStatus,
    inStock: units.filter((u) => u.status === 'in_stock').length,
    sold: sold.length, revenue, cost, profit: revenue - cost,
    warrantiesActive: units.filter((u) => warrantyStatus(u).key === 'active').length,
    warrantiesSoon: units.filter((u) => warrantyStatus(u).key === 'soon').length,
    ticketsOpen: serviceTickets().filter((t) => ['open', 'in_progress'].includes(t.status)).length,
    serviceRevenue: serviceTickets().filter((t) => t.status === 'done').reduce((s, t) => s + num(t.subtotal), 0),
  };
}
