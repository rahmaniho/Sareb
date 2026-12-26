/* ============================================================
   CHAW COFFEE — هسته حسابداری
   - سند دوطرفه (دفتر روزنامه) با کنترل توازن و شماره‌گذاری پیوسته
   - صندوق/بانک چندگانه، دریافت و پرداخت با روش‌های نقد/کارت/بانک/چک/تهاتر
   - چک‌ها با چرخه واقعی: صدور → وصول → برگشت/ابطال (ثبت چک به‌تنهایی دریافت قطعی نیست)
   - هزینه و درآمد با سند خودکار
   ============================================================ */

import { repo, stagePut, stageRemove, withTx, inTx } from '../core/db.js';
import { uid, num, toman, assert, BizError, todayISO, nowStamp } from '../core/utils.js';
import { CODES, EXPENSE_CATEGORIES } from '../core/accounts.js';
import { docNo, getSettings, currentUser, logAction } from './settings.js';

export { EXPENSE_CATEGORIES };

/* ---------------- دفتر روزنامه ---------------- */

export function accounts() { return repo.all('accounts'); }
export function journal() { return repo.all('journal'); }
export function funds() { return repo.all('funds').filter((f) => f.active !== false); }
export function fund(id) { return repo.get('funds', id); }

function accountExists(code) {
  return accounts().some((a) => a.code === code);
}

/**
 * ثبت سند حسابداری دوطرفه
 * @param {{date:string, desc:string, refType:string, refId?:string, lines:{accountCode:string,debit?:number,credit?:number,desc?:string,partyType?:string,partyId?:string}[], meta?:object}} entry
 */
export async function postJournal(entry) {
  const { date = todayISO(), desc = '', refType = 'manual', refId = '', lines = [], meta = {} } = entry;
  assert(lines.length >= 2, 'سند حسابداری باید حداقل دو ردیف داشته باشد');
  let dr = 0, cr = 0;
  const clean = [];
  for (const l of lines) {
    const debit = toman(l.debit || 0);
    const credit = toman(l.credit || 0);
    if (debit === 0 && credit === 0) continue;
    assert(debit === 0 || credit === 0, 'هر ردیف سند باید یا بدهکار باشد یا بستانکار، نه هر دو');
    assert(debit >= 0 && credit >= 0, 'مبلغ ردیف سند نمی‌تواند منفی باشد');
    assert(accountExists(l.accountCode), `حساب ${l.accountCode} در کدینگ حساب‌ها وجود ندارد`);
    clean.push({ accountCode: String(l.accountCode), debit, credit, desc: l.desc || desc, partyType: l.partyType || '', partyId: l.partyId || '' });
    dr += debit; cr += credit;
  }
  assert(clean.length >= 2, 'سند بدون ردیف معتبر قابل ثبت نیست');
  if (dr !== cr) {
    throw new BizError(`سند نامتوازن است: جمع بدهکار ${dr.toLocaleString('fa-IR')} و جمع بستانکار ${cr.toLocaleString('fa-IR')}`);
  }
  const no = await docNo('journal', date);
  const rec = {
    id: uid('jv'), no, date, desc, refType, refId, lines: clean,
    debit: dr, credit: cr, createdAt: nowStamp(), user: safeUser(), meta,
  };
  if (inTx()) stagePut('journal', rec);
  else await repo.put('journal', rec);
  return rec;
}

function safeUser() {
  try { return currentUser()?.name || 'سیستم'; } catch { return 'سیستم'; }
}

/** برگشت (ابطال) سند با سند معکوس — هیچ سندی بدون ردپا حذف نمی‌شود */
export async function reverseJournalByRef(refType, refId, reason = 'ابطال سند') {
  const entries = journal().filter((j) => j.refType === refType && j.refId === refId && j.reversed !== true);
  for (const e of entries) {
    const rev = await postJournal({
      date: todayISO(),
      desc: `${reason} — سند ${e.no}`,
      refType: 'reversal',
      refId: e.id,
      lines: e.lines.map((l) => ({ accountCode: l.accountCode, debit: l.credit, credit: l.debit, desc: `برگشت ${e.no}` })),
    });
    const updated = { ...e, reversed: true, reversedBy: rev.id };
    if (inTx()) stagePut('journal', updated); else await repo.put('journal', updated);
  }
  return entries.length;
}

/** مانده حساب‌ها در بازه (دفتر کل/معین) */
export function accountMovements({ from, to, codes } = {}) {
  const map = new Map();
  for (const a of accounts()) map.set(a.code, { code: a.code, name: a.name, type: a.type, nature: a.nature, debit: 0, credit: 0 });
  for (const j of journal()) {
    if (j.reversed === true && j.refType === 'reversal') { /* اسناد معکوس در گردش می‌مانند */ }
    if (from && j.date < from) continue;
    if (to && j.date > to) continue;
    for (const l of j.lines) {
      if (codes && !codes.includes(l.accountCode) && !codes.some((c) => String(l.accountCode).startsWith(c))) continue;
      const row = map.get(l.accountCode);
      if (!row) continue;
      row.debit += num(l.debit);
      row.credit += num(l.credit);
    }
  }
  return [...map.values()].map((r) => {
    const sign = r.nature === 'credit' ? -1 : 1;
    return { ...r, balance: sign * (r.debit - r.credit) };
  });
}

/** جمع گردش حساب تا تاریخ مشخص (برای ترازنامه) */
export function balancesUpTo(date) {
  const rows = accountMovements({ to: date });
  return Object.fromEntries(rows.map((r) => [r.code, r.balance]));
}

/* ---------------- کدینگ حساب‌ها (توسعه سلسله‌مراتبی) ---------------- */

export async function saveAccount(data) {
  const { TYPES } = await import('../core/accounts.js');
  return withTx(['accounts'], async () => {
    const existing = data.id ? repo.get('accounts', data.id) : null;
    const parentCode = data.parentCode || null;
    const parent = parentCode ? repo.get('accounts', parentCode) : null;
    if (parentCode) assert(parent, 'حساب والد یافت نشد');
    const type = data.type || parent?.type || 'expense';
    assert(TYPES[type], 'نوع حساب نامعتبر است');
    let code = String(data.code || '').trim();
    if (!code && parent) {
      const siblings = accounts().filter((a) => a.parentCode === parentCode).map((a) => String(a.code));
      const next = siblings.reduce((m, c) => Math.max(m, Number(c.slice(parentCode.length)) || 0), 0) + 1;
      code = `${parentCode}${String(next).padStart(2, '0')}`;
    }
    assert(/^\d{2,8}$/.test(code), 'کد حساب باید عددی و بین ۲ تا ۸ رقم باشد');
    assert(!accounts().some((a) => a.code === code && a.id !== existing?.id), `کد حساب ${code} تکراری است`);
    const rec = {
      id: code, code, name: String(data.name || '').trim(),
      type, parentCode, nature: data.nature || parent?.nature || TYPES[type].nature,
      group: !!data.group, system: existing?.system || false,
      postable: data.group ? false : (data.postable !== false),
      active: data.active !== false,
    };
    assert(rec.name, 'نام حساب الزامی است');
    stagePut('accounts', rec);
    await logAction('account-save', 'account', code, rec.name);
    return rec;
  });
}

/** حذف/غیرفعال‌سازی حساب بدون گردش */
export async function deactivateAccount(code) {
  return withTx(['accounts'], async () => {
    const acc = repo.get('accounts', code);
    assert(acc, 'حساب یافت نشد');
    const used = journal().some((j) => j.lines.some((l) => l.accountCode === code));
    assert(!used, 'این حساب در اسناد استفاده شده و قابل حذف نیست');
    const children = accounts().filter((a) => a.parentCode === code);
    assert(!children.length, 'ابتدا حساب‌های زیرمجموعه را حذف یا جابه‌جا کنید');
    stagePut('accounts', { ...acc, active: false });
    return true;
  });
}

/* ---------------- صندوق و بانک ---------------- */

export function fundBalance(fundId) {
  const f = fund(fundId);
  if (!f) return 0;
  const base = num(f.openingBalance, 0);
  const j = journal().flatMap((e) => e.lines).filter((l) => l.accountCode === f.accountCode);
  const dr = j.reduce((s, l) => s + num(l.debit), 0);
  const cr = j.reduce((s, l) => s + num(l.credit), 0);
  const recalc = base + dr - cr;
  // اگر سند انتقال افتتاحیه ثبت شده باشد، مانده از دفتر محاسبه می‌شود
  const hasOpening = journal().some((e) => e.refType === 'opening');
  return hasOpening ? recalc : base + dr - cr;
}

export function fundsBalances() {
  return funds().map((f) => ({ ...f, balance: fundBalance(f.id) }));
}

export function totalCash() {
  return fundsBalances().reduce((s, f) => s + num(f.balance), 0);
}

export async function saveFund(data) {
  return withTx(['funds', 'accounts'], async () => {
    const rec = {
      id: data.id || uid('fund'),
      name: String(data.name || '').trim(),
      type: data.type === 'bank' ? 'bank' : 'cash',
      accountCode: data.accountCode || '',
      bankName: data.bankName || '',
      cardNo: data.cardNo || '',
      accountNo: data.accountNo || '',
      openingBalance: toman(data.openingBalance),
      active: data.active !== false,
    };
    assert(rec.name, 'نام صندوق/حساب را وارد کنید');
    if (!rec.accountCode) {
      const prefix = rec.type === 'cash' ? CODES.cash : CODES.bank;
      const code = String(Number(prefix) * 100 + (repo.all('funds').length + 1)).slice(0, 8);
      rec.accountCode = `${prefix}${String(repo.all('funds').length + 1).padStart(2, '0')}`;
      void code;
    }
    const existing = repo.get('accounts', rec.accountCode);
    if (!existing) {
      stagePut('accounts', {
        id: rec.accountCode, code: rec.accountCode, name: rec.name, type: 'asset',
        parentCode: rec.type === 'cash' ? CODES.cash : CODES.bank, nature: 'debit', postable: true, system: true, active: true,
      });
    }
    stagePut('funds', rec);
    return rec;
  });
}

/** انتقال بین صندوق و بانک */
export async function transferFunds({ fromFundId, toFundId, amount, date = todayISO(), note = '' }) {
  const amt = toman(amount);
  assert(amt > 0, 'مبلغ انتقال باید بیشتر از صفر باشد');
  const from = fund(fromFundId), to = fund(toFundId);
  assert(from && to, 'حساب مبدأ/مقصد را انتخاب کنید');
  assert(from.id !== to.id, 'حساب مبدأ و مقصد نباید یکی باشند');
  return withTx(['journal'], async () => {
    const entry = await postJournal({
      date, desc: note || `انتقال وجه از ${from.name} به ${to.name}`, refType: 'fundTransfer', refId: uid('ft'),
      lines: [
        { accountCode: to.accountCode, debit: amt, desc: `واریز به ${to.name}` },
        { accountCode: from.accountCode, credit: amt, desc: `برداشت از ${from.name}` },
      ],
    });
    await logAction('fund-transfer', 'fund', from.id, `${amt} از ${from.name} به ${to.name}`);
    return entry;
  });
}

/* ---------------- دریافت و پرداخت ---------------- */

export const PAY_METHODS = [
  { key: 'cash', label: 'نقدی', fund: 'cash' },
  { key: 'card', label: 'کارتخوان', fund: 'bank' },
  { key: 'bank', label: 'انتقال بانکی', fund: 'bank' },
  { key: 'cheque', label: 'چک', fund: null },
  { key: 'barter', label: 'تهاتر', fund: null },
];
export const methodLabel = (k) => PAY_METHODS.find((m) => m.key === k)?.label || k;

export function fundForMethod(method) {
  const f = fundsBalances();
  const want = PAY_METHODS.find((m) => m.key === method)?.fund;
  return (f.find((x) => x.type === want) || f[0] || {}).id || '';
}

/**
 * ثبت دریافت از مشتری / پرداخت به تأمین‌کننده (یا سایر)
 */
export async function recordPayment(data) {
  const {
    direction, partyType = 'customer', partyId = '', amount, method = 'cash', fundId,
    date = todayISO(), refType = 'manual', refId = '', note = '',
    cheque = null, offsetPartyType = '', offsetPartyId = '', targetAccount = '',
  } = data;
  assert(direction === 'in' || direction === 'out', 'جهت پرداخت نامعتبر است');
  const amt = toman(amount);
  assert(amt > 0, 'مبلغ باید بیشتر از صفر باشد');
  const f = fundId ? fund(fundId) : null;

  return withTx(['payments', 'cheques', 'journal', 'customers', 'suppliers', 'sales', 'purchases'], async () => {
    let chequeRec = null;
    if (method === 'cheque') {
      assert(cheque && cheque.dueDate, 'برای پرداخت/دریافت با چک، شماره و تاریخ سررسید لازم است');
      chequeRec = {
        id: uid('chq'), no: cheque.no || '', direction: direction === 'in' ? 'received' : 'payable',
        partyType, partyId, amount: amt, dueDate: cheque.dueDate, bankName: cheque.bankName || '',
        serial: cheque.serial || '', accountNo: cheque.accountNo || '', status: 'held',
        note: cheque.note || note, createdAt: nowStamp(), date, fundId: fundId || fundForMethod('bank'),
        ownerName: cheque.ownerName || '',
      };
      stagePut('cheques', chequeRec);
    }

    const pay = {
      id: uid('pay'), no: await docNo(direction === 'in' ? 'receipt' : 'payment', date),
      direction, partyType, partyId, amount: amt, method, fundId: method === 'cheque' ? '' : (f?.id || fundForMethod(method)),
      date, refType, refId, note, chequeId: chequeRec?.id || '', createdAt: nowStamp(), user: safeUser(),
      isDemo: false,
    };
    stagePut('payments', pay);

    const lines = [];
    const partyAcct = partyType === 'supplier' ? CODES.ap : partyType === 'customer' ? CODES.ar : (targetAccount || CODES.others);
    const creditAcct = method === 'cheque'
      ? (direction === 'in' ? CODES.chequeIn : CODES.chequeOut)
      : method === 'barter'
        ? (direction === 'in' ? CODES.ap : CODES.ar)
        : (fund(pay.fundId)?.accountCode || CODES.cash);

    if (direction === 'in') {
      lines.push({ accountCode: creditAcct, debit: amt, desc: method === 'cheque' ? 'چک دریافتی' : 'وجه دریافتی', partyType, partyId });
      lines.push({ accountCode: partyAcct, credit: amt, desc: 'تسویه حساب', partyType, partyId });
    } else {
      lines.push({ accountCode: partyAcct, debit: amt, desc: 'تسویه حساب', partyType, partyId });
      lines.push({ accountCode: creditAcct, credit: amt, desc: method === 'cheque' ? 'چک پرداختی' : 'وجه پرداختی', partyType, partyId });
    }
    const entry = await postJournal({
      date,
      desc: note || `${direction === 'in' ? 'دریافت از' : 'پرداخت به'} ${partyName(partyType, partyId)} (${methodLabel(method)})`,
      refType: 'payment', refId: pay.id,
      lines,
      meta: { direction, partyType, partyId },
    });
    pay.journalId = entry.id;
    stagePut('payments', pay);
    // به‌روزرسانی مانده سند مرتبط (دریافت/پرداخت بابت فاکتور)
    if (refId && (refType === 'sale' || refType === 'purchase')) {
      const store = refType === 'sale' ? 'sales' : 'purchases';
      const doc = repo.get(store, refId);
      if (doc) {
        const paid = num(doc.paid) + amt;
        stagePut(store, { ...doc, paid, due: Math.max(0, num(doc.total) - paid) });
      }
    }
    if (chequeRec) stagePut('cheques', { ...chequeRec, paymentId: pay.id, journalId: entry.id });
    void offsetPartyType; void offsetPartyId;
    await logAction(direction === 'in' ? 'receipt' : 'payment', partyType, partyId, `${amt} — ${methodLabel(method)}`);
    return { payment: pay, cheque: chequeRec, journal: entry };
  });
}

export function partyName(partyType, partyId) {
  if (partyType === 'customer') return repo.get('customers', partyId)?.name || 'مشتری';
  if (partyType === 'supplier') return repo.get('suppliers', partyId)?.name || 'تأمین‌کننده';
  if (partyType === 'other') return 'سایر';
  return 'طرف حساب';
}

/* ---------------- چک‌ها ---------------- */

export function cheques() { return repo.all('cheques'); }

/** وصول چک: فقط در این مرحله پول به صندوق/بانک می‌آید */
export async function clearCheque(chequeId, { fundId, date = todayISO() } = {}) {
  const ch = repo.get('cheques', chequeId);
  assert(ch, 'چک یافت نشد');
  assert(['held', 'deposited'].includes(ch.status), 'این چک قبلاً تعیین تکلیف شده است');
  const f = fund(fundId || ch.fundId || fundForMethod('bank'));
  assert(f, 'حساب وصول چک را انتخاب کنید');
  return withTx(['cheques', 'journal'], async () => {
    const entry = await postJournal({
      date,
      desc: `وصول چک ${ch.no} — ${partyName(ch.partyType, ch.partyId)}`,
      refType: 'cheque', refId: ch.id,
      lines: ch.direction === 'received'
        ? [
          { accountCode: f.accountCode, debit: num(ch.amount), desc: `وصول چک ${ch.no}` },
          { accountCode: CODES.chequeIn, credit: num(ch.amount), desc: `چک ${ch.no}` },
        ]
        : [
          { accountCode: CODES.chequeOut, debit: num(ch.amount), desc: `پرداخت چک ${ch.no}` },
          { accountCode: f.accountCode, credit: num(ch.amount), desc: `چک ${ch.no}` },
        ],
    });
    const next = { ...ch, status: 'cleared', clearedAt: date, clearedFundId: f.id, clearJournalId: entry.id };
    stagePut('cheques', next);
    await logAction('cheque-clear', 'cheque', ch.id, `${ch.no} مبلغ ${ch.amount}`);
    return next;
  });
}

/** برگشت چک: اثر مالی معکوس می‌شود و بدهی/طلب برمی‌گردد */
export async function bounceCheque(chequeId, { date = todayISO(), reason = '' } = {}) {
  const ch = repo.get('cheques', chequeId);
  assert(ch, 'چک یافت نشد');
  assert(ch.status !== 'cleared' && ch.status !== 'cancelled', 'چک وصول‌شده قابل برگشت نیست؛ ابتدا سند وصول را بررسی کنید');
  return withTx(['cheques', 'journal'], async () => {
    const entry = await postJournal({
      date,
      desc: `برگشت چک ${ch.no}${reason ? ' — ' + reason : ''}`,
      refType: 'cheque', refId: ch.id,
      lines: ch.direction === 'received'
        ? [
          { accountCode: CODES.ar, debit: num(ch.amount), desc: 'برگشت چک دریافتی', partyType: 'customer', partyId: ch.partyId },
          { accountCode: CODES.chequeIn, credit: num(ch.amount), desc: `چک برگشتی ${ch.no}` },
        ]
        : [
          { accountCode: CODES.chequeOut, debit: num(ch.amount), desc: `چک برگشتی ${ch.no}` },
          { accountCode: CODES.ap, credit: num(ch.amount), desc: 'برگشت چک پرداختی', partyType: 'supplier', partyId: ch.partyId },
        ],
    });
    const next = { ...ch, status: 'returned', returnedAt: date, returnedReason: reason, bounceJournalId: entry.id };
    stagePut('cheques', next);
    await logAction('cheque-bounce', 'cheque', ch.id, `${ch.no} — ${reason}`);
    return next;
  });
}

/** ابطال/عودت چک پیش از وصول (بدون اثر نقدی؛ بدهی برمی‌گردد) */
export async function cancelCheque(chequeId, { date = todayISO(), reason = '' } = {}) {
  const ch = repo.get('cheques', chequeId);
  assert(ch, 'چک یافت نشد');
  assert(ch.status === 'held' || ch.status === 'deposited', 'تنها چک در جریان قابل ابطال است');
  return withTx(['cheques', 'journal'], async () => {
    const entry = await postJournal({
      date, desc: `ابطال چک ${ch.no}${reason ? ' — ' + reason : ''}`, refType: 'cheque', refId: ch.id,
      lines: ch.direction === 'received'
        ? [
          { accountCode: CODES.ar, debit: num(ch.amount), desc: 'ابطال چک دریافتی', partyType: 'customer', partyId: ch.partyId },
          { accountCode: CODES.chequeIn, credit: num(ch.amount) },
        ]
        : [
          { accountCode: CODES.chequeOut, debit: num(ch.amount) },
          { accountCode: CODES.ap, credit: num(ch.amount), partyType: 'supplier', partyId: ch.partyId },
        ],
    });
    const next = { ...ch, status: 'cancelled', cancelledAt: date, cancelledReason: reason, cancelJournalId: entry.id };
    stagePut('cheques', next);
    return next;
  });
}

/** چک‌های نزدیک/گذشته از سررسید */
export function dueCheques(days = 30) {
  const today = todayISO();
  return cheques()
    .filter((c) => ['held', 'deposited'].includes(c.status))
    .map((c) => ({ ...c, daysLeft: Math.round((new Date(c.dueDate) - new Date(today)) / 86400000) }))
    .filter((c) => c.daysLeft <= days)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/* ---------------- هزینه و درآمد ---------------- */

export async function recordExpense(data) {
  const { date = todayISO(), category = 'other', title = '', amount, method = 'cash', fundId, partyId = '', note = '', refType = 'expense', refId = '' } = data;
  const amt = toman(amount);
  assert(amt > 0, 'مبلغ هزینه باید بیشتر از صفر باشد');
  assert(title.trim(), 'شرح هزینه را وارد کنید');
  const cat = EXPENSE_CATEGORIES.find((c) => c.key === category) || EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
  return withTx(['expenses', 'journal'], async () => {
    const id = uid('exp');
    const f = fund(fundId || fundForMethod(method));
    const creditAcct = method === 'cheque' ? CODES.chequeOut : method === 'bank' || method === 'card' ? (fund(f?.id)?.accountCode || CODES.bank) : (fund(f?.id)?.accountCode || CODES.cash);
    const entry = await postJournal({
      date, desc: `${cat.name} — ${title}`, refType: 'expense', refId: id,
      lines: [
        { accountCode: cat.code, debit: amt, desc: title },
        { accountCode: creditAcct, credit: amt, desc: `پرداخت ${methodLabel(method)}` },
      ],
    });
    const rec = {
      id, no: await docNo('expense', date), date, category: category, categoryName: cat.name,
      title: title.trim(), amount: amt, method, fundId: method === 'cheque' ? '' : (f?.id || ''), partyId, note,
      journalId: entry.id, createdAt: nowStamp(), user: safeUser(),
    };
    stagePut('expenses', rec);
    await logAction('expense', 'expense', id, `${cat.name} — ${amt}`);
    return rec;
  });
}

export async function recordIncome(data) {
  const { date = todayISO(), title = '', amount, method = 'cash', fundId, note = '', accountCode = CODES.otherIncome } = data;
  const amt = toman(amount);
  assert(amt > 0, 'مبلغ درآمد باید بیشتر از صفر باشد');
  assert(title.trim(), 'شرح درآمد را وارد کنید');
  return withTx(['incomes', 'journal'], async () => {
    const id = uid('inc');
    const f = fund(fundId || fundForMethod(method));
    const debitAcct = fund(f?.id)?.accountCode || CODES.cash;
    const entry = await postJournal({
      date, desc: title, refType: 'income', refId: id,
      lines: [
        { accountCode: debitAcct, debit: amt, desc: methodLabel(method) },
        { accountCode, credit: amt, desc: title },
      ],
    });
    const rec = { id, no: await docNo('income', date), date, title: title.trim(), amount: amt, method, fundId: f?.id || '', note, journalId: entry.id, createdAt: nowStamp(), user: safeUser() };
    stagePut('incomes', rec);
    return rec;
  });
}

/* ---------------- گزارش‌های مالی پایه ---------------- */

/** سود و زیان بازه */
export function profitAndLoss(from, to) {
  const rows = accountMovements({ from, to });
  const pick = (prefixes) => rows.filter((r) => prefixes.some((p) => r.code.startsWith(p)));
  const revenue = pick(['41']).reduce((s, r) => s + (num(r.credit) - num(r.debit)), 0);
  const salesRev = rows.filter((r) => r.code === CODES.sales).reduce((s, r) => s + num(r.credit) - num(r.debit), 0);
  const salesRet = rows.filter((r) => r.code === CODES.salesReturn).reduce((s, r) => s + num(r.debit) - num(r.credit), 0);
  const serviceRev = rows.filter((r) => r.code === CODES.serviceRevenue).reduce((s, r) => s + num(r.credit) - num(r.debit), 0);
  const cogs = rows.filter((r) => r.code === CODES.cogs).reduce((s, r) => s + num(r.debit) - num(r.credit), 0);
  const serviceCost = rows.filter((r) => r.code === CODES.serviceCost).reduce((s, r) => s + num(r.debit) - num(r.credit), 0);
  const expenses = rows.filter((r) => r.code.startsWith('6')).reduce((s, r) => s + num(r.debit) - num(r.credit), 0);
  const waste = rows.filter((r) => r.code === CODES.waste).reduce((s, r) => s + num(r.debit) - num(r.credit), 0);
  const totalCost = rows.filter((r) => r.code.startsWith('5')).reduce((s, r) => s + num(r.debit) - num(r.credit), 0);
  const gross = revenue - cogs - serviceCost;
  const operating = revenue - totalCost - expenses;
  const tax = 0;
  return {
    from, to, revenue, salesRev, salesRet, serviceRev, cogs, serviceCost, waste, expenses,
    grossProfit: gross, operatingProfit: operating, netProfit: operating - tax,
    margin: revenue > 0 ? (gross / revenue) * 100 : 0,
    rows: rows.filter((r) => num(r.debit) || num(r.credit)),
  };
}

/** تراز آزمایشی */
export function trialBalance(from, to) {
  const rows = accountMovements({ from, to }).filter((r) => num(r.debit) || num(r.credit));
  const totalDr = rows.reduce((s, r) => s + num(r.debit), 0);
  const totalCr = rows.reduce((s, r) => s + num(r.credit), 0);
  return { rows, totalDr, totalCr, balanced: totalDr === totalCr };
}

/** ترازنامه تا تاریخ */
export function balanceSheet(to = todayISO()) {
  const rows = accountMovements({ to });
  const sumType = (type) => rows.filter((r) => r.type === type).reduce((s, r) => s + num(r.balance), 0);
  const assets = sumType('asset');
  const liabilities = sumType('liability');
  const equity = sumType('equity');
  const pl = profitAndLoss('1900-01-01', to);
  const profit = pl.netProfit;
  return { to, assets, liabilities, equity, profit, equityTotal: equity + profit, diff: assets - (liabilities + equity + profit), rows };
}

/** گردش نقدینگی */
export function cashFlow(from, to) {
  const fs = fundsBalances();
  const rows = journal().filter((j) => !from || j.date >= from).filter((j) => !to || j.date <= to);
  const codes = fs.map((f) => f.accountCode);
  let inflow = 0, outflow = 0;
  for (const j of rows) for (const l of j.lines) {
    if (!codes.includes(l.accountCode)) continue;
    inflow += num(l.debit);
    outflow += num(l.credit);
  }
  return { from, to, inflow, outflow, net: inflow - outflow, balances: fs };
}

/** دفتر تفصیلی یک حساب */
export function ledger(code, from, to) {
  const out = [];
  for (const j of journal()) {
    if (from && j.date < from) continue;
    if (to && j.date > to) continue;
    for (const l of j.lines) {
      if (l.accountCode !== code) continue;
      out.push({ date: j.date, no: j.no, desc: l.desc || j.desc, debit: num(l.debit), credit: num(l.credit), refType: j.refType, refId: j.refId, entryId: j.id });
    }
  }
  return out.sort((a, b) => (a.date === b.date ? String(a.no).localeCompare(String(b.no)) : a.date < b.date ? -1 : 1));
}
