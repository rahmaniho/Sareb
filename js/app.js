/* ============================================================
   CHAW COFFEE — هسته برنامه: بوت، مسیریابی، پوسته، جست‌وجوی سراسری
   ============================================================ */

import { loadAll } from './core/db.js';
import { ensureBaseData, getSettings, saveSettings, currentUser } from './services/settings.js';
import { buildAlerts } from './services/reports.js';
import { icon, toast, openModal, closeModal, esc } from './ui/components.js';
import { applyTheme, themeInfo, currentTheme, isTheme, oppositeSchemeTheme, THEMES } from './ui/theme.js';
import { normalize, toFa, num, money } from './core/utils.js';
import { repo } from './core/db.js';

/* ---------------- نقشه مسیرها ---------------- */
const ROUTES = [
  { key: 'dashboard', pattern: /^$|^dashboard/, loader: () => import('./pages/dashboard.js') },
  { key: 'sales', pattern: /^sales/, loader: () => import('./pages/sales.js') },
  { key: 'products', pattern: /^products/, loader: () => import('./pages/products.js') },
  { key: 'purchases', pattern: /^purchases/, loader: () => import('./pages/purchases.js') },
  { key: 'warehouse', pattern: /^warehouse/, loader: () => import('./pages/warehouse.js') },
  { key: 'equipment', pattern: /^equipment/, loader: () => import('./pages/equipment.js') },
  { key: 'customers', pattern: /^customers/, loader: () => import('./pages/customers.js') },
  { key: 'accounting', pattern: /^accounting/, loader: () => import('./pages/accounting.js') },
  { key: 'reports', pattern: /^reports/, loader: () => import('./pages/reports.js') },
  { key: 'settings', pattern: /^settings/, loader: () => import('./pages/settings.js') },
];

const NAV = [
  { label: 'داشبورد', icon: 'dashboard', href: '#/dashboard' },
  {
    label: 'فروش', icon: 'cart', href: '#/sales', children: [
      { label: 'فروش جدید', href: '#/sales/new' },
      { label: 'فروش عمده', href: '#/sales/wholesale' },
      { label: 'فروش خرده', href: '#/sales/retail' },
      { label: 'پیش‌فاکتور و سفارش', href: '#/sales/proformas' },
      { label: 'فاکتورهای فروش', href: '#/sales/invoices' },
      { label: 'برگشت از فروش', href: '#/sales/returns' },
    ],
  },
  {
    label: 'کالاها', icon: 'box', href: '#/products', children: [
      { label: 'فهرست محصولات', href: '#/products' },
      { label: 'دسته‌بندی', href: '#/products/categories' },
      { label: 'برندها', href: '#/products/brands' },
      { label: 'واحد و بسته‌بندی', href: '#/products/packaging' },
      { label: 'قیمت‌گذاری', href: '#/products/pricing' },
    ],
  },
  {
    label: 'خرید', icon: 'truck', href: '#/purchases', children: [
      { label: 'خرید جدید', href: '#/purchases/new' },
      { label: 'فاکتورهای خرید', href: '#/purchases' },
      { label: 'برگشت از خرید', href: '#/purchases/returns' },
      { label: 'تأمین‌کنندگان', href: '#/purchases/suppliers' },
    ],
  },
  {
    label: 'انبار', icon: 'warehouse', href: '#/warehouse', children: [
      { label: 'موجودی', href: '#/warehouse' },
      { label: 'گردش کالا', href: '#/warehouse/moves' },
      { label: 'انتقال انبار', href: '#/warehouse/transfer' },
      { label: 'انبارگردانی', href: '#/warehouse/count' },
      { label: 'بچ‌های قهوه', href: '#/warehouse/batches' },
      { label: 'هشدار موجودی', href: '#/warehouse/alerts' },
    ],
  },
  {
    label: 'تجهیزات', icon: 'machine', href: '#/equipment', children: [
      { label: 'دستگاه‌ها و سریال', href: '#/equipment' },
      { label: 'قطعات', href: '#/equipment/parts' },
      { label: 'گارانتی', href: '#/equipment/warranties' },
      { label: 'تعمیرات و خدمات', href: '#/equipment/service' },
    ],
  },
  {
    label: 'مشتریان', icon: 'users', href: '#/customers', children: [
      { label: 'فهرست مشتریان', href: '#/customers' },
      { label: 'مشتریان عمده', href: '#/customers/wholesale' },
      { label: 'مشتریان خرده', href: '#/customers/retail' },
      { label: 'باشگاه مشتریان', href: '#/customers/loyalty' },
      { label: 'گردش حساب', href: '#/customers/ledger' },
    ],
  },
  {
    label: 'حسابداری', icon: 'wallet', href: '#/accounting', children: [
      { label: 'نمای کلی', href: '#/accounting' },
      { label: 'صندوق', href: '#/accounting/cash' },
      { label: 'بانک‌ها', href: '#/accounting/banks' },
      { label: 'دریافت', href: '#/accounting/receipt' },
      { label: 'پرداخت', href: '#/accounting/payment' },
      { label: 'چک‌ها', href: '#/accounting/cheques' },
      { label: 'هزینه‌ها', href: '#/accounting/expenses' },
      { label: 'درآمدها', href: '#/accounting/incomes' },
      { label: 'دفتر روزنامه', href: '#/accounting/journal' },
      { label: 'دفتر کل و معین', href: '#/accounting/ledger' },
    ],
  },
  {
    label: 'گزارش‌ها', icon: 'chart', href: '#/reports', children: [
      { label: 'مرکز گزارش‌ها', href: '#/reports' },
      { label: 'فروش', href: '#/reports/sales-daily' },
      { label: 'سود و زیان', href: '#/reports/profit-loss' },
      { label: 'انبار', href: '#/reports/inventory' },
      { label: 'مشتریان', href: '#/reports/customer-performance' },
      { label: 'مالی', href: '#/reports/trial-balance' },
    ],
  },
  {
    label: 'تنظیمات', icon: 'settings', href: '#/settings', children: [
      { label: 'اطلاعات کسب‌وکار', href: '#/settings/business' },
      { label: 'کاربران و دسترسی', href: '#/settings/users' },
      { label: 'تنظیمات فاکتور', href: '#/settings/invoice' },
      { label: 'تنظیمات انبار', href: '#/settings/warehouse' },
      { label: 'تنظیمات حسابداری', href: '#/settings/accounting' },
      { label: 'تم و ظاهر', href: '#/settings/theme' },
      { label: 'پشتیبان‌گیری', href: '#/settings/backup' },
      { label: 'راهنمای کاربری (تصویری)', href: 'docs/training.html', ext: true },
    ],
  },
];

/* ---------------- وضعیت ---------------- */
const state = { settings: null, user: null, route: '', alerts: [] };

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query] = raw.split('?');
  return { segments: path.split('/').filter(Boolean), query: new URLSearchParams(query || '') };
}

/* ---------------- پوسته و تم‌ها ---------------- */
// فهرست تم‌ها و منطق اعمال، در js/ui/theme.js نگهداری می‌شود (منبع واحد حقیقت)
function toggleTheme() {
  const next = oppositeSchemeTheme();
  applyTheme(next);
  saveSettings({ theme: next }).catch(() => {});
}

/** انتخاب تم از هر جای برنامه (گالری تنظیمات، دکمهٔ هدر…) */
function chooseTheme(theme) {
  if (!isTheme(theme)) return;
  applyTheme(theme);
  saveSettings({ theme }).catch(() => {});
}

function renderNav() {
  const nav = document.getElementById('navRoot');
  if (!nav) return;
  const { segments } = parseHash();
  const current = (segments[0] || 'dashboard');
  nav.innerHTML = NAV.map((item) => {
    if (!item.children) {
      const active = current === item.href.replace('#/', '') ? 'active' : '';
      return `<a class="nav-link ${active}" href="${item.href}">${icon(item.icon, 18)}<span>${item.label}</span></a>`;
    }
    const isOpen = current === item.href.replace('#/', '') || location.hash.startsWith(item.href);
    const activeChild = item.children.some((c) => location.hash === c.href);
    return `<div class="nav-group ${isOpen || activeChild ? 'open' : ''}">
      <button class="nav-group-btn" data-group>${icon(item.icon, 18)}<span>${item.label}</span><span class="chev">▾</span></button>
      <div class="nav-sub">${item.children.map((c) => `<a href="${c.href}" class="${location.hash === c.href ? 'active' : ''}"${c.ext ? ' target="_blank" rel="noopener" title="در تب جدید باز می‌شود"' : ''}>${c.label}</a>`).join('')}</div>
    </div>`;
  }).join('');
  $$('[data-group]', nav).forEach((btn) => btn.addEventListener('click', () => btn.parentElement.classList.toggle('open')));
}

function renderMobileNav() {
  const el = document.getElementById('mobileNav');
  if (!el) return;
  const { segments } = parseHash();
  const cur = segments[0] || 'dashboard';
  const items = [
    { key: 'dashboard', label: 'داشبورد', icon: 'dashboard', href: '#/dashboard' },
    { key: 'sales', label: 'فروش', icon: 'cart', href: '#/sales' },
    { key: 'new', label: 'ثبت', icon: 'plus', href: '#/sales/new', fab: true },
    { key: 'warehouse', label: 'انبار', icon: 'warehouse', href: '#/warehouse' },
    { key: 'more', label: 'منو', icon: 'menu', action: 'open-menu' },
  ];
  el.innerHTML = items.map((i) => {
    if (i.fab) return `<a href="${i.href}" class="fab" aria-label="${i.label}" title="${i.label}">${icon('plus', 22)}</a>`;
    if (i.action === 'open-menu') {
      return `<button type="button" class="mnav-btn" data-open-menu aria-label="باز کردن منوی اصلی">${icon(i.icon, 19)}<span>${i.label}</span></button>`;
    }
    return `<a href="${i.href}" class="${cur === i.key || location.hash.startsWith(`#/${i.key}`) ? 'active' : ''}" aria-current="${cur === i.key ? 'page' : 'false'}">${icon(i.icon, 19)}<span>${i.label}</span></a>`;
  }).join('');
  el.querySelector('[data-open-menu]')?.addEventListener('click', () => openSide());
}

function setHeader(title, sub) {
  document.getElementById('pageTitle').textContent = title;
  document.getElementById('pageSub').textContent = sub || '';
  document.title = `${title} — چاو کافی`;
}

function renderUserFoot() {
  const foot = document.getElementById('sideFoot');
  if (!foot) return;
  const u = state.user || { name: 'مدیر سیستم', role: 'admin' };
  foot.innerHTML = `<div class="side-user"><div class="avatar">${esc((u.name || 'م').slice(0, 1))}</div><div style="min-width:0"><div class="side-user-name">${esc(u.name)}</div><div class="side-user-role">${esc(roleLabel(u.role))}</div></div></div>
    <div class="side-actions"><button class="btn btn-sm btn-ghost" id="sideTheme">${icon('moon', 14)} تم</button><a class="btn btn-sm btn-ghost" href="#/settings/backup">${icon('download', 14)} پشتیبان</a><a class="btn btn-sm btn-ghost side-help" href="docs/training.html" target="_blank" rel="noopener">${icon('help', 14)} راهنما</a></div>`;
  document.getElementById('sideTheme')?.addEventListener('click', toggleTheme);
}

/* ---------------- دادهٔ نمونه در نخستین اجرا ---------------- */
/**
 * نخستین باری که سامانه در این مرورگر باز می‌شود و هیچ سند عملیاتی‌ای وجود ندارد،
 * دادهٔ نمونه به‌صورت خودکار ساخته می‌شود تا کارایی همهٔ بخش‌ها دیده شود.
 * فقط یک بار اجرا می‌شود؛ اگر کاربر آن را حذف کند یا «شروع با داده واقعی» را بزند،
 * دیگر تکرار نمی‌شود. با `localStorage['chaw-autodemo'] = 'off'` هم می‌توان خاموشش کرد.
 */
async function autoDemoOnce() {
  try {
    if (localStorage.getItem('chaw-autodemo') === 'off') return;
    if (state.settings?.onboarding?.autoDemo === false) return;
    if (repo.get('meta', 'demoTried')) return;
    const { canSeedDemo, seedDemoData } = await import('./services/demo.js');
    if (!canSeedDemo()) {
      await repo.put('meta', { id: 'demoTried', at: new Date().toISOString(), reason: 'existing-data' });
      return;
    }
    await repo.put('meta', { id: 'demoTried', at: new Date().toISOString(), reason: 'auto' });
    const { progressOverlay, toast } = await import('./ui/components.js');
    const prog = progressOverlay('آماده‌سازی نمونهٔ نمایشی…');
    try {
      await seedDemoData({ onProgress: (m) => prog.set(m) });
      await loadAll();
    } finally {
      prog.close();
    }
    renderRoute();
    toast('دادهٔ نمونه ساخته شد — از پایین داشبورد می‌توانید پاکش کنید', 'success');
  } catch (e) {
    console.warn('auto demo seed failed', e?.message || e);
  }
}

function roleLabel(role) {
  return { admin: 'مدیر کل', accountant: 'حسابدار', seller: 'فروشنده', warehouse: 'انباردار', service: 'مسئول خدمات', sales_manager: 'مدیر فروش' }[role] || 'کاربر';
}

/* ---------------- مسیریابی ---------------- */
async function renderRoute() {
  const view = document.getElementById('view');
  const { segments, query } = parseHash();
  const rootKey = segments[0] || 'dashboard';
  const route = ROUTES.find((r) => r.pattern.test(rootKey)) || ROUTES[0];
  state.route = route.key;
  renderNav();
  renderMobileNav();
  view.innerHTML = `<div class="grid grid-4"><div class="skeleton" style="height:96px"></div><div class="skeleton" style="height:96px"></div><div class="skeleton" style="height:96px"></div><div class="skeleton" style="height:96px"></div></div>`;
  try {
    const mod = await route.loader();
    const page = mod.page;
    if (!page) throw new Error('صفحه یافت نشد');
    const params = { segments: segments.slice(1), query, full: segments };
    const out = await page.render(params, { state });
    const html = typeof out === 'string' ? out : out.html;
    view.innerHTML = html;
    const title = typeof out === 'string' ? page.title : out.title;
    const sub = typeof out === 'string' ? page.subtitle : out.subtitle;
    setHeader(title || page.title || 'چاو کافی', sub || page.subtitle || '');
    view.classList.remove('view-enter');
    void view.offsetWidth;
    view.classList.add('view-enter');
    if (page.mount) await page.mount(view, params, { state, refresh: renderRoute });
    window.scrollTo({ top: 0, behavior: 'instant' });
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="card"><div class="empty-state"><div class="ico">${icon('alert', 40)}</div><h4>خطا در بارگذاری صفحه</h4><p>${esc(err.message)}</p><button class="btn btn-primary" onclick="location.reload()">بارگذاری مجدد</button></div></div>`;
  }
}

/* ---------------- جست‌وجوی سراسری ---------------- */
function initGlobalSearch() {
  const input = document.getElementById('globalSearch');
  if (!input) return;
  let panel = null;
  const closePanel = () => { panel?.remove(); panel = null; };
  const search = () => {
    const q = normalize(input.value);
    if (!q) { closePanel(); return; }
    const results = [];
    for (const p of repo.all('products').slice(0, 400)) {
      if (normalize(p.name).includes(q) || normalize(p.code).includes(q) || normalize(p.barcode).includes(q)) {
        results.push({ kind: 'کالا', title: p.name, sub: `${p.code || ''} — موجودی ${num(p.stock).toLocaleString('fa-IR')} ${p.baseUnit}`, href: `#/products/${p.id}`, icon: 'box' });
      }
      if (results.length > 5) break;
    }
    for (const c of repo.all('customers')) {
      if (normalize(c.name).includes(q) || normalize(c.phone).includes(q)) results.push({ kind: 'مشتری', title: c.name, sub: c.phone || '', href: `#/customers/${c.id}`, icon: 'users' });
      if (results.length > 9) break;
    }
    for (const s of repo.all('sales')) {
      if (normalize(s.no).includes(q) || normalize(s.customerName).includes(q)) results.push({ kind: 'فاکتور', title: s.no, sub: `${s.customerName} — ${money(s.total)} تومان`, href: `#/sales/${s.id}`, icon: 'receipt' });
      if (results.length > 13) break;
    }
    for (const u of repo.all('equipmentUnits')) {
      if (normalize(u.serial).includes(q) || normalize(u.name).includes(q)) results.push({ kind: 'تجهیز', title: `${u.name} — ${u.serial}`, sub: u.customerName || '', href: `#/equipment/${u.id}`, icon: 'machine' });
      if (results.length > 16) break;
    }
    closePanel();
    panel = document.createElement('div');
    panel.className = 'search-panel';
    panel.innerHTML = results.length
      ? results.map((r) => `<div class="item" data-href="${r.href}"><span class="kpi-ico">${icon(r.icon, 15)}</span><div style="min-width:0"><div style="font-size:12.5px">${esc(r.title)}</div><div class="kind">${r.kind} ${r.sub ? `— ${esc(r.sub)}` : ''}</div></div></div>`).join('')
      : '<div class="empty">نتیجه‌ای یافت نشد</div>';
    document.querySelector('.topbar').appendChild(panel);
    panel.querySelectorAll('[data-href]').forEach((it) => it.addEventListener('click', () => { location.hash = it.dataset.href; closePanel(); input.value = ''; }));
  };
  input.addEventListener('input', () => { clearTimeout(input._t); input._t = setTimeout(search, 160); });
  input.addEventListener('focus', () => { if (input.value) search(); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.global-search') && !e.target.closest('.search-panel')) closePanel(); });
}

/* ---------------- اعلان‌ها ---------------- */
function openNotifications() {
  const alerts = state.alerts;
  const groups = [...new Set(alerts.map((a) => a.group))];
  const body = alerts.length ? groups.map((g) => `
    <div class="section-head" style="margin:12px 0 6px"><h3 style="font-size:12px;color:var(--muted)">${esc(g)}</h3></div>
    ${alerts.filter((a) => a.group === g).map((a) => `<a class="alert-row ${a.kind}" href="${a.route}" data-close style="display:flex">
      <span class="alert-ico">${icon(a.icon || 'alert', 15)}</span>
      <div><div class="alert-title">${esc(a.title)}</div><div class="alert-text">${esc(a.text)}</div></div>
    </a>`).join('')}`).join('')
    : '<div class="empty-state"><div class="ico">' + icon('bell', 36) + '</div><h4>هشدار فعالی نیست</h4><p>همه چیز مرتب است.</p></div>';
  openModal({ title: 'اعلان‌ها و هشدارهای مدیریتی', sub: `${toFa(alerts.length)} مورد نیازمند توجه`, body, size: 'wide' });
  const root = document.getElementById('modalRoot');
  root.querySelectorAll('.alert-row').forEach((a) => a.addEventListener('click', () => closeModal()));
}

/* ---------------- بوت ---------------- */
async function boot() {
  const loader = document.getElementById('bootLoader');
  const bar = loader?.querySelector('.loader-bar i');
  const pctEl = loader?.querySelector('.loader-pct');
  const progress = (p) => {
    if (bar) bar.style.width = `${p}%`;
    if (pctEl) pctEl.textContent = `${toFa(Math.round(p))}٪`;
  };
  try {
    progress(12);
    if (typeof indexedDB === 'undefined') throw new Error('مرورگر شما IndexedDB را پشتیبانی نمی‌کند');
    await loadAll();
    progress(46);
    await ensureBaseData();
    progress(68);
    state.settings = await getSettings();
    state.user = currentUser();
    try { localStorage.setItem('chaw-settings-cache', JSON.stringify(state.settings)); } catch { /* ignore */ }
    applyTheme(state.settings.theme || localStorage.getItem('chaw-theme') || 'light');
    state.alerts = buildAlerts();
    const dot = document.getElementById('notifDot');
    if (dot) { dot.textContent = toFa(state.alerts.length); dot.style.display = state.alerts.length ? 'grid' : 'none'; }
    renderUserFoot();
    progress(86);
    await renderRoute();
    progress(100);
    setTimeout(() => loader?.classList.add('hide'), 320);
  } catch (err) {
    console.error(err);
    if (loader) {
      loader.innerHTML = `<div class="loader-inner"><h1 class="loader-title">خطا در راه‌اندازی</h1><p class="loader-sub">${esc(err.message)}</p><button class="btn btn-primary" style="margin-top:16px" onclick="location.reload()">تلاش دوباره</button></div>`;
    }
  }
}

/* ---------------- کنترل‌های پوسته (منوی راست، موبایل، جست‌وجو) ---------------- */
const isMobile = () => window.matchMedia?.('(max-width: 900px)').matches ?? window.innerWidth <= 900;

function openSide() {
  document.body.classList.add('side-open');
  document.getElementById('sideClose')?.focus({ preventScroll: true });
}

function closeSide() {
  if (!document.body.classList.contains('side-open')) return;
  document.body.classList.remove('side-open');
  if (isMobile()) document.getElementById('menuBtn')?.focus({ preventScroll: true });
}

function toggleCollapsed() {
  document.body.classList.toggle('side-collapsed');
  const collapsed = document.body.classList.contains('side-collapsed');
  try { localStorage.setItem('chaw-side', collapsed ? 'collapsed' : 'open'); } catch { /* ignore */ }
  const handle = document.getElementById('sideHandle');
  if (handle) {
    handle.title = collapsed ? 'باز کردن منو' : 'جمع کردن منو';
    handle.setAttribute('aria-label', handle.title);
    handle.setAttribute('aria-expanded', String(!collapsed));
  }
}

function toggleSearch() {
  const open = document.body.classList.toggle('search-open');
  const input = document.getElementById('globalSearch');
  if (open) input?.focus();
  else input?.blur();
}

function initShellControls() {
  const collapsed = localStorage.getItem('chaw-side') === 'collapsed';
  if (collapsed) document.body.classList.add('side-collapsed');

  document.getElementById('menuBtn')?.addEventListener('click', () => {
    if (document.body.classList.contains('side-open')) closeSide();
    else openSide();
  });
  document.getElementById('sideClose')?.addEventListener('click', closeSide);
  document.getElementById('sideOverlay')?.addEventListener('click', closeSide);
  document.getElementById('sideHandle')?.addEventListener('click', toggleCollapsed);
  document.getElementById('sideToggle')?.addEventListener('click', toggleCollapsed);
  document.getElementById('searchBtn')?.addEventListener('click', toggleSearch);

  // بستن کشو/جست‌وجو با انتخاب هر لینک منو
  document.getElementById('navRoot')?.addEventListener('click', (e) => {
    if (e.target.closest('a')) closeSide();
  });
  // لمس بیرون از جست‌وجوی موبایل
  document.addEventListener('click', (e) => {
    if (!document.body.classList.contains('search-open')) return;
    if (!e.target.closest('.topbar')) document.body.classList.remove('search-open');
  });
  const searchInput = document.getElementById('globalSearch');
  searchInput?.addEventListener('blur', () => setTimeout(() => document.body.classList.remove('search-open'), 120));
  searchInput?.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.body.classList.remove('search-open'); });
}

export { applyTheme, chooseTheme, toggleTheme, THEMES, themeInfo, currentTheme };
/* ---------------- رویدادهای سراسری ---------------- */
let started = false;
async function start() {
  if (started) return;
  started = true;
  applyTheme(localStorage.getItem('chaw-theme') || 'light');
  initShellControls();
  document.getElementById('themeBtn')?.addEventListener('click', toggleTheme);
  document.getElementById('notifBtn')?.addEventListener('click', openNotifications);
  document.getElementById('navSearch')?.addEventListener('input', (e) => {
    const q = normalize(e.target.value);
    $$('#navRoot .nav-link, #navRoot .nav-group').forEach((el) => {
      const txt = normalize(el.textContent);
      el.style.display = !q || txt.includes(q) ? '' : 'none';
    });
    if (q) $$('#navRoot .nav-group').forEach((g) => g.classList.add('open'));
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      document.getElementById('globalSearch')?.focus();
    }
    if (e.key === 'Escape') {
      closeModal();
      document.body.classList.remove('side-open', 'search-open');
    }
  });
  window.addEventListener('hashchange', () => {
    document.body.classList.remove('side-open', 'search-open');
    renderRoute();
  });
  initGlobalSearch();
  await boot();
  await autoDemoOnce();

  // Service worker
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const hadController = !!navigator.serviceWorker.controller;
    const register = () => navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW', e));
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
    // پس از فعال‌شدن نسخهٔ جدید پوسته، یک بار صفحه را تازه می‌کنیم تا CSS/JS قدیمی نماند
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded) return;
      reloaded = true;
      location.reload();
    });
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();

export { renderRoute, state, NAV, toast, start };
