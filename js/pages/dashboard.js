/* ============================================================
   CHAW COFFEE — داشبورد مدیریتی
   ============================================================ */

import { dashboardData, dailySeries, monthlySeries } from '../services/reports.js';
import { repo, loadAll } from '../core/db.js';
import { todayISO, money, fmt, num, toFa, esc, sortBy } from '../core/utils.js';
import { jDate, jDateLong, jalaliMonthRange, presetRange } from '../core/jalaali.js';
import { icon, card, kpi, table, bindRange, guard, toast, initInputs, progressOverlay, confirmDialog } from '../ui/components.js';
import { lineChart, barChart, donut, groupedBars, PALETTE, themeColor, compact } from '../ui/charts.js';
import { partyBalance } from '../services/parties.js';
import { lowStockProducts, expiringBatches } from '../services/inventory.js';
import { dueCheques } from '../services/accounting.js';
import { getSettings } from '../services/settings.js';
import { seedDemoData, purgeDemoData, demoStatus } from '../services/demo.js';

let currentRange = presetRange('month');

function alertCard(alerts) {
  const top = alerts.slice(0, 7);
  return card({
    title: 'هشدارهای مدیریتی', sub: `${toFa(alerts.length)} مورد`,
    actions: `<a class="btn btn-sm btn-ghost" href="#/reports">همه</a>`,
    body: top.length
      ? top.map((a) => `<a class="alert-row ${a.kind}" href="${a.route}">
          <span class="alert-ico">${icon(a.icon || 'alert', 15)}</span>
          <div style="min-width:0"><div class="alert-title">${esc(a.title)}</div><div class="alert-text">${esc(a.text)}</div></div>
          <span class="alert-group" style="margin-inline-start:auto">${esc(a.group)}</span>
        </a>`).join('')
      : `<div class="empty-state" style="padding:22px"><div class="ico">${icon('check', 34)}</div><h4>هیچ هشدار فعالی نیست</h4><p>موجودی، چک‌ها و مطالبات در وضعیت سالم هستند.</p></div>`,
  });
}

function recentSalesTable() {
  const sales = sortBy(repo.all('sales').filter((s) => s.status === 'posted'), (s) => `${s.date}`, -1).slice(0, 6);
  return card({
    title: 'آخرین فاکتورهای فروش', sub: '۶ فاکتور اخیر',
    actions: `<a class="btn btn-sm btn-ghost" href="#/sales/invoices">همه فاکتورها</a>`,
    body: table({
      columns: [
        { key: 'no', label: 'شماره' },
        { key: 'customerName', label: 'مشتری' },
        { key: 'date', label: 'تاریخ', type: 'date' },
        { key: 'total', label: 'مبلغ', type: 'money' },
        { key: 'type', label: 'نوع', render: (r) => `<span class="badge ${r.type === 'wholesale' ? 'gold' : 'info'}">${r.type === 'wholesale' ? 'عمده' : 'خرده'}</span>` },
      ],
      rows: sales,
      empty: 'هنوز فاکتوری ثبت نشده است',
      rowHref: (r) => `#/sales/${r.id}`,
      dense: true,
    }),
  });
}

function dueChequesCard() {
  const list = dueCheques(45).slice(0, 6);
  return card({
    title: 'چک‌های در جریان و سررسیدها', sub: '۴۵ روز آینده',
    actions: `<a class="btn btn-sm btn-ghost" href="#/accounting/cheques">مدیریت چک‌ها</a>`,
    body: list.length ? list.map((c) => `<a class="alert-row ${c.daysLeft < 0 ? 'danger' : c.daysLeft <= 7 ? 'warn' : 'info'}" href="#/accounting/cheques" style="display:flex">
        <span class="alert-ico">${icon('cheque', 15)}</span>
        <div><div class="alert-title">${c.direction === 'received' ? 'دریافتی' : 'پرداختی'} ${esc(c.no)} — ${money(c.amount)} تومان</div>
        <div class="alert-text">${esc(c.bankName || '')} · سررسید ${jDate(c.dueDate)} ${c.daysLeft < 0 ? `(${toFa(Math.abs(c.daysLeft))} روز گذشته)` : `(${toFa(c.daysLeft)} روز مانده)`}</div></div>
      </a>`).join('')
      : '<div class="empty-state" style="padding:20px"><p>چک در جریانی ثبت نشده است.</p></div>',
  });
}

function lowStockSmall() {
  const items = lowStockProducts().slice(0, 6);
  return card({
    title: 'اقلام نیازمند سفارش', sub: 'زیر نقطه سفارش',
    actions: `<a class="btn btn-sm btn-ghost" href="#/warehouse/alerts">هشدارها</a>`,
    body: table({
      columns: [
        { key: 'name', label: 'کالا' },
        { key: 'stock', label: 'موجودی', type: 'qty' },
        { key: 'reorderPoint', label: 'نقطه سفارش', type: 'qty' },
        { key: 'baseUnit', label: 'واحد' },
      ],
      rows: items,
      empty: 'همه اقلام بالای نقطه سفارش هستند',
      dense: true,
      rowHref: (r) => `#/products/${r.id}`,
    }),
  });
}

export const page = {
  title: 'داشبورد مدیریتی',
  subtitle: 'تصویر لحظه‌ای کسب‌وکار',

  render() {
    const s = repo.get('meta', 'app') || {};
    const d = dashboardData(currentRange);
    /* نشانی مطلق تصویر هیرو تا در هر مسیر میزبانی (ریشه یا زیرپوشه) درست بارگذاری شود */
function heroUrl() {
  try {
    return new URL('assets/img/hero-beans.jpg', document.baseURI).href;
  } catch {
    return 'assets/img/hero-beans.jpg';
  }
}

const c = d.cards;
    const first = repo.all('sales').length === 0 && repo.all('purchases').length === 0;
    const demo = demoStatus();
    const demoOn = demo.hasDemo;
    const alerts = d.alerts;
    return `
    <section class="hero" style="--hero-img:url('${heroUrl()}')">
      <div class="hero-top">
        <div>
          <div class="hero-eyebrow">${esc(s.business?.nameEn || 'CHAW COFFEE')} · ${esc(s.business?.city || '')}</div>
          <h2>${esc(s.business?.name || 'چاو کافی')}</h2>
          <p>${esc(s.business?.slogan || 'قهوه، تجهیزات، خدمات تخصصی کافی‌شاپ')}</p>
          <div class="hero-stats">
            <div><div class="hero-stat-label">امروز</div><div class="hero-stat-value">${jDateLong(todayISO())}</div></div>
            <div><div class="hero-stat-label">فروش امروز</div><div class="hero-stat-value">${money(c.salesToday)} تومان</div></div>
            <div><div class="hero-stat-label">فروش ماه</div><div class="hero-stat-value">${money(c.salesMonth)} تومان</div></div>
            <div><div class="hero-stat-label">مانده نقد و بانک</div><div class="hero-stat-value">${money(c.cash)} تومان</div></div>
          </div>
        </div>
        <div class="hero-actions">
          <a class="btn btn-sm btn-primary" href="#/sales/new">${icon('plus', 15)} فروش جدید</a>
          <a class="btn btn-sm btn-ghost" href="#/purchases/new">${icon('truck', 15)} خرید</a>
          <a class="btn btn-sm btn-ghost" href="#/reports">${icon('chart', 15)} گزارش‌ها</a>
        </div>
      </div>
    </section>

    ${demoOn ? `<div class="demo-banner">
      <span class="demo-badge">${icon('coffee', 14)} دادهٔ نمونه فعال</span>
      <span class="demo-text">${toFa(demo.counts.total)} سند نمونه در همهٔ بخش‌ها (خرید، فروش، انبار، حسابداری، خدمات) — کاملاً قابل حذف</span>
      <div class="demo-actions">
        <button class="btn btn-sm btn-ghost" data-purge-demo>${icon('trash', 14)} حذف دادهٔ نمونه</button>
      </div>
    </div>` : ''}

    ${first && !demoOn ? `<div class="card demo-start" style="margin-top:16px">
      <div class="row" style="gap:16px;align-items:flex-start">
        <span class="kpi-ico" style="width:44px;height:44px;background:rgba(198,155,82,.16);color:#9A742F">${icon('coffee', 22)}</span>
        <div style="flex:1;min-width:220px">
          <h3 style="font-size:14.5px">همه‌چیز آماده است — با دادهٔ نمونه شروع کنید</h3>
          <p class="muted small" style="margin-top:5px">
            دادهٔ نمونه یک دورهٔ چهارماههٔ کامل از یک کسب‌وکار قهوه می‌سازد: ۴۴ کالا، ۳۰ مشتری، ۱۰ تأمین‌کننده،
            حدود ۴۰۰ فاکتور فروش، خرید و تأمین موجودی، انتقال و انبارگردانی، چک، هزینه، خدمات و تجهیزات.
            همهٔ این اسناد از مسیر واقعی سامانه ثبت می‌شوند و با یک کلیک پاک می‌شوند.
          </p>
        </div>
        <div class="btn-row">
          <button class="btn btn-sm btn-primary" data-seed-demo>${icon('plus', 14)} بارگذاری دادهٔ نمونه</button>
          <a class="btn btn-sm btn-ghost" href="#/products/new">${icon('box', 14)} شروع با دادهٔ واقعی</a>
        </div>
      </div></div>` : ''}

    <div class="section" style="margin-top:16px">
      <div class="card" style="padding:12px">${bindRangeHtml()}</div>
    </div>

    <div class="grid grid-bento section">
      <div style="grid-column:span 3">${kpi({ label: 'فروش امروز', value: money(c.salesToday), unit: 'تومان', icon: 'cart', tone: 'coffee', hint: `${toFa(c.salesTodayCount)} فاکتور` })}</div>
      <div style="grid-column:span 3">${kpi({ label: 'فروش ماه جاری', value: money(c.salesMonth), unit: 'تومان', icon: 'trend', tone: 'gold', hint: `${toFa(c.salesMonthCount)} فاکتور` })}</div>
      <div style="grid-column:span 3">${kpi({ label: 'سود ناخالص دوره', value: money(c.grossProfit), unit: 'تومان', icon: 'chart', tone: 'success', hint: `حاشیه ${toFa(c.grossMargin.toFixed(1))}٪` })}</div>
      <div style="grid-column:span 3">${kpi({ label: 'سود خالص دوره', value: money(c.netProfit), unit: 'تومان', icon: 'star', tone: c.netProfit >= 0 ? 'success' : 'danger', hint: `حاشیه خالص ${toFa(c.netMargin.toFixed(1))}٪` })}</div>

      <div style="grid-column:span 2">${kpi({ label: 'فروش عمده', value: money(c.wholesale), unit: 'تومان', icon: 'truck', hint: `${toFa(c.wholesaleCount)} فاکتور` })}</div>
      <div style="grid-column:span 2">${kpi({ label: 'فروش خرده', value: money(c.retail), unit: 'تومان', icon: 'coffee', hint: `${toFa(c.retailCount)} فاکتور` })}</div>
      <div style="grid-column:span 2">${kpi({ label: 'مجموع دریافت‌ها', value: money(c.receipts), unit: 'تومان', icon: 'download' })}</div>
      <div style="grid-column:span 2">${kpi({ label: 'مجموع پرداخت‌ها', value: money(c.payments), unit: 'تومان', icon: 'upload' })}</div>
      <div style="grid-column:span 2">${kpi({ label: 'موجودی نقد و بانک', value: money(c.cash), unit: 'تومان', icon: 'wallet', tone: 'gold' })}</div>
      <div style="grid-column:span 2">${kpi({ label: 'هزینه‌های دوره', value: money(c.expenses), unit: 'تومان', icon: 'receipt' })}</div>

      <div style="grid-column:span 3">${kpi({ label: 'مطالبات از مشتریان', value: money(c.receivables), unit: 'تومان', icon: 'users', tone: 'info' })}</div>
      <div style="grid-column:span 3">${kpi({ label: 'بدهی به تأمین‌کنندگان', value: money(c.payables), unit: 'تومان', icon: 'truck', tone: 'danger' })}</div>
      <div style="grid-column:span 3">${kpi({ label: 'ارزش کل انبار', value: money(c.inventoryValue), unit: 'تومان', icon: 'warehouse',
        hint: `قهوه ${money(c.coffeeValue)} · تجهیزات ${money(c.equipmentValue)}` })}</div>
      <div style="grid-column:span 3">${kpi({ label: 'سفارش‌های باز', value: toFa(c.openOrders), unit: 'سفارش', icon: 'receipt',
        hint: `به ارزش ${money(c.openOrdersValue)} تومان` })}</div>
      <div style="grid-column:span 3">${kpi({ label: 'چک‌های سررسید', value: toFa(c.dueCheques), unit: 'فقره', icon: 'cheque', tone: c.overdueCheques ? 'danger' : '',
        hint: c.overdueCheques ? `${toFa(c.overdueCheques)} چک معوق — ${money(c.overdueChequesAmount)} تومان` : 'در ۳۰ روز آینده' })}</div>
      <div style="grid-column:span 3">${kpi({ label: 'خدمات و تجهیزات', value: money(c.serviceRevenue), unit: 'تومان', icon: 'wrench',
        hint: `${toFa(c.ticketsOpen)} درخواست خدمات باز · ${toFa(c.equipmentSold)} دستگاه فروش` })}</div>
    </div>

    <div class="grid grid-2 section" style="align-items:start">
      ${card({
        title: 'روند فروش و سود روزانه', sub: '۱۴ روز اخیر',
        actions: `<a class="btn btn-sm btn-ghost" href="#/reports/sales-daily">جزئیات</a>`,
        body: lineChart(d.charts.daily.map((x) => x.label), [
          { name: 'فروش', color: themeColor('--chart-1', '#C69B52'), data: d.charts.daily.map((x) => x.revenue) },
          { name: 'سود ناخالص', color: themeColor('--chart-3', '#27845D'), data: d.charts.daily.map((x) => x.profit) },
        ], { height: 230 }),
      })}
      ${card({
        title: 'فروش در برابر خرید (ماهانه)', sub: 'شش ماه اخیر',
        body: groupedBars(d.charts.monthly.map((m) => m.label), [
          { name: 'فروش خالص', color: themeColor('--chart-1', '#C69B52'), data: d.charts.monthly.map((m) => m.revenue) },
          { name: 'خرید', color: themeColor('--chart-2', '#3B241B'), data: d.charts.monthly.map((m) => m.purchases) },
        ], { height: 230 }),
      })}
    </div>

    <div class="grid grid-3 section" style="align-items:start">
      ${card({
        title: 'ترکیب فروش عمده و خرده', sub: 'بر اساس مبلغ خالص',
        body: donut([
          { label: 'فروش عمده', value: d.charts.mix.wholesale, color: themeColor('--chart-2', '#3B241B') },
          { label: 'فروش خرده', value: d.charts.mix.retail, color: themeColor('--chart-1', '#C69B52') },
        ], { centerValue: compact(d.charts.mix.wholesale + d.charts.mix.retail), centerSub: 'تومان', size: 160 }),
      })}
      ${card({
        title: 'پرفروش‌ترین برندهای قهوه', sub: 'بر اساس مبلغ فروش',
        body: d.charts.topBrands.length
          ? barChart(d.charts.topBrands.map((b) => b.name), d.charts.topBrands.map((b) => b.revenue), { horizontal: true })
          : '<div class="chart-empty">داده‌ای نیست</div>',
      })}
      ${card({
        title: 'ترکیب فروش بر اساس دسته', sub: 'سهم دسته‌های کالا',
        body: d.charts.categoryMix.length
          ? donut(d.charts.categoryMix.slice(0, 5).map((c2, i) => ({ label: c2.name, value: c2.revenue, color: PALETTE[i % PALETTE.length] })), { size: 150, centerValue: toFa(d.charts.categoryMix.length), centerSub: 'دسته' })
          : '<div class="chart-empty">داده‌ای نیست</div>',
      })}
    </div>

    <div class="grid grid-2 section" style="align-items:start">
      ${card({ title: 'پرفروش‌ترین تجهیزات', sub: 'بر اساس مبلغ فروش', body: d.charts.topEquipment.length ? barChart(d.charts.topEquipment.map((x) => x.name), d.charts.topEquipment.map((x) => x.revenue), { horizontal: true }) : '<div class="chart-empty">فروش تجهیزات ثبت نشده است</div>' })}
      ${card({ title: 'روند خرید از تأمین‌کنندگان', sub: 'شش ماه اخیر', body: barChart(d.charts.purchaseTrend.map((m) => m.label), d.charts.purchaseTrend.map((m) => m.purchases)) })}
    </div>

    <div class="grid grid-2 section" style="align-items:start">
      ${alertCard(alerts)}
      ${recentSalesTable()}
    </div>
    <div class="grid grid-2 section" style="align-items:start">
      ${lowStockSmall()}
      ${dueChequesCard()}
    </div>

    <div class="grid grid-2 section" style="align-items:start">
      ${card({
        title: 'بچ‌های نزدیک انقضا', sub: 'قهوه رست‌شده',
        body: expiringBatches(45).slice(0, 6).map((b) => `<div class="alert-row ${b.daysLeft < 0 ? 'danger' : 'warn'}">
          <span class="alert-ico">${icon('clock', 15)}</span>
          <div><div class="alert-title">${esc(b.product?.name)} — بچ ${esc(b.batchNo)}</div>
          <div class="alert-text">${money(b.qtyBase)} گرم · انقضا ${jDate(b.expiryDate)} ${b.daysLeft < 0 ? '(گذشته)' : `(${toFa(b.daysLeft)} روز)`}</div></div></a>`).join('') || '<div class="empty-state" style="padding:20px"><p>بچ نزدیک انقضا وجود ندارد.</p></div>',
      })}
      ${card({
        title: 'یادآورهای مالی', sub: 'بر اساس دفتر',
        body: `<div class="stack">
          ${[
            ['دریافتنی از مشتریان', c.receivables],
            ['پرداختنی به تأمین‌کنندگان', c.payables],
            ['ارزش موجودی قهوه', c.coffeeValue],
            ['ارزش موجودی تجهیزات', c.equipmentValue],
            ['سرمایه در گردش (نقد + مطالبات − بدهی)', c.cash + c.receivables - c.payables],
          ].map(([l, v]) => `<div class="row between" style="border-bottom:1px dashed var(--line);padding-bottom:8px"><span class="small muted">${l}</span><b style="font-variant-numeric:tabular-nums">${money(v)} تومان</b></div>`).join('')}
        </div>`,
      })}
    </div>`;
  },

  mount(root) {
    initInputs(root);
    root.querySelector('[data-seed-demo]')?.addEventListener('click', () => guard(async () => {
      if (!(await confirmDialog({
        title: 'بارگذاری دادهٔ نمونه',
        text: 'یک دورهٔ چهارماهه از خرید، فروش، انبار، حسابداری و خدمات ساخته می‌شود تا کارایی نرم‌افزار را با داده واقع‌نما ببینید. فقط روی سامانهٔ خالی قابل اجراست و بعداً با یک کلیک حذف می‌شود.',
        confirmLabel: 'بساز', tone: 'primary',
      }))) return;
      const prog = progressOverlay('ساخت دادهٔ نمونه…');
      try {
        const res = await seedDemoData({ onProgress: (m) => prog.set(m) });
        prog.set('به‌روزرسانی صفحه…');
        await loadAll();
        prog.close();
        toast(`داده نمونه آماده شد — ${toFa(res.sales)} فروش، ${toFa(res.products)} کالا، ${toFa(res.customers)} مشتری`, 'success');
        const { renderRoute } = await import('../app.js');
        renderRoute();
      } catch (e) {
        prog.close();
        throw e;
      }
    }, null));

    root.querySelector('[data-purge-demo]')?.addEventListener('click', () => guard(async () => {
      if (!(await confirmDialog({
        title: 'حذف دادهٔ نمونه',
        text: 'همهٔ اسناد با علامت «نمونه» حذف می‌شوند. اسناد واقعی (اگر ثبت کرده باشید) دست‌نخورده می‌مانند.',
        confirmLabel: 'حذف کن', tone: 'danger',
      }))) return;
      const prog = progressOverlay('حذف دادهٔ نمونه…');
      try {
        const res = await purgeDemoData();
        await loadAll();
        prog.close();
        toast(`${toFa(Object.values(res).reduce((a, b) => a + b, 0))} سند نمونه حذف شد`, 'success');
        const { renderRoute } = await import('../app.js');
        renderRoute();
      } catch (e) {
        prog.close();
        throw e;
      }
    }, null));
    bindRange(root, ({ from, to, preset }) => {
      if (!from || !to) return;
      currentRange = { from, to, label: preset };
      guard(async () => {
        const mod = await import('./dashboard.js');
        const view = document.getElementById('view');
        const out = mod.page.render();
        view.innerHTML = out;
        mod.page.mount(view);
        document.getElementById('pageTitle').textContent = 'داشبورد مدیریتی';
        document.getElementById('pageSub').textContent = `بازه ${jDate(from)} تا ${jDate(to)}`;
      });
    });
    const range = root.querySelector('.card input[name="from"]');
    if (range) {
      const f = root.querySelector('[name="from"]');
      const t = root.querySelector('[name="to"]');
      if (f && !f.value) { f.value = jDate(currentRange.from, false); f.dataset.iso = currentRange.from; }
      if (t && !t.value) { t.value = jDate(currentRange.to, false); t.dataset.iso = currentRange.to; }
    }
    void getSettings; void toast; void partyBalance; void dailySeries; void monthlySeries; void jalaliMonthRange;
  },
};

function bindRangeHtml() {
  const chips = [['today', 'امروز'], ['yesterday', 'دیروز'], ['week', 'هفته جاری'], ['month', 'ماه جاری'], ['quarter', 'سه ماه'], ['half', 'شش ماه'], ['year', 'سال جاری']];
  return `<div class="row" style="gap:8px">
    <div class="chips">${chips.map(([k, l]) => `<button class="chip ${k === 'month' ? 'active' : ''}" data-preset="${k}">${l}</button>`).join('')}</div>
    <div class="row" style="gap:6px;margin-inline-start:auto">
      <input class="inp range-date" data-jdate name="from" value="${jDate(currentRange.from, false)}" aria-label="از تاریخ">
      <span class="muted small">تا</span>
      <input class="inp range-date" data-jdate name="to" value="${jDate(currentRange.to, false)}" aria-label="تا تاریخ">
    </div>
  </div>`;
}

export { currentRange };
