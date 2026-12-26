/* ============================================================
   CHAW COFFEE — تنظیمات: کسب‌وکار، کاربران، فاکتور، انبار، حسابداری، تم، پشتیبان
   ============================================================ */

import { repo, destroyDB, loadAll } from '../core/db.js';
import { THEMES, themeInfo } from '../ui/theme.js';
import { money, fmt, num, toFa, esc, todayISO, sortBy, download } from '../core/utils.js';
import { jDate, jDateLong } from '../core/jalaali.js';
import {
  icon, card, kpi, table, field, openModal, closeModal, toast, guard, initInputs, fv, fnum,
  pageHead, emptyState, confirmDialog, dateValue, progressOverlay,
} from '../ui/components.js';
import {
  DEFAULT_SETTINGS, getSettings, saveSettings, currentUser, can, logAction, ensureBaseData,
} from '../services/settings.js';
import {
  exportBackup, backupFileName, validateBackup, restoreBackup, rollbackToRestorePoint, resetAllData,
  integrityCheck, autoFixIssues, BACKUP_VERSION,
} from '../services/backup.js';
import { seedDemoData, purgeDemoData, demoStatus, canSeedDemo } from '../services/demo.js';
import { STORE_NAMES } from '../core/db.js';
import { fundsBalances, saveFund, accounts, saveAccount } from '../services/accounting.js';
import { warehouses, saveWarehouse } from '../services/catalog.js';
import { exportReportExcel, exportSheets } from '../ui/excel.js';

const ROLE_LABELS = { admin: 'مدیر کل', sales_manager: 'مدیر فروش', accountant: 'حسابدار', storekeeper: 'انباردار', seller: 'فروشنده', service: 'مسئول خدمات' };
const PERMS = [
  { key: 'sales.*', label: 'فروش' }, { key: 'purchase.*', label: 'خرید' },
  { key: 'warehouse.*', label: 'انبار' }, { key: 'accounting.*', label: 'حسابداری' },
  { key: 'customers.*', label: 'مشتریان' }, { key: 'reports.*', label: 'گزارش‌ها' },
  { key: 'products.*', label: 'کالاها' }, { key: 'settings.*', label: 'تنظیمات' },
  { key: 'equipment.*', label: 'تجهیزات' },
];

/* ---------------- کسب‌وکار ---------------- */
function businessView() {
  const s = getSettings();
  const b = s.business || {};
  return `
  ${pageHead({ title: 'اطلاعات کسب‌وکار', sub: 'این اطلاعات در سربرگ فاکتور، گزارش‌ها و پشتیبان‌ها استفاده می‌شود', back: '#/settings',
    actions: `<button class="btn btn-sm btn-primary" data-save-business>${icon('save', 15)} ذخیره</button>` })}
  <div class="grid grid-2 section" style="align-items:start">
    <div class="card"><div class="card-head"><h3>هویت برند</h3></div>
      <div class="form-grid">
        ${field({ label: 'نام فارسی', name: 'bName', value: b.name })}
        ${field({ label: 'نام انگلیسی', name: 'bNameEn', value: b.nameEn, dir: 'ltr' })}
        ${field({ label: 'شعار', name: 'bSlogan', value: b.slogan, cls: 'full' })}
        ${field({ label: 'تلفن', name: 'bPhone', value: b.phone, dir: 'ltr' })}
        ${field({ label: 'همراه', name: 'bMobile', value: b.mobile, dir: 'ltr' })}
        ${field({ label: 'ایمیل', name: 'bEmail', value: b.email, dir: 'ltr' })}
        ${field({ label: 'وب‌سایت', name: 'bWeb', value: b.website, dir: 'ltr' })}
        <label class="fld full"><span>آدرس</span><textarea class="inp" name="bAddress" rows="2">${esc(b.address || '')}</textarea></label>
        ${field({ label: 'شهر', name: 'bCity', value: b.city })}
        ${field({ label: 'کد اقتصادی', name: 'bEco', value: b.economicCode, dir: 'ltr' })}
        ${field({ label: 'شناسه ملی', name: 'bNat', value: b.nationalId, dir: 'ltr' })}
      </div>
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>نشان تجاری</h3></div>
        <div class="row" style="gap:12px"><img src="./assets/img/icons/logo.png" alt="لوگو" style="width:84px;height:84px;border-radius:16px;object-fit:cover">
          <div class="small muted">لوگو در سربرگ فاکتور و گزارش‌ها استفاده می‌شود. برای تغییر، فایل را در پوشه assets/img/icons قرار دهید.</div></div>
      </div>
      <div class="card"><div class="card-head"><h3>وضعیت سامانه</h3></div>
        <div class="stack small">
          <div class="row between"><span class="muted">نسخه ساختار داده</span><b>${toFa(BACKUP_VERSION)}</b></div>
          <div class="row between"><span class="muted">کاربر جاری</span><b>${esc(currentUser()?.name || '—')}</b></div>
          <div class="row between"><span class="muted">تعداد رکوردها</span><b>${toFa(STORE_NAMES.reduce((a, s2) => a + repo.all(s2).length, 0))}</b></div>
          <div class="row between"><span class="muted">آخرین پشتیبان</span><b>${repo.get('meta', 'backup')?.lastAt ? jDateLong(repo.get('meta', 'backup').lastAt.slice(0, 10)) : 'ثبت نشده'}</b></div>
        </div></div>
      <div class="card"><div class="card-head"><h3>داده نمونه</h3></div>
        <div id="demoBox">${demoBoxHTML()}</div>
      </div>
    </div>
  </div>`;
}

function demoBoxHTML() {
  const st = demoStatus();
  return `<div class="stack small">
    <div class="row between"><span class="muted">وضعیت</span><b>${st.hasDemo ? `<span class="badge gold">${toFa(st.counts.total)} سند نمونه</span>` : '<span class="badge">بدون داده نمونه</span>'}</b></div>
    <div class="row between"><span class="muted">کل اسناد سامانه</span><span>${toFa(st.counts.all)}</span></div>
    <div class="hint">داده نمونه فقط در سامانه خالی بارگذاری می‌شود و با یک کلیک کامل حذف می‌گردد.</div>
    <div class="btn-row">
      <button class="btn btn-sm btn-ghost" data-seed ${canSeedDemo() ? '' : 'disabled'}>${icon('plus', 14)} بارگذاری نمونه</button>
      <button class="btn btn-sm btn-danger" data-purge ${st.hasDemo ? '' : 'disabled'}>${icon('trash', 14)} حذف داده نمونه</button>
    </div>
  </div>`;
}

/* ---------------- کاربران ---------------- */
function usersView() {
  const users = sortBy(repo.all('users'), (u) => u.role);
  return `
  ${pageHead({ title: 'کاربران و سطوح دسترسی', sub: 'شش نقش با دسترسی تفکیک‌شده و گزارش فعالیت', back: '#/settings',
    actions: `<button class="btn btn-sm btn-primary" data-new-user>${icon('plus', 14)} کاربر جدید</button>` })}
  <div class="grid grid-3 section">
    ${kpi({ label: 'تعداد کاربران', value: toFa(users.length), unit: 'نفر', icon: 'users' })}
    ${kpi({ label: 'کاربر جاری', value: esc(currentUser()?.name || '—'), icon: 'user' })}
    ${kpi({ label: 'رویدادهای ثبت‌شده', value: toFa(repo.all('audit').length), unit: 'رویداد', icon: 'shield', tone: 'info' })}
  </div>
  <div class="grid grid-2 section" style="align-items:start">
    ${card({
    title: 'کاربران', body: table({
      columns: [
        { key: 'name', label: 'نام' }, { key: 'username', label: 'نام کاربری', render: (r) => `<span dir="ltr">${esc(r.username || '')}</span>` },
        { key: 'role', label: 'نقش', render: (r) => `<span class="badge">${ROLE_LABELS[r.role] || r.role}</span>` },
        { key: 'perms', label: 'دسترسی', render: (r) => (r.perms || []).includes('*') ? '<span class="badge gold">کامل</span>' : `<span class="small">${toFa((r.perms || []).length)} مورد</span>` },
        { key: 'active', label: 'وضعیت', render: (r) => r.active === false ? '<span class="badge danger">غیرفعال</span>' : '<span class="badge success">فعال</span>' },
        { key: 'act', label: '', render: (r) => `<div class="row" style="gap:3px">${repo.get('meta', 'app')?.currentUser !== r.id ? `<button class="btn btn-sm btn-ghost" data-login="${r.id}">ورود</button>` : '<span class="badge success">جاری</span>'}<button class="btn btn-sm btn-ghost" data-edit-user="${r.id}">${icon('edit', 12)}</button></div>` },
      ], rows: users, dense: true,
    }),
  })}
    ${card({
    title: 'گزارش فعالیت (Audit)', body: table({
      columns: [
        { key: 'at', label: 'زمان', render: (r) => jDate(String(r.at).slice(0, 10)) },
        { key: 'user', label: 'کاربر' }, { key: 'action', label: 'رویداد' },
        { key: 'entity', label: 'موجودیت' }, { key: 'details', label: 'جزئیات' },
      ], rows: sortBy(repo.all('audit'), (a) => a.at, -1).slice(0, 40), dense: true, empty: 'رویدادی ثبت نشده',
    }),
  })}
  </div>`;
}

function userModal(rec) {
  openModal({
    title: rec ? `ویرایش ${rec.name}` : 'کاربر جدید', size: 'slim',
    body: `<div class="form-grid" style="grid-template-columns:1fr">
      ${field({ label: 'نام', name: 'usName', value: rec?.name, required: true })}
      ${field({ label: 'نام کاربری', name: 'usUser', value: rec?.username, dir: 'ltr' })}
      <label class="fld"><span>نقش</span><select class="sel" name="usRole">${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${rec?.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="fld"><span>دسترسی‌ها</span>
        <div class="stack" style="gap:4px">${PERMS.map((p) => `<label class="check"><input type="checkbox" data-perm="${p.key}" ${(rec?.perms || []).includes(p.key) || (rec?.perms || []).includes('*') ? 'checked' : ''}><span>${p.label}</span></label>`).join('')}</div>
      </label>
      <label class="check"><input type="checkbox" name="usActive" ${rec?.active !== false ? 'checked' : ''}><span>کاربر فعال است</span></label>
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="usSave">ذخیره</button>`,
  });
  const root = document.getElementById('modalRoot');
  root.querySelector('#usSave').addEventListener('click', () => guard(async () => {
    const name = fv(root, 'usName');
    if (!name.trim()) throw new Error('نام کاربر را وارد کنید');
    const perms = [...root.querySelectorAll('[data-perm]')].filter((c) => c.checked).map((c) => c.dataset.perm);
    const rec2 = {
      id: rec?.id || `u_${Date.now().toString(36)}`, name,
      username: fv(root, 'usUser') || name.replace(/\s+/g, '.').toLowerCase(),
      role: fv(root, 'usRole'), perms, active: root.querySelector('[name="usActive"]').checked,
      createdAt: rec?.createdAt || new Date().toISOString(),
    };
    await repo.put('users', rec2);
    await logAction('user-save', 'user', rec2.id, rec2.name);
    closeModal(); toast('کاربر ذخیره شد', 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}

/* ---------------- فاکتور، انبار، حسابداری، تم ---------------- */
function invoiceSettingsView() {
  const s = getSettings();
  const inv = s.invoice || {};
  return `
  ${pageHead({ title: 'تنظیمات فاکتور', sub: 'سربرگ، شرایط و اطلاعات بانکی', back: '#/settings',
    actions: `<button class="btn btn-sm btn-primary" data-save-invoice>${icon('save', 15)} ذخیره</button>` })}
  <div class="grid grid-2 section" style="align-items:start">
    <div class="card"><div class="card-head"><h3>متن‌ها</h3></div>
      <div class="form-grid" style="grid-template-columns:1fr">
        <label class="fld"><span>پانویس فاکتور</span><textarea class="inp" name="ivFooter" rows="2">${esc(inv.footer || '')}</textarea></label>
        <label class="fld"><span>شرایط و قوانین</span><textarea class="inp" name="ivTerms" rows="3">${esc(inv.terms || '')}</textarea></label>
        <label class="fld"><span>اطلاعات بانکی</span><textarea class="inp" name="ivBank" rows="2">${esc(inv.bankInfo || '')}</textarea></label>
        <label class="check"><input type="checkbox" name="ivLogo" ${inv.showLogo !== false ? 'checked' : ''}><span>نمایش لوگو</span></label>
        <label class="check"><input type="checkbox" name="ivWords" ${inv.showWords !== false ? 'checked' : ''}><span>نمایش مبلغ به حروف</span></label>
      </div></div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>مالیات</h3></div>
        <label class="check"><input type="checkbox" name="stTax" ${s.taxEnabled ? 'checked' : ''}><span>اعمال مالیات بر ارزش افزوده</span></label>
        ${field({ label: 'نرخ مالیات (٪)', name: 'stTaxRate', value: s.taxRate ?? 9, type: 'number' })}
        <div class="hint">مالیات فروش در حساب «مالیات و عوارض فروش» و مالیات خرید در «اعتبار مالیاتی» ثبت می‌شود.</div>
      </div>
      <div class="card"><div class="card-head"><h3>پیش‌نمایش شماره‌گذاری</h3></div>
        <div class="stack small">
          ${['sales', 'purchase', 'receipt', 'payment', 'journal'].map((k) => `<div class="row between"><span class="muted">${({ sales: 'فاکتور فروش', purchase: 'فاکتور خرید', receipt: 'رسید دریافت', payment: 'سند پرداخت', journal: 'سند حسابداری' })[k]}</span><b dir="ltr">${esc(peekNo(k))}</b></div>`).join('')}
        </div></div>
    </div>
  </div>`;
}

function peekNo(kind) {
  try {
    const meta = repo.get('meta', 'counters') || {};
    const next = (meta[kind] || 0) + 1;
    return `${kind.slice(0, 3).toUpperCase()}-${toFa(String(next).padStart(4, '0'))}`;
  } catch { return '—'; }
}

function warehouseSettingsView() {
  const s = getSettings();
  const whs = warehouses();
  return `
  ${pageHead({ title: 'تنظیمات انبار', sub: 'روش ارزش‌گذاری، مجوز موجودی منفی و هشدارها', back: '#/settings',
    actions: `<button class="btn btn-sm btn-primary" data-save-warehouse>${icon('save', 15)} ذخیره</button>` })}
  <div class="grid grid-2 section" style="align-items:start">
    <div class="card"><div class="card-head"><h3>ارزش‌گذاری و کنترل</h3></div>
      <label class="fld"><span>روش محاسبه بهای تمام‌شده</span><select class="sel" name="whMethod">
        <option value="WAVG" ${s.costMethod !== 'FIFO' ? 'selected' : ''}>میانگین موزون متحرک (WAVG)</option>
        <option value="FIFO" ${s.costMethod === 'FIFO' ? 'selected' : ''}>اولین صادره از اولین وارده (FIFO)</option>
      </select><span class="hint">تغییر روش فقط بر فروش‌های آینده اثر دارد؛ بهای فروش‌های ثبت‌شده دست‌نخورده می‌ماند.</span></label>
      <label class="check"><input type="checkbox" name="whNeg" ${s.allowNegativeStock ? 'checked' : ''}><span>اجازه موجودی منفی (فقط با تأیید مدیر)</span></label>
      <label class="check"><input type="checkbox" name="whLow" ${s.stock?.lowStockWarn !== false ? 'checked' : ''}><span>هشدار موجودی کم در داشبورد</span></label>
      ${field({ label: 'هشدار انقضا (روز)', name: 'whExpiry', value: s.stock?.expiryWarnDays ?? 30, type: 'number' })}
      <label class="fld"><span>انبار پیش‌فرض فروش</span><select class="sel" name="whDefault">${whs.map((w) => `<option value="${w.id}" ${s.stock?.defaultWarehouseId === w.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>
    </div>
    <div class="card"><div class="card-head"><h3>انبارها</h3><div class="spacer"></div><button class="btn btn-sm btn-ghost" data-new-wh>${icon('plus', 13)}</button></div>
      ${table({
    columns: [
      { key: 'name', label: 'نام' }, { key: 'kind', label: 'نوع' },
      { key: 'address', label: 'آدرس' },
    ], rows: whs, dense: true,
  })}
    </div>
  </div>`;
}

function accountingSettingsView() {
  const s = getSettings();
  const fundList = fundsBalances();
  return `
  ${pageHead({ title: 'تنظیمات حسابداری', sub: 'صندوق‌ها، بانک‌ها و باشگاه مشتریان', back: '#/settings',
    actions: `<button class="btn btn-sm btn-primary" data-save-acc>${icon('save', 15)} ذخیره</button>` })}
  <div class="grid grid-2 section" style="align-items:start">
    <div class="card"><div class="card-head"><h3>باشگاه مشتریان</h3></div>
      <label class="check"><input type="checkbox" name="lyEnabled" ${s.loyalty?.enabled !== false ? 'checked' : ''}><span>فعال بودن امتیاز وفاداری</span></label>
      ${field({ label: 'امتیاز به ازای هر ۱۰۰٬۰۰۰ تومان', name: 'lyRate', value: s.loyalty?.pointsPer100k ?? 1, type: 'number' })}
      ${field({ label: 'ارزش هر امتیاز (تومان)', name: 'lyValue', value: s.loyalty?.pointValue ?? 5000, type: 'money' })}
      <div class="divider"></div>
      <div class="card-head"><h3>حداقل مقدار عمده</h3></div>
      ${field({ label: 'حداقل تعداد فروش عمده (واحد پایه)', name: 'prWholesale', value: s.pricing?.wholesaleMinQty ?? 5, type: 'number' })}
      ${field({ label: 'حداقل تعداد قیمت ویژه', name: 'prSpecial', value: s.pricing?.specialMinQty ?? 20, type: 'number' })}
    </div>
    <div class="card"><div class="card-head"><h3>حساب‌های نقدی</h3><div class="spacer"></div><button class="btn btn-sm btn-ghost" data-new-fund>${icon('plus', 13)} حساب</button></div>
      ${table({
    columns: [
      { key: 'name', label: 'نام' },
      { key: 'type', label: 'نوع', render: (r) => r.type === 'bank' ? 'بانک' : 'صندوق' },
      { key: 'accountCode', label: 'کد حساب', render: (r) => `<span dir="ltr">${esc(r.accountCode)}</span>` },
      { key: 'balance', label: 'موجودی', type: 'money' },
    ], rows: fundList, dense: true,
  })}
      <div class="hint">هر حساب نقدی یک کد معین مستقل در ساختار حساب‌ها دارد تا گردش هر بانک/صندوق جداگانه قابل پیگیری باشد.</div>
    </div>
  </div>`;
}

function themeView() {
  const theme = document.documentElement.dataset.theme || 'light';
  const info = themeInfo(theme);
  const lightThemes = THEMES.filter((t) => t.scheme === 'light');
  const darkThemes = THEMES.filter((t) => t.scheme === 'dark');
  const card = (t) => `
    <button class="theme-card ${theme === t.id ? 'active' : ''}" data-set-theme="${t.id}" aria-pressed="${theme === t.id}">
      <div class="theme-preview" data-preview="${t.id}">
        <span class="tp-rail"></span>
        <span class="tp-bar"></span>
        <span class="tp-card a"></span>
        <span class="tp-card b"></span>
      </div>
      <div class="swatches">${t.swatches.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
      <div class="row between" style="gap:6px">
        <b>${esc(t.label)}</b>
        ${theme === t.id ? '<span class="badge success">فعال</span>' : `<span class="badge">${t.scheme === 'dark' ? 'تیره' : 'روشن'}</span>`}
      </div>
      <span class="small muted">${esc(t.sub)}</span>
    </button>`;
  return `
  ${pageHead({ title: 'تم و ظاهر', sub: `${toFa(THEMES.length)} تم آماده — کریستالی سه‌بعدی، شیشه‌ای، بنتو، نئومورفیسم، سوئیسی و تیرهٔ لوکس`, back: '#/settings',
    actions: `<button class="btn btn-sm btn-ghost" data-theme-toggle>${icon('refresh', 14)} جابه‌جایی روشن/تیره</button>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'تم فعلی', value: esc(info.label), icon: 'settings', tone: 'gold' })}
    ${kpi({ label: 'طرح رنگ', value: info.scheme === 'dark' ? 'تیره' : 'روشن', icon: info.scheme === 'dark' ? 'moon' : 'sun', tone: 'info' })}
    ${kpi({ label: 'تم‌های روشن', value: toFa(lightThemes.length), unit: 'تم', icon: 'sun' })}
    ${kpi({ label: 'تم‌های تیره', value: toFa(darkThemes.length), unit: 'تم', icon: 'moon' })}
  </div>
  <div class="card section">
    <div class="card-head"><h3>تم‌های روشن</h3><div class="spacer"></div><span class="small muted">${toFa(lightThemes.length)} تم</span></div>
    <div class="theme-gallery">${lightThemes.map(card).join('')}</div>
  </div>
  <div class="card section">
    <div class="card-head"><h3>تم‌های تیره</h3><div class="spacer"></div><span class="small muted">${toFa(darkThemes.length)} تم</span></div>
    <div class="theme-gallery">${darkThemes.map(card).join('')}</div>
    <div class="hint" style="margin-top:10px">تم انتخابی روی همین دستگاه ذخیره می‌شود و در اجرای بعدی حفظ می‌گردد؛ رنگ نوار مرورگر (theme-color) هم با تم هماهنگ می‌شود. قالب چاپ فاکتور مستقل از تم است و همیشه روشن و خوانا چاپ می‌شود.</div>
  </div>
  <div class="grid grid-2 section" style="align-items:start">
    <div class="card"><div class="card-head"><h3>پالت برند (تم پایه)</h3></div>
      <div class="stack small">
        ${[['اسپرسو', '#3B241B'], ['قهوه تیره', '#211713'], ['کرم', '#F3EBDD'], ['طلایی', '#C69B52'], ['پس‌زمینه روشن', '#F8F6F1'], ['موفق', '#27845D'], ['هشدار', '#D9534F']].map(([n, c]) => `<div class="row between"><span>${n}</span><span class="row" style="gap:8px"><code dir="ltr">${c}</code><i style="width:26px;height:18px;border-radius:5px;background:${c};display:inline-block;border:1px solid var(--line)"></i></span></div>`).join('')}
      </div>
    </div>
    <div class="card"><div class="card-head"><h3>تایپوگرافی و جهت</h3></div>
      <div class="stack small">
        <div class="row between"><span>فونت</span><b>وزیرمتن (محلی، آفلاین)</b></div>
        <div class="row between"><span>جهت چیدمان</span><b>راست‌به‌چپ (RTL)</b></div>
        <div class="row between"><span>منوی اصلی</span><b>سمت راست</b></div>
        <div class="row between"><span>اعداد</span><b>فارسی</b></div>
        <div class="row between"><span>تقویم</span><b>جلالی</b></div>
      </div>
      <div class="divider"></div>
      <div class="small muted">همهٔ تم‌ها روی پوستهٔ راست‌به‌چپ، منوی راست، جدول‌ها، نمودارها و نوار پایین موبایل اعمال می‌شوند.</div>
    </div>
  </div>`;
}

/* ---------------- پشتیبان‌گیری ---------------- */
function backupView() {
  const last = repo.get('meta', 'backup');
  const rp = repo.get('meta', 'restorePoint');
  const sizes = STORE_NAMES.map((s) => [s, repo.all(s).length]).filter(([, n]) => n);
  return `
  ${pageHead({ title: 'پشتیبان‌گیری و بازیابی', sub: 'خروجی کامل JSON، بازیابی امن با نقطه بازگردانی و کنترل سلامت', back: '#/settings',
    actions: `<button class="btn btn-sm btn-primary" data-backup-now>${icon('download', 14)} پشتیبان کامل</button>` })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'آخرین پشتیبان', value: last?.lastAt ? jDate(last.lastAt.slice(0, 10)) : 'ثبت نشده', icon: 'shield', tone: last ? 'success' : 'danger' })}
    ${kpi({ label: 'تعداد رکوردها', value: toFa(sizes.reduce((a, [, n]) => a + n, 0)), unit: 'رکورد', icon: 'layers' })}
    ${kpi({ label: 'نقطه بازگردانی', value: rp?.at ? jDate(rp.at.slice(0, 10)) : 'ندارد', icon: 'refresh', tone: rp ? 'info' : 'gold' })}
    ${kpi({ label: 'نسخه ساختار', value: toFa(BACKUP_VERSION), icon: 'settings' })}
  </div>
  <div class="grid grid-2 section" style="align-items:start">
    <div class="stack">
      <div class="card"><div class="card-head"><h3>پشتیبان و بازیابی</h3></div>
        <div class="btn-row">
          <button class="btn btn-sm btn-primary" data-backup-now>${icon('download', 14)} پشتیبان JSON</button>
          <button class="btn btn-sm btn-ghost" data-backup-excel>${icon('file', 14)} اکسل چندشیت</button>
          <button class="btn btn-sm btn-ghost" data-restore>${icon('upload', 14)} بازیابی از فایل</button>
        </div>
        <div class="divider"></div>
        <div class="stack small">
          <div class="row between"><span class="muted">چک‌سام آخرین پشتیبان</span><b dir="ltr" class="small">${esc((last?.checksum || '').slice(0, 16) || '—')}</b></div>
          <div class="row between"><span class="muted">حالت بازیابی</span><b>جایگزینی کامل با نقطه بازگردانی</b></div>
          <div class="row between"><span class="muted">گزارش خطای بازیابی</span><b>فعال (فایل ناقص رد می‌شود)</b></div>
        </div>
        ${rp?.at ? `<div class="divider"></div><button class="btn btn-sm btn-gold btn-block" data-rollback>${icon('refresh', 14)} بازگشت به نقطه بازگردانی (${jDate(rp.at.slice(0, 10))})</button>` : ''}
      </div>
      <div class="card"><div class="card-head"><h3>کنترل سلامت داده</h3></div>
        <p class="small muted">توازن اسناد، تطابق موجودی با گردش انبار، شماره‌های تکراری، اسناد یتیم و ترازنامه بررسی می‌شود.</p>
        <button class="btn btn-sm btn-ghost" data-health>${icon('shield', 14)} اجرای بررسی</button>
        <div id="healthBox" style="margin-top:10px"></div>
      </div>
      <div class="card"><div class="card-head"><h3>حذف داده‌ها</h3></div>
        <p class="small muted">پاک‌سازی کامل اسناد با نگه‌داشتن حساب‌ها، کاربران و انبارها. پیش از پاک‌سازی، نقطه بازگردانی ساخته می‌شود.</p>
        <button class="btn btn-sm btn-danger" data-reset>${icon('trash', 14)} شروع از صفر</button>
      </div>
    </div>
    <div class="card"><div class="card-head"><h3>محتوای پشتیبان</h3><div class="spacer"></div><span class="small muted">${toFa(sizes.length)} مجموعه</span></div>
      ${table({ columns: [{ key: 'name', label: 'مجموعه' }, { key: 'count', label: 'تعداد', type: 'num' }], rows: sizes.map(([name, count]) => ({ name: STORE_LABELS[name] || name, count })), dense: true })}
      <div class="hint">پشتیبان شامل تنظیمات، کاربران، اسناد، گردش انبار، لایه‌های بهای تمام‌شده و دفتر روزنامه است.</div>
    </div>
  </div>`;
}

const STORE_LABELS = {
  meta: 'تنظیمات و متادیتا', users: 'کاربران', audit: 'گزارش فعالیت', categories: 'دسته‌بندی', brands: 'برندها',
  products: 'کالاها', warehouses: 'انبارها', stockMoves: 'گردش انبار', batches: 'بچ‌ها', costLayers: 'لایه‌های بهای تمام‌شده',
  customers: 'مشتریان', suppliers: 'تأمین‌کنندگان', purchases: 'خریدها', purchaseReturns: 'برگشت خرید',
  sales: 'فروش‌ها', salesReturns: 'برگشت فروش', proformas: 'پیش‌فاکتورها', payments: 'دریافت/پرداخت', cheques: 'چک‌ها',
  expenses: 'هزینه‌ها', incomes: 'درآمدها', funds: 'صندوق و بانک', accounts: 'کدینگ حساب‌ها', journal: 'دفتر روزنامه',
  equipmentUnits: 'تجهیزات', serviceTickets: 'اسناد خدمات', transfers: 'انتقال انبار', counts: 'انبارگردانی', contacts: 'پیگیری‌ها',
};

/* ---------------- صفحه ---------------- */
export const page = {
  title: 'تنظیمات',

  render(params) {
    const sub = params.segments[0] || '';
    if (!sub || sub === 'business') return { title: 'تنظیمات کسب‌وکار', subtitle: 'هویت برند', html: businessView() };
    if (sub === 'users') return { title: 'کاربران و دسترسی', subtitle: 'نقش‌ها و گزارش فعالیت', html: usersView() };
    if (sub === 'invoice') return { title: 'تنظیمات فاکتور', subtitle: 'سربرگ و مالیات', html: invoiceSettingsView() };
    if (sub === 'warehouse') return { title: 'تنظیمات انبار', subtitle: 'ارزش‌گذاری و هشدار', html: warehouseSettingsView() };
    if (sub === 'accounting') return { title: 'تنظیمات حسابداری', subtitle: 'صندوق، بانک و وفاداری', html: accountingSettingsView() };
    if (sub === 'theme') return { title: 'تم و ظاهر', subtitle: 'روشن و تاریک', html: themeView() };
    if (sub === 'backup') return { title: 'پشتیبان‌گیری', subtitle: 'بازیابی و سلامت داده', html: backupView() };
    return { title: 'تنظیمات', subtitle: '', html: businessView() };
  },

  mount(root, params) {
    const sub = params.segments[0] || 'business';
    const rerender = async () => { const { renderRoute } = await import('../app.js'); renderRoute(); };

    if (sub === 'business' || !params.segments[0]) {
      root.querySelector('[data-save-business]')?.addEventListener('click', () => guard(async () => {
        await saveSettings({
          business: {
            name: fv(root, 'bName'), nameEn: fv(root, 'bNameEn'), slogan: fv(root, 'bSlogan'),
            phone: fv(root, 'bPhone'), mobile: fv(root, 'bMobile'), email: fv(root, 'bEmail'),
            website: fv(root, 'bWeb'), address: fv(root, 'bAddress'), city: fv(root, 'bCity'),
            economicCode: fv(root, 'bEco'), nationalId: fv(root, 'bNat'),
          },
        });
        toast('اطلاعات کسب‌وکار ذخیره شد', 'success');
        await rerender();
      }, null));
      root.querySelector('[data-seed]')?.addEventListener('click', () => guard(async () => {
        if (!(await confirmDialog({ title: 'بارگذاری داده نمونه', text: 'داده نمونه شامل کالاها، مشتریان، خرید و فروش است. فقط روی سامانه خالی قابل بارگذاری است.', confirmLabel: 'بساز', tone: 'primary' }))) return;
        const prog = progressOverlay('ساخت دادهٔ نمونه…');
        try {
          const res = await seedDemoData({ onProgress: (m) => prog.set(m) });
          await loadAll();
          prog.close();
          toast(`داده نمونه بارگذاری شد — ${toFa(res.products)} کالا، ${toFa(res.customers)} مشتری، ${toFa(res.sales)} فروش`, 'success');
          await rerender();
        } catch (e) { prog.close(); throw e; }
      }, null));
      root.querySelector('[data-purge]')?.addEventListener('click', () => guard(async () => {
        if (!(await confirmDialog({ title: 'حذف داده نمونه', text: 'همه اسناد با علامت نمونه حذف می‌شوند و ترازنامه صفر می‌شود. اسناد واقعی دست‌نخورده می‌مانند.', confirmLabel: 'حذف کن', tone: 'danger' }))) return;
        const prog = progressOverlay('حذف دادهٔ نمونه…');
        const res = await purgeDemoData().catch((e) => { prog.close(); throw e; });
        prog.close();
        const total = Object.values(res).reduce((a, b) => a + b, 0);
        toast(`داده نمونه حذف شد (${toFa(total)} سند)`, 'success');
        await loadAll(); await rerender();
      }, null));
      return;
    }
    if (sub === 'users') {
      root.querySelector('[data-new-user]')?.addEventListener('click', () => userModal(null));
      root.querySelectorAll('[data-edit-user]').forEach((b) => b.addEventListener('click', () => userModal(repo.get('users', b.dataset.editUser))));
      root.querySelectorAll('[data-login]').forEach((b) => b.addEventListener('click', () => guard(async () => {
        await saveSettings({ currentUser: b.dataset.login });
        toast(`کاربر جاری: ${repo.get('users', b.dataset.login)?.name}`, 'success');
        await rerender();
      }, null)));
      return;
    }
    if (sub === 'invoice') {
      root.querySelector('[data-save-invoice]')?.addEventListener('click', () => guard(async () => {
        await saveSettings({
          taxEnabled: root.querySelector('[name="stTax"]').checked, taxRate: fnum(root, 'stTaxRate'),
          invoice: {
            footer: fv(root, 'ivFooter'), terms: fv(root, 'ivTerms'), bankInfo: fv(root, 'ivBank'),
            showLogo: root.querySelector('[name="ivLogo"]').checked, showWords: root.querySelector('[name="ivWords"]').checked,
          },
        });
        toast('تنظیمات فاکتور ذخیره شد', 'success');
      }, null));
      return;
    }
    if (sub === 'warehouse') {
      root.querySelector('[data-save-warehouse]')?.addEventListener('click', () => guard(async () => {
        await saveSettings({
          costMethod: fv(root, 'whMethod'), allowNegativeStock: root.querySelector('[name="whNeg"]').checked,
          stock: {
            defaultWarehouseId: fv(root, 'whDefault'),
            expiryWarnDays: fnum(root, 'whExpiry'),
            lowStockWarn: root.querySelector('[name="whLow"]').checked,
          },
        });
        toast('تنظیمات انبار ذخیره شد', 'success');
        await rerender();
      }, null));
      root.querySelector('[data-new-wh]')?.addEventListener('click', () => {
        openModal({
          title: 'انبار جدید', size: 'slim',
          body: `<div class="stack">${field({ label: 'نام انبار', name: 'whName', required: true })}
            <label class="fld"><span>نوع</span><select class="sel" name="whKind"><option value="coffee">قهوه</option><option value="consumable">مصرفی و بسته‌بندی</option><option value="equipment">تجهیزات</option><option value="parts">قطعات</option></select></label>
            ${field({ label: 'آدرس', name: 'whAddress' })}</div>`,
          footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="whSave">ذخیره</button>`,
        });
        const mr = document.getElementById('modalRoot');
        mr.querySelector('#whSave').addEventListener('click', () => guard(async () => {
          await saveWarehouse({ name: fv(mr, 'whName'), kind: fv(mr, 'whKind'), note: fv(mr, 'whAddress') });
          closeModal(); toast('انبار ذخیره شد', 'success'); await rerender();
        }, null));
      });
      return;
    }
    if (sub === 'accounting') {
      root.querySelector('[data-save-acc]')?.addEventListener('click', () => guard(async () => {
        await saveSettings({
          loyalty: {
            enabled: root.querySelector('[name="lyEnabled"]').checked,
            pointsPer100k: fnum(root, 'lyRate'), pointValue: fnum(root, 'lyValue'),
          },
          pricing: { ...(getSettings().pricing || {}), wholesaleMinQty: fnum(root, 'prWholesale'), specialMinQty: fnum(root, 'prSpecial') },
        });
        toast('تنظیمات حسابداری ذخیره شد', 'success');
      }, null));
      root.querySelector('[data-new-fund]')?.addEventListener('click', () => {
        openModal({
          title: 'حساب نقدی جدید', size: 'slim',
          body: `<div class="stack">${field({ label: 'نام', name: 'fdName', required: true })}
            <label class="fld"><span>نوع</span><select class="sel" name="fdType"><option value="cash">صندوق</option><option value="bank">بانک</option></select></label>
            ${field({ label: 'نام بانک', name: 'fdBank' })}
            ${field({ label: 'مانده افتتاحیه', name: 'fdOpening', type: 'money' })}</div>`,
          footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="fdSave">ذخیره</button>`,
        });
        const mr = document.getElementById('modalRoot');
        mr.querySelector('#fdSave').addEventListener('click', () => guard(async () => {
          await saveFund({ name: fv(mr, 'fdName'), type: fv(mr, 'fdType'), bankName: fv(mr, 'fdBank'), openingBalance: fnum(mr, 'fdOpening') });
          closeModal(); toast('حساب ذخیره شد', 'success'); await rerender();
        }, null));
      });
      return;
    }
    if (sub === 'theme') {
      root.querySelectorAll('[data-set-theme]').forEach((b) => b.addEventListener('click', () => guard(async () => {
        const { chooseTheme } = await import('../app.js');
        chooseTheme(b.dataset.setTheme);
        toast(`تم «${themeInfo(b.dataset.setTheme).label}» اعمال شد`, 'success');
        await rerender();
      }, null)));
      root.querySelector('[data-theme-toggle]')?.addEventListener('click', () => guard(async () => {
        const { toggleTheme } = await import('../app.js');
        toggleTheme();
        await rerender();
      }, null));
      return;
    }
    if (sub === 'backup') {
      root.querySelectorAll('[data-backup-now]').forEach((b) => b.addEventListener('click', () => guard(async () => {
        const payload = await exportBackup({ note: 'پشتیبان دستی' });
        download(backupFileName(), JSON.stringify(payload, null, 2), 'application/json');
        toast('فایل پشتیبان دانلود شد', 'success');
        await rerender();
      }, null)));
      root.querySelector('[data-backup-excel]')?.addEventListener('click', () => guard(async () => {
        const sheets = STORE_NAMES.filter((s) => repo.all(s).length).map((store) => {
          const rows = repo.all(store);
          const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].slice(0, 14);
          return {
            title: STORE_LABELS[store] || store,
            subtitle: `${toFa(rows.length)} رکورد`,
            columns: keys.map((k) => ({ key: k, label: k })),
            rows: rows.map((r) => Object.fromEntries(keys.map((k) => [k, typeof r[k] === 'object' && r[k] !== null ? JSON.stringify(r[k]) : r[k]]))),
            totals: {},
          };
        });
        await exportSheets(sheets, 'CHAW-COFFEE-DATA.xlsx');
        toast('فایل اکسل چندشیت ساخته شد', 'success');
      }, null));
      root.querySelector('[data-restore]')?.addEventListener('click', () => {
        openModal({
          title: 'بازیابی از فایل پشتیبان', size: 'slim',
          body: `<div class="stack">
            <input type="file" id="bkFile" class="inp" accept=".json,application/json">
            <div class="hint">فایل اصلی جایگزین می‌شود؛ پیش از بازیابی یک نقطه بازگردانی از وضعیت فعلی ساخته می‌شود. فایل ناقص یا دستکاری‌شده رد می‌شود.</div>
            <div id="bkReport"></div>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="bkDo">بررسی و بازیابی</button>`,
        });
        const mr = document.getElementById('modalRoot');
        mr.querySelector('#bkDo').addEventListener('click', () => guard(async () => {
          const file = mr.querySelector('#bkFile').files?.[0];
          if (!file) throw new Error('فایل پشتیبان را انتخاب کنید');
          const text = await file.text();
          let payload;
          try { payload = JSON.parse(text); } catch { throw new Error('فایل JSON معتبر نیست'); }
          const v = await validateBackup(payload);
          mr.querySelector('#bkReport').innerHTML = `<div class="stack small">
            <div class="row between"><span>اعتبار</span><b class="${v.ok ? 'text-success' : 'text-danger'}">${v.ok ? 'معتبر' : 'مشکل دارد'}</b></div>
            ${v.problems.map((p) => `<div class="small text-danger">• ${esc(p)}</div>`).join('')}
            ${Object.entries(v.counts).filter(([, n]) => n).slice(0, 12).map(([s, n]) => `<div class="row between"><span class="muted">${STORE_LABELS[s] || s}</span><span>${toFa(n)}</span></div>`).join('')}
          </div>`;
          if (!v.ok) throw new Error('بازیابی متوقف شد — گزارش خطا در پنجره نمایش داده شد');
          await restoreBackup(payload, { mode: 'replace' });
          await loadAll();
          closeModal();
          toast('داده‌ها با موفقیت بازیابی شد', 'success');
          await rerender();
        }, null));
      });
      root.querySelector('[data-rollback]')?.addEventListener('click', () => guard(async () => {
        if (!(await confirmDialog({ title: 'بازگشت به نقطه بازگردانی', text: 'وضعیت فعلی با نقطه بازگردانی جایگزین می‌شود.', danger: true }))) return;
        await rollbackToRestorePoint();
        await loadAll();
        toast('بازگردانی انجام شد', 'success');
        await rerender();
      }, null));
      root.querySelector('[data-health]')?.addEventListener('click', () => guard(async () => {
        const res = await integrityCheck();
        root.querySelector('#healthBox').innerHTML = `<div class="stack small">
          <div class="row between"><span>بررسی‌شده در</span><b>${jDate(String(res.checkedAt).slice(0, 10))}</b></div>
          <div class="row between"><span>خطا</span><b class="text-danger">${toFa(res.errors.length)}</b></div>
          <div class="row between"><span>هشدار</span><b>${toFa(res.warnings.length)}</b></div>
          ${res.problems.slice(0, 8).map((p) => `<div class="small ${p.level === 'error' ? 'text-danger' : 'muted'}">• [${p.area}] ${esc(p.message)}</div>`).join('')}
          ${res.problems.some((p) => p.fix) ? `<button class="btn btn-sm btn-gold" id="autoFix">اصلاح خودکار موارد قابل رفع</button>` : ''}
        </div>`;
        mr_bindAutoFix(root);
      }, null));
      root.querySelector('[data-reset]')?.addEventListener('click', () => guard(async () => {
        if (!(await confirmDialog({ title: 'شروع از صفر', text: 'همه اسناد حذف می‌شوند. حساب‌ها، کاربران و انبارها حفظ می‌شوند و نقطه بازگردانی ساخته می‌شود.', danger: true }))) return;
        await resetAllData({ keepSettings: true });
        await loadAll();
        toast('داده‌ها پاک شد؛ نقطه بازگردانی ساخته شد', 'success');
        await rerender();
      }, null));
    }
  },
};

function mr_bindAutoFix(root) {
  root.querySelector('#autoFix')?.addEventListener('click', () => guard(async () => {
    const res = await integrityCheck();
    const n = await autoFixIssues(res);
    toast(`${toFa(n)} مورد اصلاح شد`, 'success');
    const { renderRoute } = await import('../app.js'); renderRoute();
  }, null));
}
