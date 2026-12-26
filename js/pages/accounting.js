/* ============================================================
   CHAW COFFEE — حسابداری: صندوق، بانک، دریافت/پرداخت، چک، هزینه، دفترها
   ============================================================ */

import { repo } from '../core/db.js';
import { money, fmt, num, toFa, esc, sortBy, todayISO, inRange, pct } from '../core/utils.js';
import { jDate, jDateLong, presetRange, parseDateInput } from '../core/jalaali.js';
import {
  icon, card, kpi, table, field, openModal, closeModal, toast, guard, initInputs, fv, fnum, pickValue,
  pageHead, emptyState, printHTML, confirmDialog, dateValue, rangeFilter, bindRange, optionsFrom,
} from '../ui/components.js';
import { moneyToWords } from '../core/money.js';
import {
  accounts, journal, funds, fund, fundBalance, fundsBalances, totalCash, saveFund, saveAccount, deactivateAccount,
  transferFunds, recordPayment, PAY_METHODS, methodLabel, fundForMethod, cheques, clearCheque, bounceCheque,
  cancelCheque, dueCheques, recordExpense, recordIncome, profitAndLoss, trialBalance, balanceSheet, cashFlow,
  ledger, accountMovements, partyName, reverseJournalByRef,
} from '../services/accounting.js';
import { EXPENSE_CATEGORIES, TYPES } from '../core/accounts.js';
import { customers, suppliers, partyBalance } from '../services/parties.js';
import { getSettings } from '../services/settings.js';
import { exportReportExcel, reportPrintHTML } from '../ui/excel.js';
import { groupedBars } from '../ui/charts.js';

const typeLabel = (t) => TYPES[t]?.label || t;
const accountLabel = (code) => {
  const a = repo.get('accounts', code);
  return a ? `${a.code} — ${a.name}` : code;
};
const postableAccounts = () => accounts().filter((a) => a.active !== false && !a.group);
const fmtPeriod = (r) => `${jDate(r.from)} تا ${jDate(r.to)}`;

/* ---------------- نمای کلی ---------------- */
function overviewView() {
  const range = presetRange('month');
  const pl = profitAndLoss(range.from, range.to);
  const cf = cashFlow(range.from, range.to);
  const fundsList = fundsBalances();
  const ar = accountMovements().find((r) => r.code === '1103');
  const ap = accountMovements().find((r) => r.code === '2101');
  const exp = repo.all('expenses').filter((e) => inRange(e.date, range.from, range.to));
  const inc = repo.all('incomes').filter((e) => inRange(e.date, range.from, range.to));
  const due = dueCheques(14);
  const months = lastMonths(6);
  const chart = groupedBars(
    months.map((m) => m.label),
    [
      { name: 'درآمد', color: '#27845D', data: months.map((m) => m.pl.revenue) },
      { name: 'هزینه', color: '#D9534F', data: months.map((m) => m.pl.operatingExpense + m.pl.cogs) },
    ],
  );
  return `
  ${pageHead({ title: 'حسابداری', sub: 'صندوق، بانک، دریافت و پرداخت، چک و دفاتر',
    actions: `<a class="btn btn-sm btn-ghost" href="#/accounting/journal">${icon('book', 14)} دفتر روزنامه</a>
      <a class="btn btn-sm btn-primary" href="#/accounting/receipt">${icon('download', 14)} دریافت جدید</a>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'موجودی نقد و بانک', value: money(totalCash()), unit: 'تومان', icon: 'wallet', tone: 'coffee', hint: `${toFa(fundsList.length)} حساب` })}
    ${kpi({ label: 'مطالبات از مشتریان', value: money(Math.max(0, num(ar?.balance))), unit: 'تومان', icon: 'arrow', tone: 'gold' })}
    ${kpi({ label: 'بدهی به تأمین‌کنندگان', value: money(Math.max(0, num(ap?.balance))), unit: 'تومان', icon: 'truck', tone: 'danger' })}
    ${kpi({ label: 'سود خالص ماه', value: money(pl.netProfit), unit: 'تومان', icon: 'trend', tone: pl.netProfit >= 0 ? 'success' : 'danger', hint: fmtPeriod(range) })}
  </div>
  <div class="grid" style="grid-template-columns:minmax(0,1.4fr) minmax(280px,1fr);align-items:start" class="section">
    <div class="stack">
      ${card({ title: 'درآمد و هزینه ۶ ماه اخیر', sub: 'بر مبنای اسناد حسابداری', body: chart })}
      ${card({
    title: 'گردش حساب‌های نقدی', body: table({
      columns: [
        { key: 'name', label: 'حساب' },
        { key: 'type', label: 'نوع', render: (r) => r.type === 'bank' ? 'بانک' : 'صندوق' },
        { key: 'bankName', label: 'بانک', render: (r) => esc(r.bankName || '—') },
        { key: 'cardNo', label: 'کارت', render: (r) => `<span dir="ltr" class="small">${esc(r.cardNo || '—')}</span>` },
        { key: 'balance', label: 'موجودی', render: (r) => `<b>${money(r.balance)}</b>` },
      ], rows: fundsList,
    }),
  })}
      ${card({
    title: 'آخرین اسناد', actions: `<a class="btn btn-sm btn-ghost" href="#/accounting/journal">همه</a>`,
    body: table({
      columns: [
        { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
        { key: 'desc', label: 'شرح' }, { key: 'amount', label: 'مبلغ', type: 'money' },
        { key: 'refType', label: 'منبع' },
      ],
      rows: sortBy(journal(), (j) => `${j.date}-${j.no}`, -1).slice(0, 8).map((j) => ({ ...j, amount: j.lines.reduce((s, l) => s + num(l.debit), 0) })),
      rowHref: (r) => `#/accounting/journal?entry=${r.id}`, dense: true,
    }),
  })}
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>خلاصه سود و زیان</h3><div class="spacer"></div><span class="small muted">${fmtPeriod(range)}</span></div>
        <div class="stack small">
          <div class="row between"><span class="muted">درآمد فروش و خدمات</span><span>${money(pl.revenue)}</span></div>
          <div class="row between"><span class="muted">بهای تمام‌شده</span><span>− ${money(pl.cogs + pl.serviceCost)}</span></div>
          <div class="row between" style="border-top:1px solid var(--line);padding-top:4px"><b>سود ناخالص</b><b>${money(pl.grossProfit)}</b></div>
          <div class="row between"><span class="muted">هزینه‌های عملیاتی</span><span>− ${money(pl.operatingExpense)}</span></div>
          <div class="row between" style="border-top:1px solid var(--line);padding-top:4px"><b>سود عملیاتی</b><b>${money(pl.operatingProfit)}</b></div>
          <div class="row between"><span class="muted">خالص سایر درآمد/هزینه</span><span>${money(pl.other)}</span></div>
          <div class="row between" style="border-top:1px solid var(--line);padding-top:4px"><b>سود خالص</b><b style="color:var(--success)">${money(pl.netProfit)}</b></div>
        </div>
        <a class="btn btn-sm btn-ghost btn-block" style="margin-top:10px" href="#/reports/profit-loss">گزارش کامل</a>
      </div>
      <div class="card"><div class="card-head"><h3>جریان نقدی دوره</h3></div>
        <div class="stack small">
          <div class="row between"><span class="muted">ورودی</span><b style="color:var(--success)">${money(cf.inflow)}</b></div>
          <div class="row between"><span class="muted">خروجی</span><b style="color:var(--danger)">${money(cf.outflow)}</b></div>
          <div class="row between"><span class="muted">خالص</span><b>${money(cf.net)}</b></div>
        </div></div>
      <div class="card"><div class="card-head"><h3>چک‌های سررسید ۱۴ روز</h3><div class="spacer"></div><a class="btn btn-sm btn-ghost" href="#/accounting/cheques">همه</a></div>
        ${due.length ? due.slice(0, 6).map((c) => `<div class="row between" style="padding:4px 0;border-bottom:1px dashed var(--line)">
          <span class="small">${c.direction === 'received' ? 'دریافتی' : 'پرداختی'} — ${esc(c.no)} <span class="muted">${jDate(c.dueDate)}</span></span>
          <b class="small">${money(c.amount)}</b></div>`).join('') : '<div class="small muted">چکی در این بازه نیست.</div>'}
      </div>
      <div class="card"><div class="card-head"><h3>میان‌برهای سریع</h3></div>
        <div class="pill-list">
          <a class="chip" href="#/accounting/receipt">دریافت</a><a class="chip" href="#/accounting/payment">پرداخت</a>
          <a class="chip" href="#/accounting/expenses">هزینه</a><a class="chip" href="#/accounting/incomes">درآمد</a>
          <a class="chip" href="#/accounting/trial">تراز آزمایشی</a><a class="chip" href="#/accounting/balance-sheet">ترازنامه</a>
          <a class="chip" href="#/accounting/accounts">کدینگ حساب‌ها</a>
        </div></div>
    </div>
  </div>`;
}

function lastMonths(n) {
  const out = [];
  let from = todayISO();
  for (let i = 0; i < n; i++) {
    const d = new Date(from);
    d.setMonth(d.getMonth() - i);
    const r = presetRange('month', d.toISOString().slice(0, 10));
    out.unshift({ ...r, label: jDate(r.from).slice(0, 7), pl: profitAndLoss(r.from, r.to) });
  }
  return out;
}

/* ---------------- صندوق / بانک ---------------- */
function fundsView(kind) {
  const list = fundsBalances().filter((f) => (kind === 'bank' ? f.type === 'bank' : f.type === 'cash'));
  const total = list.reduce((s, f) => s + num(f.balance), 0);
  const moves = sortBy(journal().filter((j) => j.refType === 'fundTransfer'), (j) => j.date, -1);
  const title = kind === 'bank' ? 'بانک‌ها' : 'صندوق';
  return `
  ${pageHead({ title, sub: kind === 'bank' ? 'حساب‌های بانکی، کارت‌ها و انتقال وجه' : 'صندوق نقدی و تنخواه', back: '#/accounting',
    actions: `<button class="btn btn-sm btn-ghost" data-new-fund>${icon('plus', 14)} حساب جدید</button>
      <button class="btn btn-sm btn-ghost" data-transfer>${icon('arrow', 14)} انتقال وجه</button>
      ${kind === 'cash' ? `<button class="btn btn-sm btn-primary" data-exp>${icon('receipt', 14)} هزینه نقدی</button>` : ''}` })}
  <div class="grid grid-3 section">
    ${kpi({ label: `جمع ${title}`, value: money(total), unit: 'تومان', icon: kind === 'bank' ? 'card' : 'wallet', tone: 'coffee' })}
    ${kpi({ label: 'تعداد حساب', value: toFa(list.length), unit: 'حساب', icon: 'book' })}
    ${kpi({ label: 'انتقال‌های دوره', value: toFa(moves.length), unit: 'سند', icon: 'arrow', tone: 'info' })}
  </div>
  <div class="grid grid-2 section">
    ${list.map((f) => `<div class="card">
      <div class="card-head"><h3>${esc(f.name)}</h3><div class="spacer"></div><button class="btn btn-sm btn-ghost" data-edit-fund="${f.id}">${icon('edit', 13)}</button></div>
      <div class="row between" style="align-items:baseline"><span class="small muted">موجودی</span><b style="font-size:20px">${money(f.balance)} <span class="small muted">تومان</span></b></div>
      <div class="stack small" style="margin-top:8px">
        ${f.bankName ? `<div class="row between"><span class="muted">بانک</span><span>${esc(f.bankName)}</span></div>` : ''}
        ${f.cardNo ? `<div class="row between"><span class="muted">کارت</span><span dir="ltr">${esc(f.cardNo)}</span></div>` : ''}
        ${f.accountNo ? `<div class="row between"><span class="muted">حساب</span><span dir="ltr">${esc(f.accountNo)}</span></div>` : ''}
        <div class="row between"><span class="muted">مانده افتتاحیه</span><span>${money(f.openingBalance)}</span></div>
        <div class="row between"><span class="muted">کد حساب</span><span>${esc(f.accountCode)}</span></div>
      </div>
      <div class="btn-row" style="margin-top:10px"><a class="btn btn-sm btn-ghost" href="#/accounting/ledger?account=${f.accountCode}">دفتر معین</a>
        <button class="btn btn-sm btn-ghost" data-fund-moves="${f.id}">گردش</button></div>
    </div>`).join('') || emptyState({ title: 'حسابی ثبت نشده', text: 'با دکمه «حساب جدید» اولین صندوق/بانک را بسازید.' })}
  </div>
  ${moves.length ? `<div class="section">${card({
    title: 'انتقال‌های وجه', body: table({
      columns: [
        { key: 'date', label: 'تاریخ', type: 'date' }, { key: 'desc', label: 'شرح' },
        { key: 'amount', label: 'مبلغ', type: 'money' },
      ], rows: moves.map((m) => ({ ...m, amount: m.lines.reduce((s, l) => s + num(l.debit), 0) })), dense: true,
    }),
  })}</div>` : ''}`;
}

function fundMovesModal(fundId) {
  const f = fund(fundId);
  const rows = [];
  for (const j of sortBy(journal(), (x) => `${x.date}-${x.no}`, 1)) {
    for (const l of j.lines) {
      if (l.accountCode !== f.accountCode) continue;
      rows.push({ date: j.date, no: j.no, desc: l.desc || j.desc, debit: l.debit, credit: l.credit });
    }
  }
  let run = num(f.openingBalance);
  const data = rows.map((r) => { run += num(r.debit) - num(r.credit); return { ...r, balance: run }; });
  openModal({
    title: `گردش ${f.name}`, size: 'wide',
    body: table({
      columns: [
        { key: 'date', label: 'تاریخ', type: 'date' }, { key: 'no', label: 'سند' }, { key: 'desc', label: 'شرح' },
        { key: 'debit', label: 'واریز', type: 'money' }, { key: 'credit', label: 'برداشت', type: 'money' },
        { key: 'balance', label: 'مانده', type: 'money' },
      ], rows: data, dense: true, empty: 'گردشی ندارد',
    }),
    footer: `<button class="btn btn-ghost" data-close>بستن</button>`,
  });
}

function fundModal(rec, done) {
  const kind = rec?.type || 'cash';
  openModal({
    title: rec ? `ویرایش ${rec.name}` : 'حساب نقدی/بانکی جدید', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      ${field({ label: 'نام حساب', name: 'fName', value: rec?.name, required: true, placeholder: kind === 'bank' ? 'بانک ملت — جاری' : 'صندوق فروشگاه' })}
      <label class="fld"><span>نوع</span><select class="sel" name="fType">
        <option value="cash" ${kind === 'cash' ? 'selected' : ''}>صندوق / تنخواه</option>
        <option value="bank" ${kind === 'bank' ? 'selected' : ''}>حساب بانکی</option></select></label>
      ${field({ label: 'نام بانک', name: 'fBank', value: rec?.bankName })}
      ${field({ label: 'شماره کارت', name: 'fCard', value: rec?.cardNo, dir: 'ltr' })}
      ${field({ label: 'شماره حساب', name: 'fAcc', value: rec?.accountNo, dir: 'ltr' })}
      ${field({ label: 'مانده افتتاحیه', name: 'fOpening', value: rec?.openingBalance ?? 0, type: 'money' })}
      <div class="hint">حساب جدید یک کد معین زیر «بانک‌ها» یا «صندوق» ایجاد می‌کند و مانده افتتاحیه سند حسابداری می‌شود.</div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="fSave">ذخیره</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#fSave').addEventListener('click', () => guard(async () => {
    const saved = await saveFund({
      id: rec?.id, name: fv(root, 'fName'), type: fv(root, 'fType'), bankName: fv(root, 'fBank'),
      cardNo: fv(root, 'fCard'), accountNo: fv(root, 'fAcc'), openingBalance: fnum(root, 'fOpening'),
    });
    closeModal(); toast('حساب ذخیره شد', 'success');
    if (done) done(saved); else { const { renderRoute } = await import('../app.js'); renderRoute(); }
  }, null));
}

function transferModal(done) {
  const list = fundsBalances();
  openModal({
    title: 'انتقال وجه بین حساب‌ها', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <label class="fld"><span>از حساب</span><select class="sel" id="tfFrom">${list.map((f) => `<option value="${f.id}">${esc(f.name)} (${money(f.balance)})</option>`).join('')}</select></label>
      <label class="fld"><span>به حساب</span><select class="sel" id="tfTo">${list.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>
      <label class="fld"><span>مبلغ</span><input class="inp money" inputmode="numeric" data-money id="tfAmount"></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="tfDate" value="${jDate(todayISO(), false)}"></label>
      ${field({ label: 'توضیح', name: 'tfNote', placeholder: 'واریز به حساب جاری' })}
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="tfSave">ثبت انتقال</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#tfSave').addEventListener('click', () => guard(async () => {
    await transferFunds({
      fromFundId: root.querySelector('#tfFrom').value, toFundId: root.querySelector('#tfTo').value,
      amount: fnum(root, 'tfAmount'), date: dateValue(root, 'tfDate'), note: fv(root, 'tfNote'),
    });
    closeModal(); toast('انتقال ثبت شد', 'success');
    if (done) done(); else { const { renderRoute } = await import('../app.js'); renderRoute(); }
  }, null));
}

/* ---------------- دریافت / پرداخت ---------------- */
function receiptView() {
  const list = sortBy(journal().filter((j) => j.refType === 'payment'), (j) => `${j.date}`, -1);
  const pays = sortBy(repo.all('payments').filter((p) => p.direction === 'in'), (p) => `${p.date}`, -1);
  return `
  ${pageHead({ title: 'دریافت وجه', sub: 'کاهش مطالبات مشتری — نه فروش جدید', back: '#/accounting',
    actions: `<button class="btn btn-sm btn-primary" data-new-receipt>${icon('plus', 14)} دریافت جدید</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'تعداد دریافت', value: toFa(pays.length), unit: 'سند', icon: 'download' })}
    ${kpi({ label: 'جمع دریافت‌ها', value: money(pays.reduce((s, p) => s + num(p.amount), 0)), unit: 'تومان', icon: 'wallet', tone: 'success' })}
    ${kpi({ label: 'نقد و بانک', value: money(totalCash()), unit: 'تومان', icon: 'card', tone: 'gold' })}
  </div>
  ${table({
    columns: [
      { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'partyId', label: 'طرف حساب', render: (r) => esc(partyName(r.partyType, r.partyId)) },
      { key: 'method', label: 'روش', render: (r) => `<span class="badge info">${methodLabel(r.method)}</span>` },
      { key: 'amount', label: 'مبلغ', type: 'money' },
      { key: 'note', label: 'شرح' },
    ],
    rows: pays, empty: 'دریافتی ثبت نشده',
  })}`;
}

function paymentView() {
  const pays = sortBy(repo.all('payments').filter((p) => p.direction === 'out'), (p) => `${p.date}`, -1);
  return `
  ${pageHead({ title: 'پرداخت وجه', sub: 'تسویه تأمین‌کنندگان و پرداخت‌های متفرقه', back: '#/accounting',
    actions: `<button class="btn btn-sm btn-primary" data-new-payment>${icon('plus', 14)} پرداخت جدید</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'تعداد پرداخت', value: toFa(pays.length), unit: 'سند', icon: 'arrow' })}
    ${kpi({ label: 'جمع پرداخت‌ها', value: money(pays.reduce((s, p) => s + num(p.amount), 0)), unit: 'تومان', icon: 'wallet', tone: 'danger' })}
    ${kpi({ label: 'بدهی تأمین‌کنندگان', value: money(suppliers().reduce((s, x) => s + Math.max(0, partyBalance('supplier', x.id)), 0)), unit: 'تومان', icon: 'truck' })}
  </div>
  ${table({
    columns: [
      { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'partyId', label: 'طرف حساب', render: (r) => esc(partyName(r.partyType, r.partyId)) },
      { key: 'method', label: 'روش', render: (r) => `<span class="badge">${methodLabel(r.method)}</span>` },
      { key: 'amount', label: 'مبلغ', type: 'money' },
      { key: 'note', label: 'شرح' },
    ],
    rows: pays, empty: 'پرداختی ثبت نشده',
  })}`;
}

function receiptModal() {
  const list = customers().filter((c) => c.active !== false);
  openModal({
    title: 'دریافت وجه از مشتری', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <label class="fld"><span>مشتری</span><select class="sel" id="rvParty">${list.map((c) => `<option value="${c.id}">${esc(c.name)} — بدهی ${money(partyBalance('customer', c.id))}</option>`).join('')}</select></label>
      <label class="fld"><span>روش</span><select class="sel" id="rvMethod">${PAY_METHODS.map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
      <label class="fld"><span>حساب</span><select class="sel" id="rvFund">${fundsBalances().map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>
      <label class="fld"><span>مبلغ</span><input class="inp money" inputmode="numeric" data-money id="rvAmount"></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="rvDate" value="${jDate(todayISO(), false)}"></label>
      <div id="rvCheque" style="display:none" class="form-grid">
        <label class="fld"><span>شماره چک</span><input class="inp" id="rvNo" dir="ltr"></label>
        <label class="fld"><span>سررسید</span><input class="inp" data-jdate id="rvDue"></label>
      </div>
      ${field({ label: 'توضیح', name: 'rvNote', value: 'دریافت از مشتری' })}
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="rvSave">ثبت دریافت</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const m = root.querySelector('#rvMethod');
  m.addEventListener('change', () => { root.querySelector('#rvCheque').style.display = m.value === 'cheque' ? 'grid' : 'none'; });
  root.querySelector('#rvParty').addEventListener('change', (e) => {
    root.querySelector('#rvAmount').value = toFa(fmt(Math.max(0, partyBalance('customer', e.target.value))));
  });
  root.querySelector('#rvSave').addEventListener('click', () => guard(async () => {
    const method = m.value;
    const data = {
      direction: 'in', partyType: 'customer', partyId: root.querySelector('#rvParty').value,
      amount: fnum(root, 'rvAmount'), method, fundId: root.querySelector('#rvFund').value,
      date: dateValue(root, 'rvDate'), refType: 'manual', note: fv(root, 'rvNote'),
    };
    if (method === 'cheque') {
      const due = dateValue(root, 'rvDue');
      if (!due) throw new Error('تاریخ سررسید چک لازم است');
      data.cheque = { no: root.querySelector('#rvNo').value.trim(), dueDate: due };
      data.fundId = '';
    }
    await recordPayment(data);
    closeModal(); toast('دریافت ثبت شد', 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}

function paymentModal() {
  openModal({
    title: 'پرداخت وجه', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <label class="fld"><span>نوع طرف حساب</span><select class="sel" id="pvType"><option value="supplier">تأمین‌کننده</option><option value="other">سایر / متفرقه</option></select></label>
      <label class="fld"><span>طرف حساب</span><select class="sel" id="pvParty">${suppliers().map((s) => `<option value="${s.id}">${esc(s.name)} — بدهی ${money(partyBalance('supplier', s.id))}</option>`).join('')}</select></label>
      <label class="fld"><span>روش</span><select class="sel" id="pvMethod">${PAY_METHODS.filter((m) => m.key !== 'barter').map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
      <label class="fld"><span>حساب</span><select class="sel" id="pvFund">${fundsBalances().map((f) => `<option value="${f.id}">${esc(f.name)} (${money(f.balance)})</option>`).join('')}</select></label>
      <label class="fld"><span>مبلغ</span><input class="inp money" inputmode="numeric" data-money id="pvAmount"></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate id="pvDate" value="${jDate(todayISO(), false)}"></label>
      <div id="pvCheque" style="display:none" class="form-grid">
        <label class="fld"><span>شماره چک</span><input class="inp" id="pvNo" dir="ltr"></label>
        <label class="fld"><span>سررسید</span><input class="inp" data-jdate id="pvDue"></label>
      </div>
      ${field({ label: 'توضیح', name: 'pvNote', value: 'پرداخت به تأمین‌کننده' })}
      <div class="hint">پرداخت بدهی، هزینه جدید نیست و در سود و زیان اثر ندارد.</div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="pvSave">ثبت پرداخت</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const m = root.querySelector('#pvMethod');
  m.addEventListener('change', () => { root.querySelector('#pvCheque').style.display = m.value === 'cheque' ? 'grid' : 'none'; });
  root.querySelector('#pvParty').addEventListener('change', (e) => {
    root.querySelector('#pvAmount').value = toFa(fmt(Math.max(0, partyBalance('supplier', e.target.value))));
  });
  root.querySelector('#pvSave').addEventListener('click', () => guard(async () => {
    const method = m.value;
    const type = root.querySelector('#pvType').value;
    const data = {
      direction: 'out', partyType: type, partyId: root.querySelector('#pvParty').value,
      amount: fnum(root, 'pvAmount'), method, fundId: root.querySelector('#pvFund').value,
      date: dateValue(root, 'pvDate'), refType: 'manual', note: fv(root, 'pvNote'),
    };
    if (method === 'cheque') {
      const due = dateValue(root, 'pvDue');
      if (!due) throw new Error('تاریخ سررسید چک لازم است');
      data.cheque = { no: root.querySelector('#pvNo').value.trim(), dueDate: due };
      data.fundId = '';
    }
    await recordPayment(data);
    closeModal(); toast('پرداخت ثبت شد', 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}

/* ---------------- چک‌ها ---------------- */
function chequesView() {
  const statusMap = { held: 'نزد ما (در جریان)', deposited: 'سپرده به بانک', cleared: 'وصول‌شده', bounced: 'برگشتی', cancelled: 'ابطال‌شده' };
  const all = cheques();
  const received = all.filter((c) => c.direction === 'received');
  const payable = all.filter((c) => c.direction === 'payable');
  const held = all.filter((c) => ['held', 'deposited'].includes(c.status));
  return `
  ${pageHead({ title: 'چک‌ها', sub: 'چرخه واقعی: صدور/دریافت ← وصول ← برگشت یا ابطال', back: '#/accounting',
    actions: `<button class="btn btn-sm btn-ghost" data-new-cheque>${icon('plus', 14)} ثبت چک جدید</button>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'چک‌های دریافتی در جریان', value: money(received.filter((c) => ['held', 'deposited'].includes(c.status)).reduce((s, c) => s + num(c.amount), 0)), unit: 'تومان', icon: 'download', tone: 'gold' })}
    ${kpi({ label: 'چک‌های پرداختی در جریان', value: money(payable.filter((c) => ['held', 'deposited'].includes(c.status)).reduce((s, c) => s + num(c.amount), 0)), unit: 'تومان', icon: 'arrow', tone: 'danger' })}
    ${kpi({ label: 'وصول‌شده', value: money(all.filter((c) => c.status === 'cleared').reduce((s, c) => s + num(c.amount), 0)), unit: 'تومان', icon: 'check', tone: 'success' })}
    ${kpi({ label: 'برگشتی / ابطال', value: toFa(all.filter((c) => ['bounced', 'cancelled'].includes(c.status)).length), unit: 'فقره', icon: 'alert', tone: 'danger' })}
  </div>
  <div class="card" style="padding:12px;margin-bottom:12px">
    <div class="row">
      <input class="inp" id="chSearch" placeholder="شماره چک، طرف حساب یا بانک…" style="max-width:280px">
      <select aria-label="نوع چک" class="sel" id="chDir" style="max-width:180px"><option value="">همه چک‌ها</option><option value="received">دریافتی</option><option value="payable">پرداختی</option></select>
      <select aria-label="وضعیت چک" class="sel" id="chStatus" style="max-width:190px"><option value="">همه وضعیت‌ها</option>${Object.entries(statusMap).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <span class="small muted" style="margin-inline-start:auto">${toFa(held.length)} چک در جریان</span>
    </div>
  </div>
  <div id="chTable"></div>`;
}

function chequesTable(rows, statusMap) {
  return table({
    columns: [
      { key: 'no', label: 'شماره چک', render: (r) => `<span dir="ltr">${esc(r.no || '—')}</span>` },
      { key: 'direction', label: 'نوع', render: (r) => `<span class="badge ${r.direction === 'received' ? 'success' : 'gold'}">${r.direction === 'received' ? 'دریافتی' : 'پرداختی'}</span>` },
      { key: 'partyId', label: 'طرف حساب', render: (r) => esc(partyName(r.partyType, r.partyId)) },
      { key: 'bankName', label: 'بانک' },
      { key: 'amount', label: 'مبلغ', type: 'money' },
      { key: 'date', label: 'تاریخ', type: 'date' },
      { key: 'dueDate', label: 'سررسید', render: (r) => { const days = Math.round((new Date(r.dueDate) - new Date(todayISO())) / 864e5); return `<span>${jDate(r.dueDate)}</span> ${['held', 'deposited'].includes(r.status) ? `<span class="badge ${days < 0 ? 'danger' : days < 7 ? 'gold' : 'info'}">${toFa(days)} روز</span>` : ''}`; } },
      { key: 'status', label: 'وضعیت', render: (r) => `<span class="badge ${r.status === 'cleared' ? 'success' : r.status === 'bounced' || r.status === 'cancelled' ? 'danger' : 'info'}">${statusMap[r.status] || r.status}</span>` },
      { key: 'act', label: 'اقدام', render: (r) => ['held', 'deposited'].includes(r.status) ? `<div class="row" style="gap:3px">
        <button class="btn btn-sm btn-ghost" data-clear="${r.id}">وصول</button>
        <button class="btn btn-sm btn-danger" data-bounce="${r.id}">برگشت</button>
        <button class="btn btn-sm btn-ghost" data-cancel="${r.id}">ابطال</button></div>` : '—' },
    ],
    rows, empty: 'چکی ثبت نشده',
  });
}

function chequeModal() {
  openModal({
    title: 'ثبت چک', sub: 'چک تا زمان وصول، پول نقد محسوب نمی‌شود', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <label class="fld"><span>نوع چک</span><select class="sel" id="ckDir"><option value="in">دریافتی از مشتری</option><option value="out">پرداختی به تأمین‌کننده</option></select></label>
      <label class="fld"><span>طرف حساب</span><select class="sel" id="ckParty">${customers().map((c) => `<option value="${c.id}" data-type="customer">${esc(c.name)}</option>`).join('')}${suppliers().map((s) => `<option value="${s.id}" data-type="supplier">${esc(s.name)}</option>`).join('')}</select></label>
      ${field({ label: 'شماره چک', name: 'ckNo', dir: 'ltr' })}
      ${field({ label: 'بانک', name: 'ckBank' })}
      <label class="fld"><span>مبلغ</span><input class="inp money" inputmode="numeric" data-money id="ckAmount"></label>
      <label class="fld"><span>سررسید</span><input class="inp" data-jdate id="ckDue"></label>
      <label class="fld"><span>تاریخ ثبت</span><input class="inp" data-jdate id="ckDate" value="${jDate(todayISO(), false)}"></label>
      ${field({ label: 'توضیح', name: 'ckNote' })}
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="ckSave">ثبت چک</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#ckSave').addEventListener('click', () => guard(async () => {
    const dir = root.querySelector('#ckDir').value;
    const opt = root.querySelector('#ckParty').selectedOptions[0];
    const due = dateValue(root, 'ckDue');
    if (!due) throw new Error('تاریخ سررسید الزامی است');
    await recordPayment({
      direction: dir, partyType: opt.dataset.type, partyId: opt.value,
      amount: fnum(root, 'ckAmount'), method: 'cheque', date: dateValue(root, 'ckDate'),
      cheque: { no: fv(root, 'ckNo'), dueDate: due, bankName: fv(root, 'ckBank') },
      refType: 'manual', note: fv(root, 'ckNote'),
    });
    closeModal(); toast('چک ثبت شد', 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}

/* ---------------- هزینه و درآمد ---------------- */
function expensesView() {
  const range = presetRange('month');
  const list = sortBy(repo.all('expenses'), (e) => `${e.date}`, -1);
  const inPeriod = list.filter((e) => inRange(e.date, range.from, range.to));
  const byCat = {};
  for (const e of inPeriod) byCat[e.categoryName] = (byCat[e.categoryName] || 0) + num(e.amount);
  return `
  ${pageHead({ title: 'هزینه‌ها', sub: 'هزینه‌های عملیاتی با سند خودکار', back: '#/accounting',
    actions: `<button class="btn btn-sm btn-ghost" data-export-exp>${icon('download', 14)} اکسل</button>
      <button class="btn btn-sm btn-primary" data-new-exp>${icon('plus', 14)} هزینه جدید</button>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'هزینه ماه', value: money(inPeriod.reduce((s, e) => s + num(e.amount), 0)), unit: 'تومان', icon: 'receipt', tone: 'danger' })}
    ${kpi({ label: 'تعداد سند', value: toFa(inPeriod.length), unit: 'سند', icon: 'book' })}
    ${kpi({ label: 'بیشترین دسته', value: Object.entries(byCat).sort((a, b) => b[1] - a[1])[0]?.[0] || '—', icon: 'tag', tone: 'gold' })}
    ${kpi({ label: 'جمع کل هزینه‌ها', value: money(list.reduce((s, e) => s + num(e.amount), 0)), unit: 'تومان', icon: 'wallet' })}
  </div>
  ${table({
    columns: [
      { key: 'date', label: 'تاریخ', type: 'date' }, { key: 'title', label: 'شرح' },
      { key: 'categoryName', label: 'دسته', render: (r) => `<span class="badge">${esc(r.categoryName || r.category)}</span>` },
      { key: 'method', label: 'روش', render: (r) => methodLabel(r.method) },
      { key: 'amount', label: 'مبلغ', type: 'money' },
      { key: 'note', label: 'یادداشت' },
    ], rows: list, dense: true, empty: 'هزینه‌ای ثبت نشده',
  })}`;
}

function expenseModal(done) {
  openModal({
    title: 'ثبت هزینه', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      <label class="fld"><span>دسته هزینه</span><select class="sel" name="exCat">${EXPENSE_CATEGORIES.map((c) => `<option value="${c.key}">${c.name}</option>`).join('')}</select></label>
      ${field({ label: 'شرح', name: 'exTitle', required: true, placeholder: 'اجاره مغازه — آذر' })}
      <label class="fld"><span>مبلغ</span><input class="inp money" inputmode="numeric" data-money name="exAmount"></label>
      <label class="fld"><span>روش پرداخت</span><select class="sel" name="exMethod">${PAY_METHODS.filter((m) => m.key !== 'barter' && m.key !== 'cheque').map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
      <label class="fld"><span>صندوق/بانک</span><select class="sel" name="exFund">${fundsBalances().map((f) => `<option value="${f.id}">${esc(f.name)} (${money(f.balance)})</option>`).join('')}</select></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate name="exDate" value="${jDate(todayISO(), false)}"></label>
      ${field({ label: 'یادداشت', name: 'exNote' })}
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="exSave">ثبت هزینه</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#exSave').addEventListener('click', () => guard(async () => {
    await recordExpense({
      category: fv(root, 'exCat'), title: fv(root, 'exTitle'), amount: fnum(root, 'exAmount'),
      method: fv(root, 'exMethod'), fundId: fv(root, 'exFund'), date: dateValue(root, 'exDate'), note: fv(root, 'exNote'),
    });
    closeModal(); toast('هزینه ثبت شد', 'success');
    if (done) done(); else { const { renderRoute } = await import('../app.js'); renderRoute(); }
  }, null));
}

function incomesView() {
  const list = sortBy(repo.all('incomes'), (e) => `${e.date}`, -1);
  return `
  ${pageHead({ title: 'درآمدها', sub: 'درآمدهای غیر از فروش کالا', back: '#/accounting',
    actions: `<button class="btn btn-sm btn-primary" data-new-inc>${icon('plus', 14)} درآمد جدید</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'تعداد سند', value: toFa(list.length), unit: 'سند', icon: 'book' })}
    ${kpi({ label: 'جمع درآمدها', value: money(list.reduce((s, e) => s + num(e.amount), 0)), unit: 'تومان', icon: 'wallet', tone: 'success' })}
    ${kpi({ label: 'ماه جاری', value: money(list.filter((e) => inRange(e.date, presetRange('month').from, presetRange('month').to)).reduce((s, e) => s + num(e.amount), 0)), unit: 'تومان', icon: 'chart', tone: 'gold' })}
  </div>
  ${table({
    columns: [
      { key: 'date', label: 'تاریخ', type: 'date' }, { key: 'title', label: 'شرح' },
      { key: 'method', label: 'روش', render: (r) => methodLabel(r.method) },
      { key: 'amount', label: 'مبلغ', type: 'money' }, { key: 'note', label: 'یادداشت' },
    ], rows: list, dense: true, empty: 'درآمدی ثبت نشده',
  })}`;
}

function incomeModal(done) {
  openModal({
    title: 'ثبت درآمد', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      ${field({ label: 'شرح', name: 'inTitle', required: true, placeholder: 'فروش ضایعات، اجاره غرفه…' })}
      <label class="fld"><span>مبلغ</span><input class="inp money" inputmode="numeric" data-money name="inAmount"></label>
      <label class="fld"><span>روش</span><select class="sel" name="inMethod">${PAY_METHODS.filter((m) => m.key !== 'cheque' && m.key !== 'barter').map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label>
      <label class="fld"><span>حساب</span><select class="sel" name="inFund">${fundsBalances().map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate name="inDate" value="${jDate(todayISO(), false)}"></label>
      ${field({ label: 'یادداشت', name: 'inNote' })}
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="inSave">ثبت درآمد</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  root.querySelector('#inSave').addEventListener('click', () => guard(async () => {
    await recordIncome({
      title: fv(root, 'inTitle'), amount: fnum(root, 'inAmount'), method: fv(root, 'inMethod'),
      fundId: fv(root, 'inFund'), date: dateValue(root, 'inDate'), note: fv(root, 'inNote'),
    });
    closeModal(); toast('درآمد ثبت شد', 'success');
    if (done) done(); else { const { renderRoute } = await import('../app.js'); renderRoute(); }
  }, null));
}

/* ---------------- دفتر روزنامه ---------------- */
function journalView(params) {
  const range = presetRange('month');
  return `
  ${pageHead({ title: 'دفتر روزنامه', sub: 'همه اسناد حسابداری دوطرفه', back: '#/accounting',
    actions: `<button class="btn btn-sm btn-ghost" data-export-journal>${icon('download', 14)} اکسل</button>
      <button class="btn btn-sm btn-primary" data-manual-entry>${icon('plus', 14)} سند دستی</button>` })}
  <div class="card" style="padding:12px;margin-bottom:12px">
    <div class="row">
      <input class="inp" id="jrSearch" placeholder="شرح یا شماره سند…" style="max-width:260px">
      <select aria-label="منبع سند" class="sel" id="jrType" style="max-width:190px"><option value="">همه منابع</option>
        ${[...new Set(journal().map((j) => j.refType))].map((t) => `<option value="${t}">${refLabel(t)}</option>`).join('')}</select>
      <span class="small muted" style="margin-inline-start:auto">توازن دفاتر: <b id="jrBalance"></b></span>
    </div>
  </div>
  <div id="jrTable"></div>`;
}

function refLabel(t) {
  return ({ sale: 'فروش', purchase: 'خرید', purchaseReturn: 'برگشت خرید', salesReturn: 'برگشت فروش', payment: 'دریافت/پرداخت', cheque: 'چک', expense: 'هزینه', income: 'درآمد', service: 'خدمات', count: 'انبارگردانی', adjust: 'اصلاح انبار', opening: 'افتتاحیه', fundTransfer: 'انتقال وجه', manual: 'دستی', reversal: 'معکوس' })[t] || t;
}

function journalTable(rows) {
  const accountNameOf = (code) => repo.get('accounts', code)?.name || code;
  const html = `<div class="table-wrap"><table class="tbl">
    <thead><tr><th>شماره / تاریخ</th><th>شرح</th><th>حساب‌ها</th><th>بدهکار</th><th>بستانکار</th><th>منبع</th></tr></thead>
    <tbody>${rows.map((j) => {
    const dr = j.lines.reduce((s, l) => s + num(l.debit), 0);
    const cr = j.lines.reduce((s, l) => s + num(l.credit), 0);
    return `<tr>
        <td data-label="شماره"><div>${esc(j.no)}</div><div class="small muted">${jDate(j.date)}</div></td>
        <td data-label="شرح">${esc(j.desc)}${j.reversed ? ' <span class="badge danger">معکوس</span>' : ''}
          ${j.refType === 'manual' && !j.reversed ? `<button class="btn btn-sm btn-ghost" data-reverse="${j.id}" style="margin-inline-start:6px">${icon('refresh', 12)}</button>` : ''}</td>
        <td data-label="حساب‌ها" class="small">${j.lines.map((l) => `<div class="row between" style="gap:8px"><span>${l.debit ? 'بد' : 'بس'} ${esc(l.accountCode)} ${esc(accountNameOf(l.accountCode))}</span><span>${money(l.debit || l.credit)}</span></div>`).join('')}</td>
        <td data-label="بدهکار" class="money">${money(dr)}</td>
        <td data-label="بستانکار" class="money">${money(cr)}</td>
        <td data-label="منبع"><span class="badge">${refLabel(j.refType)}</span></td>
      </tr>`;
  }).join('') || '<tr><td colspan="6" class="empty-state small no-label">سندی یافت نشد</td></tr>'}</tbody></table></div>`;
  return html;
}

function manualEntryModal(done) {
  openModal({
    title: 'سند حسابداری دستی', sub: 'بدهکار و بستانکار باید برابر باشند', size: 'wide',
    body: `<div class="form-grid">
      ${field({ label: 'شرح سند', name: 'meDesc', required: true, cls: 'full' })}
      <label class="fld"><span>تاریخ</span><input class="inp" data-jdate name="meDate" value="${jDate(todayISO(), false)}"></label>
    </div>
    <div class="row" style="margin:10px 0 6px"><b>ردیف‌های سند</b><button class="btn btn-sm btn-ghost" id="meAdd">${icon('plus', 13)} ردیف</button></div>
    <div id="meRows"></div>
    <div class="row between" style="margin-top:8px"><span class="small muted">جمع بدهکار / بستانکار</span><b id="meTotals">۰ / ۰</b></div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="meSave">ثبت سند</button>`,
  });
  const root = document.getElementById('modalRoot');
  initInputs(root);
  const rows = [{ code: '', debit: 0, credit: 0, desc: '' }, { code: '', debit: 0, credit: 0, desc: '' }];
  const draw = () => {
    root.querySelector('#meRows').innerHTML = `<table class="tbl dense"><thead><tr><th>حساب</th><th style="width:130px">بدهکار</th><th style="width:130px">بستانکار</th><th>شرح</th><th></th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr><td data-label="حساب"><select class="sel" aria-label="حساب" data-mc="${i}">${accountsOpts(r.code)}</select></td>
        <td data-label="بدهکار"><input class="inp money" inputmode="numeric" aria-label="بدهکار" data-md="${i}" value="${r.debit ? toFa(fmt(r.debit)) : ''}"></td>
        <td data-label="بستانکار"><input class="inp money" inputmode="numeric" aria-label="بستانکار" data-mcr="${i}" value="${r.credit ? toFa(fmt(r.credit)) : ''}"></td>
        <td data-label="شرح"><input class="inp" aria-label="شرح" data-mdesc="${i}" value="${esc(r.desc)}"></td>
        <td class="no-label"><button class="btn btn-sm btn-danger" data-mdel="${i}" aria-label="حذف ردیف">${icon('close', 12)}</button></td></tr>`).join('')}
      </tbody></table>`;
    initInputs(root);
    const upd = () => {
      const dr = rows.reduce((s, r) => s + num(r.debit), 0);
      const cr = rows.reduce((s, r) => s + num(r.credit), 0);
      root.querySelector('#meTotals').innerHTML = `<span class="${dr === cr && dr > 0 ? 'text-success' : 'text-danger'}">${money(dr)} / ${money(cr)}</span>`;
    };
    root.querySelectorAll('[data-mc]').forEach((s) => s.addEventListener('change', () => { rows[Number(s.dataset.mc)].code = s.value; }));
    root.querySelectorAll('[data-md]').forEach((s) => s.addEventListener('input', () => { rows[Number(s.dataset.md)].debit = num(s.value); upd(); }));
    root.querySelectorAll('[data-mcr]').forEach((s) => s.addEventListener('input', () => { rows[Number(s.dataset.mcr)].credit = num(s.value); upd(); }));
    root.querySelectorAll('[data-mdesc]').forEach((s) => s.addEventListener('input', () => { rows[Number(s.dataset.mdesc)].desc = s.value; }));
    root.querySelectorAll('[data-mdel]').forEach((b) => b.addEventListener('click', () => { rows.splice(Number(b.dataset.mdel), 1); draw(); }));
    root.querySelector('#meAdd').onclick = () => { rows.push({ code: '', debit: 0, credit: 0, desc: '' }); draw(); };
    upd();
  };
  draw();
  root.querySelector('#meSave').addEventListener('click', () => guard(async () => {
    const lines = rows.filter((r) => r.code && (num(r.debit) || num(r.credit)));
    if (lines.length < 2) throw new Error('حداقل دو ردیف با حساب و مبلغ لازم است');
    const dr = lines.reduce((s, r) => s + num(r.debit), 0);
    const cr = lines.reduce((s, r) => s + num(r.credit), 0);
    if (dr !== cr) throw new Error(`سند تراز نیست: بدهکار ${money(dr)} و بستانکار ${money(cr)}`);
    const { postJournal } = await import('../services/accounting.js');
    await postJournal({
      date: dateValue(root, 'meDate'), desc: fv(root, 'meDesc'), refType: 'manual',
      lines: lines.map((l) => ({ accountCode: l.code, debit: num(l.debit), credit: num(l.credit), desc: l.desc })),
    });
    closeModal(); toast('سند ثبت شد', 'success');
    if (done) done(); else { const { renderRoute } = await import('../app.js'); renderRoute(); }
  }, null));
}

function accountsOpts(selected) {
  const groups = accounts().filter((a) => !a.group && a.active !== false);
  return `<option value="">— انتخاب حساب —</option>${groups.map((a) => `<option value="${a.code}" ${a.code === selected ? 'selected' : ''}>${a.code} — ${esc(a.name)}</option>`).join('')}`;
}

/* ---------------- دفتر کل / معین ---------------- */
function ledgerView(params) {
  const code = params.query.get('account') || '1101';
  const range = presetRange('month');
  const rows = ledger(code, range.from, range.to);
  const acc = repo.get('accounts', code);
  let run = 0;
  const data = rows.map((r) => { run += num(r.debit) - num(r.credit); return { ...r, balance: run }; });
  const drTotal = rows.reduce((s, r) => s + num(r.debit), 0);
  const crTotal = rows.reduce((s, r) => s + num(r.credit), 0);
  return `
  ${pageHead({ title: 'دفتر کل و معین', sub: 'گردش هر حساب با مانده جاری', back: '#/accounting',
    actions: `<button class="btn btn-sm btn-ghost" data-export-ledger>${icon('download', 14)} اکسل</button>
      <button class="btn btn-sm btn-ghost" data-print-ledger>${icon('print', 14)} چاپ</button>` })}
  <div class="card" style="padding:12px;margin-bottom:12px">
    <div class="row">
      <select aria-label="حساب دفتر کل" class="sel" id="lgAccount" style="max-width:340px">${accounts().filter((a) => !a.group).map((a) => `<option value="${a.code}" ${a.code === code ? 'selected' : ''}>${a.code} — ${esc(a.name)}</option>`).join('')}</select>
      <span class="small muted">${acc ? `${typeLabel(acc.type)} — ماهیت ${acc.nature === 'debit' ? 'بدهکار' : 'بستانکار'}` : ''}</span>
    </div>
  </div>
  <div class="grid grid-3 section">
    ${kpi({ label: 'جمع بدهکار', value: money(drTotal), unit: 'تومان', icon: 'download' })}
    ${kpi({ label: 'جمع بستانکار', value: money(crTotal), unit: 'تومان', icon: 'arrow' })}
    ${kpi({ label: 'مانده پایان دوره', value: money(run), unit: 'تومان', icon: 'wallet', tone: run >= 0 ? 'success' : 'danger' })}
  </div>
  ${table({
    columns: [
      { key: 'date', label: 'تاریخ', type: 'date' }, { key: 'no', label: 'شماره سند' },
      { key: 'desc', label: 'شرح' }, { key: 'debit', label: 'بدهکار', type: 'money' },
      { key: 'credit', label: 'بستانکار', type: 'money' }, { key: 'balance', label: 'مانده', type: 'money' },
      { key: 'refType', label: 'منبع', render: (r) => refLabel(r.refType) },
    ], rows: data, dense: true, empty: 'گردشی در این دوره ثبت نشده',
  })}`;
}

/* ---------------- تراز آزمایشی و ترازنامه ---------------- */
function trialView() {
  const range = presetRange('month');
  const tb = trialBalance(range.from, range.to);
  return `
  ${pageHead({ title: 'تراز آزمایشی', sub: `${fmtPeriod(range)} — کنترل توازن دفاتر`, back: '#/accounting',
    actions: `<button class="btn btn-sm btn-ghost" data-export-tb>${icon('download', 14)} اکسل</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'جمع بدهکار', value: money(tb.totalDr), unit: 'تومان', icon: 'download' })}
    ${kpi({ label: 'جمع بستانکار', value: money(tb.totalCr), unit: 'تومان', icon: 'arrow' })}
    ${kpi({ label: 'توازن', value: tb.balanced ? 'تراز است' : 'نامتراز', icon: 'check', tone: tb.balanced ? 'success' : 'danger', hint: `اختلاف ${money(tb.totalDr - tb.totalCr)}` })}
  </div>
  ${table({
    columns: [
      { key: 'code', label: 'کد' }, { key: 'name', label: 'حساب' },
      { key: 'type', label: 'نوع', render: (r) => typeLabel(r.type) },
      { key: 'debit', label: 'بدهکار', type: 'money' }, { key: 'credit', label: 'بستانکار', type: 'money' },
      { key: 'balance', label: 'مانده', type: 'money' },
    ], rows: tb.rows, dense: true,
  })}`;
}

function balanceSheetView() {
  const bs = balanceSheet(todayISO());
  return `
  ${pageHead({ title: 'ترازنامه', sub: `تا تاریخ ${jDate(todayISO())}`, back: '#/accounting',
    actions: `<button class="btn btn-sm btn-ghost" data-print-bs>${icon('print', 14)} چاپ</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'جمع دارایی‌ها', value: money(bs.assets), unit: 'تومان', icon: 'layers', tone: 'coffee' })}
    ${kpi({ label: 'جمع بدهی‌ها', value: money(bs.liabilities), unit: 'تومان', icon: 'truck', tone: 'danger' })}
    ${kpi({ label: 'حقوق صاحبان', value: money(bs.equity), unit: 'تومان', icon: 'wallet', tone: 'gold', hint: `سود دوره ${money(bs.profit)}` })}
  </div>
  <div class="grid grid-2 section" style="align-items:start">
    ${card({
    title: 'دارایی‌ها', body: table({
      columns: [{ key: 'code', label: 'کد' }, { key: 'name', label: 'حساب' }, { key: 'balance', label: 'مانده', type: 'money' }],
      rows: bs.assetRows || [], dense: true,
    }),
  })}
    ${card({
    title: 'بدهی و سرمایه', body: table({
      columns: [{ key: 'code', label: 'کد' }, { key: 'name', label: 'حساب' }, { key: 'balance', label: 'مانده', type: 'money' }],
      rows: [...(bs.liabilityRows || []), ...(bs.equityRows || [])], dense: true,
    }),
  })}
  </div>`;
}

/* ---------------- کدینگ حساب‌ها ---------------- */
function accountsView() {
  const all = accounts();
  const rows = sortBy(all, (a) => a.code, 1);
  return `
  ${pageHead({ title: 'کدینگ حساب‌ها', sub: 'ساختار سلسله‌مراتبی قابل توسعه', back: '#/accounting',
    actions: `<button class="btn btn-sm btn-primary" data-new-account>${icon('plus', 14)} حساب جدید</button>` })}
  ${table({
    columns: [
      { key: 'code', label: 'کد' },
      { key: 'name', label: 'نام حساب', render: (r) => `${r.group ? '' : '<span class="muted">↳ </span>'}${esc(r.name)}` },
      { key: 'type', label: 'نوع', render: (r) => `<span class="badge">${typeLabel(r.type)}</span>` },
      { key: 'nature', label: 'ماهیت', render: (r) => r.nature === 'debit' ? 'بدهکار' : 'بستانکار' },
      { key: 'group', label: 'گروه', render: (r) => r.group ? '<span class="badge gold">گروه</span>' : 'قابل ثبت' },
      { key: 'balance', label: 'مانده', render: (r) => { const b = accountMovements().find((x) => x.code === r.code); return money(b?.balance || 0); } },
      { key: 'act', label: '', render: (r) => `<div class="row" style="gap:3px"><button class="btn btn-sm btn-ghost" data-add-child="${r.code}">${icon('plus', 12)}</button><a class="btn btn-sm btn-ghost" href="#/accounting/ledger?account=${r.code}">${icon('book', 12)}</a></div>` },
    ], rows, dense: true,
  })}`;
}

/* ---------------- صفحه ---------------- */
export const page = {
  title: 'حسابداری',

  render(params) {
    const sub = params.segments[0] || '';
    if (!sub) return { title: 'حسابداری', subtitle: 'نمای کلی مالی', html: overviewView() };
    if (sub === 'cash') return { title: 'صندوق', subtitle: 'موجودی نقدی', html: fundsView('cash') };
    if (sub === 'banks') return { title: 'بانک‌ها', subtitle: 'حساب‌های بانکی', html: fundsView('bank') };
    if (sub === 'receipt') return { title: 'دریافت', subtitle: 'وصول مطالبات', html: receiptView() };
    if (sub === 'payment') return { title: 'پرداخت', subtitle: 'تسویه بدهی‌ها', html: paymentView() };
    if (sub === 'cheques') return { title: 'چک‌ها', subtitle: 'دریافتی و پرداختی', html: chequesView() };
    if (sub === 'expenses') return { title: 'هزینه‌ها', subtitle: 'هزینه‌های عملیاتی', html: expensesView() };
    if (sub === 'incomes') return { title: 'درآمدها', subtitle: 'درآمدهای غیرعملیاتی', html: incomesView() };
    if (sub === 'journal') return { title: 'دفتر روزنامه', subtitle: 'اسناد حسابداری', html: journalView(params) };
    if (sub === 'ledger') return { title: 'دفتر کل و معین', subtitle: 'گردش حساب', html: ledgerView(params) };
    if (sub === 'trial') return { title: 'تراز آزمایشی', subtitle: 'کنترل توازن', html: trialView() };
    if (sub === 'balance-sheet') return { title: 'ترازنامه', subtitle: 'وضعیت مالی', html: balanceSheetView() };
    if (sub === 'accounts') return { title: 'کدینگ حساب‌ها', subtitle: 'ساختار حساب‌ها', html: accountsView() };
    return { title: 'حسابداری', subtitle: '', html: overviewView() };
  },

  mount(root, params) {
    const sub = params.segments[0] || '';
    const statusMap = { held: 'نزد ما (در جریان)', deposited: 'سپرده به بانک', cleared: 'وصول‌شده', bounced: 'برگشتی', cancelled: 'ابطال‌شده' };

    if (sub === 'cash' || sub === 'banks') {
      root.querySelector('[data-new-fund]')?.addEventListener('click', () => fundModal({ type: sub === 'bank' ? 'bank' : 'cash' }, () => import('../app.js').then((m) => m.renderRoute())));
      root.querySelector('[data-transfer]')?.addEventListener('click', () => transferModal(() => import('../app.js').then((m) => m.renderRoute())));
      root.querySelector('[data-exp]')?.addEventListener('click', () => expenseModal(() => import('../app.js').then((m) => m.renderRoute())));
      root.querySelectorAll('[data-edit-fund]').forEach((b) => b.addEventListener('click', () => fundModal(fund(b.dataset.editFund), () => import('../app.js').then((m) => m.renderRoute()))));
      root.querySelectorAll('[data-fund-moves]').forEach((b) => b.addEventListener('click', () => fundMovesModal(b.dataset.fundMoves)));
      return;
    }
    if (sub === 'receipt') { root.querySelector('[data-new-receipt]')?.addEventListener('click', receiptModal); return; }
    if (sub === 'payment') { root.querySelector('[data-new-payment]')?.addEventListener('click', paymentModal); return; }
    if (sub === 'cheques') {
      const draw = () => {
        const q = (root.querySelector('#chSearch')?.value || '').toLowerCase();
        const dir = root.querySelector('#chDir')?.value || '';
        const st = root.querySelector('#chStatus')?.value || '';
        let rows = cheques();
        if (dir) rows = rows.filter((c) => c.direction === dir);
        if (st) rows = rows.filter((c) => c.status === st);
        if (q) rows = rows.filter((c) => `${c.no} ${c.bankName} ${partyName(c.partyType, c.partyId)}`.toLowerCase().includes(q));
        rows = sortBy(rows, (c) => c.dueDate || c.date, -1);
        root.querySelector('#chTable').innerHTML = chequesTable(rows, statusMap);
        bindChequeActions(root, statusMap);
      };
      ['#chSearch', '#chDir', '#chStatus'].forEach((s) => {
        root.querySelector(s)?.addEventListener('input', draw);
        root.querySelector(s)?.addEventListener('change', draw);
      });
      draw();
      root.querySelector('[data-new-cheque]')?.addEventListener('click', chequeModal);
      return;
    }
    if (sub === 'expenses') {
      root.querySelector('[data-new-exp]')?.addEventListener('click', () => expenseModal(() => import('../app.js').then((m) => m.renderRoute())));
      root.querySelector('[data-export-exp]')?.addEventListener('click', () => guard(async () => {
        const rows = repo.all('expenses');
        await exportReportExcel({
          title: 'هزینه‌ها', subtitle: `${toFa(rows.length)} سند`,
          columns: [{ key: 'date', label: 'تاریخ' }, { key: 'title', label: 'شرح' }, { key: 'categoryName', label: 'دسته' }, { key: 'method', label: 'روش' }, { key: 'amount', label: 'مبلغ', type: 'money' }],
          rows, totals: { amount: rows.reduce((s, r) => s + num(r.amount), 0) },
        });
        toast('فایل اکسل ساخته شد', 'success');
      }, null));
      return;
    }
    if (sub === 'incomes') { root.querySelector('[data-new-inc]')?.addEventListener('click', () => incomeModal(() => import('../app.js').then((m) => m.renderRoute()))); return; }
    if (sub === 'journal') {
      const draw = () => {
        const q = (root.querySelector('#jrSearch')?.value || '').toLowerCase();
        const t = root.querySelector('#jrType')?.value || '';
        let rows = journal();
        if (t) rows = rows.filter((j) => j.refType === t);
        if (q) rows = rows.filter((j) => `${j.desc} ${j.no}`.toLowerCase().includes(q));
        rows = sortBy(rows, (j) => `${j.date}-${j.no}`, -1).slice(0, 120);
        root.querySelector('#jrTable').innerHTML = journalTable(rows);
        const dr = rows.reduce((s, j) => s + j.lines.reduce((a, l) => a + num(l.debit), 0), 0);
        const cr = rows.reduce((s, j) => s + j.lines.reduce((a, l) => a + num(l.credit), 0), 0);
        const holder = root.querySelector('#jrBalance');
        if (holder) holder.innerHTML = `<span class="${Math.abs(dr - cr) < 1 ? 'text-success' : 'text-danger'}">${money(dr)} / ${money(cr)}</span>`;
        root.querySelectorAll('[data-reverse]').forEach((b) => b.addEventListener('click', () => guard(async () => {
          if (!(await confirmDialog({ title: 'سند معکوس', text: 'سند معکوس ثبت شود؟ سند اصلی باقی می‌ماند (ردپای حسابرسی).', danger: true }))) return;
          await reverseJournalByRef('manual', repo.get('journal', b.dataset.reverse)?.refId || `manual-${b.dataset.reverse}`);
          toast('سند معکوس ثبت شد', 'success');
          const { renderRoute } = await import('../app.js'); renderRoute();
        }, null)));
      };
      root.querySelector('#jrSearch')?.addEventListener('input', draw);
      root.querySelector('#jrType')?.addEventListener('change', draw);
      draw();
      root.querySelector('[data-manual-entry]')?.addEventListener('click', () => manualEntryModal(() => import('../app.js').then((m) => m.renderRoute())));
      root.querySelector('[data-export-journal]')?.addEventListener('click', () => guard(async () => {
        const rows = journal();
        await exportReportExcel({
          title: 'دفتر روزنامه', subtitle: `${toFa(rows.length)} سند`,
          columns: [
            { key: 'no', label: 'شماره' }, { key: 'date', label: 'تاریخ' }, { key: 'desc', label: 'شرح' },
            { key: 'accounts', label: 'حساب‌ها' }, { key: 'debit', label: 'بدهکار', type: 'money' }, { key: 'credit', label: 'بستانکار', type: 'money' },
          ],
          rows: rows.map((j) => ({
            ...j, accounts: j.lines.map((l) => `${l.accountCode} ${repo.get('accounts', l.accountCode)?.name || ''}`).join(' / '),
            debit: j.lines.reduce((s, l) => s + num(l.debit), 0), credit: j.lines.reduce((s, l) => s + num(l.credit), 0),
          })),
        });
        toast('فایل اکسل ساخته شد', 'success');
      }, null));
      return;
    }
    if (sub === 'ledger') {
      const acc = params.query.get('account') || '1101';
      root.querySelector('#lgAccount')?.addEventListener('change', (e) => { location.hash = `#/accounting/ledger?account=${e.target.value}`; });
      root.querySelector('[data-export-ledger]')?.addEventListener('click', () => guard(async () => {
        const range = presetRange('month');
        const rows = ledger(acc, range.from, range.to);
        await exportReportExcel({
          title: `دفتر معین ${accountLabel(acc)}`, subtitle: fmtPeriod(range),
          columns: [{ key: 'date', label: 'تاریخ' }, { key: 'no', label: 'سند' }, { key: 'desc', label: 'شرح' }, { key: 'debit', label: 'بدهکار', type: 'money' }, { key: 'credit', label: 'بستانکار', type: 'money' }],
          rows, totals: { debit: rows.reduce((s, r) => s + num(r.debit), 0), credit: rows.reduce((s, r) => s + num(r.credit), 0) },
        });
        toast('فایل اکسل ساخته شد', 'success');
      }, null));
      root.querySelector('[data-print-ledger]')?.addEventListener('click', () => {
        const range = presetRange('month');
        const rows = ledger(acc, range.from, range.to);
        const html = reportPrintHTML({
          title: `دفتر معین ${accountLabel(acc)}`, subtitle: fmtPeriod(range),
          columns: [{ key: 'date', label: 'تاریخ' }, { key: 'no', label: 'سند' }, { key: 'desc', label: 'شرح' }, { key: 'debit', label: 'بدهکار', type: 'money' }, { key: 'credit', label: 'بستانکار', type: 'money' }],
          rows, totals: { debit: rows.reduce((s, r) => s + num(r.debit), 0), credit: rows.reduce((s, r) => s + num(r.credit), 0) },
        }, { business: getSettings().business });
        printHTML(html);
      });
      return;
    }
    if (sub === 'trial') {
      root.querySelector('[data-export-tb]')?.addEventListener('click', () => guard(async () => {
        const range = presetRange('month');
        const tb = trialBalance(range.from, range.to);
        await exportReportExcel({
          title: 'تراز آزمایشی', subtitle: fmtPeriod(range),
          columns: [{ key: 'code', label: 'کد' }, { key: 'name', label: 'حساب' }, { key: 'type', label: 'نوع' }, { key: 'debit', label: 'بدهکار', type: 'money' }, { key: 'credit', label: 'بستانکار', type: 'money' }],
          rows: tb.rows, totals: { debit: tb.totalDr, credit: tb.totalCr },
        });
        toast('فایل اکسل ساخته شد', 'success');
      }, null));
      return;
    }
    if (sub === 'balance-sheet') {
      root.querySelector('[data-print-bs]')?.addEventListener('click', () => {
        const bs = balanceSheet(todayISO());
        const html = reportPrintHTML({
          title: 'ترازنامه', subtitle: `تا ${jDate(todayISO())}`,
          columns: [{ key: 'code', label: 'کد' }, { key: 'name', label: 'حساب' }, { key: 'balance', label: 'مانده', type: 'money' }],
          rows: [...(bs.assetRows || []), ...(bs.liabilityRows || []), ...(bs.equityRows || [])],
        }, { business: getSettings().business });
        printHTML(html);
      });
      return;
    }
    if (sub === 'accounts') {
      root.querySelector('[data-new-account]')?.addEventListener('click', () => accountModal(null));
      root.querySelectorAll('[data-add-child]').forEach((b) => b.addEventListener('click', () => accountModal(repo.get('accounts', b.dataset.addChild))));
      return;
    }
    // نمای کلی
    root.querySelectorAll('[data-href]').forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.href; }));
  },
};

function accountModal(parent) {
  openModal({
    title: parent ? `افزودن زیرحساب برای ${parent.name}` : 'حساب جدید', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      ${field({ label: 'نام حساب', name: 'acName', required: true })}
      <label class="fld"><span>حساب والد</span><select class="sel" name="acParent"><option value="">— سطح اول —</option>${accounts().map((a) => `<option value="${a.code}" ${parent?.code === a.code ? 'selected' : ''}>${a.code} — ${esc(a.name)}</option>`).join('')}</select></label>
      <label class="fld"><span>نوع حساب</span><select class="sel" name="acType">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${parent?.type === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      ${field({ label: 'کد حساب (اختیاری)', name: 'acCode', dir: 'ltr', hint: 'خالی بگذارید تا به‌صورت خودکار ساخته شود' })}
      <label class="check"><input type="checkbox" name="acGroup"><span>این حساب گروه است (قابل ثبت سند نیست)</span></label>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="acSave">ذخیره</button>`,
  });
  const root = document.getElementById('modalRoot');
  root.querySelector('#acSave').addEventListener('click', () => guard(async () => {
    await saveAccount({
      name: fv(root, 'acName'), parentCode: fv(root, 'acParent'), type: fv(root, 'acType'),
      code: fv(root, 'acCode'), group: root.querySelector('[name="acGroup"]').checked,
    });
    closeModal(); toast('حساب ذخیره شد', 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}

function bindChequeActions(root, statusMap) {
  root.querySelectorAll('[data-clear]').forEach((b) => b.addEventListener('click', () => {
    const ch = repo.get('cheques', b.dataset.clear);
    openModal({
      title: `وصول چک ${ch.no}`, size: 'slim',
      body: `<div class="form-grid" style="grid-template-columns:1fr">
        <div class="row between"><span class="small muted">مبلغ</span><b>${money(ch.amount)}</b></div>
        <label class="fld"><span>حساب وصول</span><select class="sel" id="clFund">${fundsBalances().filter((f) => f.type === 'bank').map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>
        <label class="fld"><span>تاریخ وصول</span><input class="inp" data-jdate id="clDate" value="${jDate(todayISO(), false)}"></label>
        <div class="hint">فقط در این مرحله وجه به موجودی نقدی/بانکی اضافه می‌شود.</div>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="clSave">تأیید وصول</button>`,
    });
    const mr = document.getElementById('modalRoot');
    initInputs(mr);
    mr.querySelector('#clSave').addEventListener('click', () => guard(async () => {
      await clearCheque(ch.id, { fundId: mr.querySelector('#clFund').value, date: dateValue(mr, 'clDate') });
      closeModal(); toast('چک وصول شد', 'success');
      const { renderRoute } = await import('../app.js'); renderRoute();
    }, null));
  }));
  root.querySelectorAll('[data-bounce]').forEach((b) => b.addEventListener('click', () => guard(async () => {
    if (!(await confirmDialog({ title: 'برگشت چک', text: 'چک برگشتی ثبت شود؟ بدهی طرف حساب بازمی‌گردد.', danger: true }))) return;
    await bounceCheque(b.dataset.bounce);
    toast('چک برگشتی ثبت شد', 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null)));
  root.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => guard(async () => {
    if (!(await confirmDialog({ title: 'ابطال چک', text: 'این چک ابطال شود؟', danger: true }))) return;
    await cancelCheque(b.dataset.cancel);
    toast('چک ابطال شد', 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null)));
}
