/* ============================================================
   CHAW COFFEE — صفحات کالاها: فهرست، فرم کالا، دسته‌بندی، برند، بسته‌بندی، قیمت‌گذاری
   ============================================================ */

import { repo } from '../core/db.js';
import { money, fmt, num, qty, toFa, esc, sortBy, todayISO, normalize, pct, round2 } from '../core/utils.js';
import { jDate, jDateLong } from '../core/jalaali.js';
import {
  icon, card, kpi, table, field, openModal, closeModal, toast, guard, initInputs, fv, fnum, picker, pickValue,
  pageHead, emptyState, printHTML, confirmDialog, dateValue, Badges, initDatePickers,
} from '../ui/components.js';
import {
  PRODUCT_KINDS, kindLabel, DEFAULT_UNITS, categories, brands, products, warehouses, categoryName, brandName,
  activeProducts, saveCategory, deleteCategory, saveBrand, deleteBrand, saveProduct, deleteProduct, setProductActive,
  searchProducts, catalogStats,
} from '../services/catalog.js';
import { stockIn, totalStock, inventoryValue, saleUnits, unitFactor, lowStockProducts } from '../services/inventory.js';
import { exportReportExcel, reportPrintHTML } from '../ui/excel.js';
import { getSettings } from '../services/settings.js';

const ROAST_LEVELS = ['روشن', 'متوسط-روشن', 'متوسط', 'متوسط-تیره', 'تیره', 'اسپرسو (تیره)'];
const GRINDS = ['دانه کامل', 'اسپرسو', 'موکاپات', 'V60', 'فرنچ‌پرس', 'ترک', 'قهوه جوش'];
const BEAN_TYPES = ['عربیکا', 'رابوستا', 'ترکیبی'];
const PACK_TYPES = ['کیسه یک‌طرفه', 'بسته وکیوم', 'قوطی', 'کارتن', 'بسته کاغذی'];
const ORIGINS = ['اتیوپی', 'کلمبیا', 'برزیل', 'ویتنام', 'اندونزی', 'هند', 'کاستاریکا', 'کنیا', 'گواتمالا', 'ایران (ترکیبی)'];
const PRICE_LEVELS_FA = [
  { key: 'priceRetail', label: 'خرده‌فروشی' }, { key: 'priceWholesale', label: 'عمده' },
  { key: 'priceColleague', label: 'همکار' }, { key: 'priceAgency', label: 'نمایندگی' }, { key: 'priceSpecial', label: 'ویژه' },
];

/* ---------------- فرم کالا ---------------- */
const pf = { units: [], packages: [], breaks: [], coffee: {}, equipment: {}, isNew: true, id: '' };

function loadForm(p) {
  pf.isNew = !p;
  pf.id = p?.id || '';
  pf.units = (p?.units || []).map((u) => ({ ...u }));
  pf.packages = (p?.packages || []).map((x) => ({ ...x }));
  pf.breaks = (p?.breaks || []).map((b) => ({ ...b }));
  pf.coffee = { ...(p?.coffee || {}) };
  pf.equipment = { ...(p?.equipment || {}) };
}

function collectRows(root) {
  const u = [...root.querySelectorAll('[data-unit-row]')].map((tr) => ({
    name: tr.querySelector('[data-u-name]').value.trim(),
    factor: num(tr.querySelector('[data-u-factor]').value),
    sale: tr.querySelector('[data-u-sale]').checked,
  })).filter((x) => x.name);
  const pk = [...root.querySelectorAll('[data-pkg-row]')].map((tr) => ({
    name: tr.querySelector('[data-p-name]').value.trim(),
    baseQty: num(tr.querySelector('[data-p-qty]').value),
    cost: num(tr.querySelector('[data-p-cost]').value),
    price: num(tr.querySelector('[data-p-price]').value),
    barcode: tr.querySelector('[data-p-barcode]').value.trim(),
  })).filter((x) => x.name);
  const br = [...root.querySelectorAll('[data-break-row]')].map((tr) => ({
    minQty: num(tr.querySelector('[data-b-min]').value),
    percent: num(tr.querySelector('[data-b-percent]').value),
    price: num(tr.querySelector('[data-b-price]').value),
    label: tr.querySelector('[data-b-label]').value.trim(),
  })).filter((x) => x.minQty > 0);
  if (u.length || root.querySelector('[data-unit-row]')) pf.units = u;
  if (pk.length || root.querySelector('[data-pkg-row]')) pf.packages = pk;
  if (br.length || root.querySelector('[data-break-row]')) pf.breaks = br;
}

function unitsHTML() {
  return `<div class="table-wrap"><table class="tbl dense"><thead><tr>
      <th>نام واحد</th><th style="width:150px">ضریب تبدیل</th><th style="width:80px">قابل فروش</th><th style="width:40px"></th></tr></thead>
    <tbody>${(pf.units.length ? pf.units : [{ name: '', factor: 1000, sale: true }]).map((u, i) => `<tr data-unit-row>
      <td data-label="نام واحد"><input class="inp" data-u-name value="${esc(u.name)}" placeholder="کیلوگرم"></td>
      <td data-label="ضریب تبدیل"><input class="inp num" inputmode="decimal" data-u-factor value="${toFa(fmt(u.factor))}" placeholder="۱۰۰۰"></td>
      <td data-label="قابل فروش"><label class="check"><input type="checkbox" data-u-sale ${u.sale !== false ? 'checked' : ''}><span class="sr">فروش</span></label></td>
      <td class="no-label"><button class="btn btn-sm btn-danger" data-del-unit="${i}" aria-label="حذف واحد">${icon('trash', 13)}</button></td></tr>`).join('')}
    </tbody></table></div>
    <div class="row" style="margin-top:6px"><button class="btn btn-sm btn-ghost" data-add-unit>${icon('plus', 13)} واحد</button>
      <div class="row" style="gap:4px;margin-inline-start:auto">${DEFAULT_UNITS.slice(0, 5).map((u) => `<button class="chip" data-preset-unit="${esc(u.name)}" data-factor="${u.factor}">${esc(u.name)}</button>`).join('')}</div></div>`;
}

function packagesHTML() {
  return `<div class="table-wrap"><table class="tbl dense"><thead><tr>
      <th>بسته‌بندی</th><th style="width:110px">مقدار (واحد پایه)</th><th style="width:110px">هزینه بسته</th><th style="width:110px">قیمت فروش</th><th style="width:120px">بارکد</th><th style="width:40px"></th></tr></thead>
    <tbody>${pf.packages.map((p, i) => `<tr data-pkg-row>
      <td data-label="نام بسته"><input class="inp" data-p-name value="${esc(p.name)}" placeholder="بسته ۲۵۰ گرمی"></td>
      <td data-label="مقدار (واحد پایه)"><input class="inp num" inputmode="decimal" data-p-qty value="${toFa(fmt(p.baseQty))}" placeholder="۲۵۰"></td>
      <td data-label="هزینهٔ بسته"><input class="inp money" inputmode="numeric" data-p-cost value="${toFa(fmt(p.cost))}" placeholder="۵۰۰۰"></td>
      <td data-label="قیمت فروش"><input class="inp money" inputmode="numeric" data-p-price value="${toFa(fmt(p.price))}" placeholder="۲۵۰۰۰۰"></td>
      <td data-label="بارکد"><input class="inp" data-p-barcode value="${esc(p.barcode || '')}" dir="ltr"></td>
      <td class="no-label"><button class="btn btn-sm btn-danger" data-del-pkg="${i}" aria-label="حذف بسته">${icon('trash', 13)}</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted small no-label">بسته‌بندی تعریف نشده — فروش با واحد پایه و واحدهای تبدیل انجام می‌شود.</td></tr>'}
    </tbody></table></div>
    <div class="row" style="margin-top:6px"><button class="btn btn-sm btn-ghost" data-add-pkg>${icon('plus', 13)} بسته‌بندی</button></div>`;
}

function breaksHTML() {
  return `<div class="table-wrap"><table class="tbl dense"><thead><tr>
      <th style="width:130px">از مقدار (واحد پایه)</th><th style="width:120px">تخفیف ٪</th><th style="width:130px">یا قیمت ثابت</th><th>برچسب</th><th style="width:40px"></th></tr></thead>
    <tbody>${pf.breaks.map((b, i) => `<tr data-break-row>
      <td data-label="از مقدار"><input class="inp num" inputmode="decimal" data-b-min value="${toFa(fmt(b.minQty))}"></td>
      <td data-label="تخفیف ٪"><input class="inp num" inputmode="decimal" data-b-percent value="${b.percent ? toFa(fmt(b.percent)) : ''}"></td>
      <td data-label="قیمت ثابت"><input class="inp money" inputmode="numeric" data-b-price value="${b.price ? toFa(fmt(b.price)) : ''}"></td>
      <td data-label="برچسب"><input class="inp" data-b-label value="${esc(b.label || '')}" placeholder="پله عمده ۵ کیلو"></td>
      <td class="no-label"><button class="btn btn-sm btn-danger" data-del-break="${i}" aria-label="حذف پله">${icon('trash', 13)}</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted small no-label">پله تعداد تعریف نشده است.</td></tr>'}
    </tbody></table></div>
    <div class="row" style="margin-top:6px"><button class="btn btn-sm btn-ghost" data-add-break>${icon('plus', 13)} پله تعداد</button></div>`;
}

function formHTML(p) {
  const isCoffee = (p?.kind || 'coffee') === 'coffee';
  const isEquip = (p?.kind || '') === 'equipment';
  const c = pf.coffee || {};
  const eq = pf.equipment || {};
  return `
  ${pageHead({
    title: pf.isNew ? 'کالای جدید' : `ویرایش ${esc(p?.name || '')}`,
    sub: 'اطلاعات پایه، واحد و بسته‌بندی، قیمت‌گذاری چندسطحی و ویژگی‌های قهوه',
    back: '#/products',
    actions: `${!pf.isNew ? `<a class="btn btn-sm btn-ghost" href="#/warehouse/cardex?product=${pf.id}">${icon('layers', 14)} کاردکس</a>` : ''}
      <button class="btn btn-sm btn-primary" data-save-product>${icon('save', 15)} ذخیره کالا</button>`,
  })}
  <div class="grid" style="grid-template-columns:minmax(0,1.5fr) minmax(280px,1fr);align-items:start">
    <div class="stack">
      <div class="card">
        <div class="card-head"><h3>اطلاعات پایه</h3></div>
        <div class="form-grid">
          ${field({ label: 'نام کالا', name: 'pName', value: p?.name, required: true, placeholder: 'قهوه اسپرسو بلند — ۷۰٪ عربیکا' })}
          <label class="fld"><span>نوع کالا</span><select class="sel" name="pKind">${PRODUCT_KINDS.map((k) => `<option value="${k.key}" ${(p?.kind || 'coffee') === k.key ? 'selected' : ''}>${k.label}</option>`).join('')}</select></label>
          <label class="fld"><span>دسته‌بندی</span><select class="sel" name="pCategory">${categories().map((cat) => `<option value="${cat.id}" ${p?.categoryId === cat.id ? 'selected' : ''}>${esc(cat.name)} (${kindLabel(cat.kind)})</option>`).join('')}</select></label>
          <label class="fld"><span>برند</span><select class="sel" name="pBrand"><option value="">بدون برند</option>${brands().map((b) => `<option value="${b.id}" ${p?.brandId === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
          ${field({ label: 'کد کالا', name: 'pCode', value: p?.code, dir: 'ltr', placeholder: 'P-1001' })}
          ${field({ label: 'بارکد', name: 'pBarcode', value: p?.barcode, dir: 'ltr', placeholder: '6260000000000' })}
          ${field({ label: 'واحد پایه', name: 'pBase', value: p?.baseUnit || 'گرم', hint: 'همه موجودی‌ها و بهای تمام‌شده بر مبنای این واحد محاسبه می‌شود' })}
          ${field({ label: 'محل نگهداری', name: 'pLocation', value: p?.storageLocation, placeholder: 'قفسه A-۳' })}
          ${field({ label: 'حداقل موجودی', name: 'pMin', value: p?.minStock ?? 0, type: 'number' })}
          ${field({ label: 'نقطه سفارش', name: 'pReorder', value: p?.reorderPoint ?? 0, type: 'number' })}
          <label class="fld full"><span>توضیحات</span><textarea class="inp" name="pDesc" rows="2">${esc(p?.description || '')}</textarea></label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>قیمت‌گذاری</h3><div class="spacer"></div><span class="small muted">تومان — بر مبنای واحد پایه</span></div>
        <div class="form-grid" style="grid-template-columns:repeat(3,1fr)">
          ${field({ label: 'قیمت خرید', name: 'pBuy', value: p?.purchasePrice ?? 0, type: 'money' })}
          ${PRICE_LEVELS_FA.map((lvl) => field({ label: `قیمت ${lvl.label}`, name: `p_${lvl.key}`, value: p?.[lvl.key] ?? 0, type: 'money' })).join('')}
        </div>
        <div class="divider"></div>
        <div class="card-head" style="margin-bottom:6px"><h4>پله‌های تعداد</h4><div class="spacer"></div><span class="small muted">بر مبنای مقدار واحد پایه</span></div>
        <div id="breaksWrap">${breaksHTML()}</div>
      </div>

      <div class="card">
        <div class="card-head"><h3>واحدهای تبدیل</h3><div class="spacer"></div><span class="small muted">مثلاً ۱ کیلوگرم = ۱۰۰۰ گرم</span></div>
        <div id="unitsWrap">${unitsHTML()}</div>
      </div>

      <div class="card">
        <div class="card-head"><h3>بسته‌بندی‌ها</h3><div class="spacer"></div><span class="small muted">فروش بسته ۲۵۰ گرمی دقیقاً ۲۵۰ گرم کسر می‌کند</span></div>
        <div id="pkgWrap">${packagesHTML()}</div>
      </div>

      <div class="card" id="coffeeCard" style="${isCoffee ? '' : 'display:none'}">
        <div class="card-head"><h3>ویژگی‌های قهوه</h3></div>
        <div class="form-grid" style="grid-template-columns:repeat(3,1fr)">
          <label class="fld"><span>کشور مبدأ</span><select class="sel" name="cOrigin"><option value="">—</option>${ORIGINS.map((o) => `<option ${c.origin === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
          ${field({ label: 'منطقه', name: 'cRegion', value: c.region, placeholder: 'Yirgacheffe' })}
          <label class="fld"><span>نوع دانه</span><select class="sel" name="cBean">${BEAN_TYPES.map((b) => `<option ${c.beanType === b ? 'selected' : ''}>${b}</option>`).join('')}</select></label>
          ${field({ label: 'درصد عربیکا', name: 'cArabica', value: c.arabicaPct ?? 0, type: 'number' })}
          ${field({ label: 'درصد رابوستا', name: 'cRobusta', value: c.robustaPct ?? 0, type: 'number' })}
          <label class="fld"><span>درجه رست</span><select class="sel" name="cRoast">${ROAST_LEVELS.map((r) => `<option ${c.roastLevel === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
          <label class="fld"><span>تاریخ رست</span><input class="inp" data-jdate name="cRoastDate" value="${c.roastDate ? jDate(c.roastDate, false) : ''}"></label>
          <label class="fld"><span>تاریخ تولید</span><input class="inp" data-jdate name="cProdDate" value="${c.prodDate ? jDate(c.prodDate, false) : ''}"></label>
          <label class="fld"><span>تاریخ انقضا</span><input class="inp" data-jdate name="cExpiry" value="${c.expiryDate ? jDate(c.expiryDate, false) : ''}"></label>
          ${field({ label: 'شماره بچ', name: 'cBatch', value: c.batchNo, dir: 'ltr', placeholder: 'B-1405-07' })}
          ${field({ label: 'وزن بسته (گرم)', name: 'cPackWeight', value: c.packWeight ?? 0, type: 'number' })}
          <label class="fld"><span>نوع بسته</span><select class="sel" name="cPackType">${PACK_TYPES.map((t) => `<option ${c.packType === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="fld"><span>آسیاب</span><select class="sel" name="cGrind">${GRINDS.map((g) => `<option ${c.grind === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
          ${field({ label: 'پروفایل طعم', name: 'cFlavor', value: c.flavor, placeholder: 'شکلاتی، اسیدیته متوسط، بدنه بالا' })}
        </div>
      </div>

      <div class="card" id="equipCard" style="${isEquip ? '' : 'display:none'}">
        <div class="card-head"><h3>مشخصات تجهیزات</h3></div>
        <div class="form-grid" style="grid-template-columns:repeat(3,1fr)">
          ${field({ label: 'مدل', name: 'eModel', value: eq.model, dir: 'ltr', placeholder: 'Rancilio Silvia Pro X' })}
          ${field({ label: 'کشور سازنده', name: 'eCountry', value: eq.country, placeholder: 'ایتالیا' })}
          ${field({ label: 'گارانتی (ماه)', name: 'eWarranty', value: eq.warrantyMonths ?? 12, type: 'number' })}
          ${field({ label: 'توان / مشخصات برق', name: 'ePower', value: eq.power, placeholder: '۲۲۰ ولت — ۱۲۰۰ وات' })}
        </div>
      </div>
    </div>

    <div class="stack">
      ${pf.isNew ? `<div class="card">
        <div class="card-head"><h3>موجودی اولیه</h3></div>
        <div class="form-grid" style="grid-template-columns:1fr">
          ${field({ label: 'مقدار (واحد پایه)', name: 'pOpening', value: 0, type: 'number' })}
          <label class="fld"><span>انبار</span><select class="sel" name="pOpeningWh">${warehouses().map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select></label>
          <div class="hint">ثبت موجودی اولیه، سند انبار و سند حسابداری «موجودی کالا / مانده افتتاحیه» ایجاد می‌کند.</div>
        </div></div>` : `<div class="card">
        <div class="card-head"><h3>وضعیت موجودی</h3></div>
        <div class="stack small">
          <div class="row between"><span class="muted">موجودی کل</span><b>${qty(totalStock(pf.id))} ${esc(p?.baseUnit || '')}</b></div>
          ${warehouses().map((w) => `<div class="row between"><span class="muted">${esc(w.name)}</span><span>${qty(stockIn(pf.id, w.id))}</span></div>`).join('')}
          <div class="row between"><span class="muted">بهای میانگین</span><b>${money(p?.avgCost || 0)}</b></div>
          <div class="row between"><span class="muted">ارزش موجودی کالا</span><b>${money(num(p?.stock) * num(p?.avgCost))}</b></div>
        </div></div>`}
      <div class="card">
        <div class="card-head"><h3>وضعیت عرضه</h3></div>
        <label class="check"><input type="checkbox" name="pActive" ${p?.active !== false ? 'checked' : ''}><span>کالا فعال است (در فروش نمایش داده شود)</span></label>
        <div class="divider"></div>
        <div class="small muted">تغییرات کالا در گزارش رویدادها ثبت می‌شود. کالای دارای سند خرید/فروش حذف نمی‌شود و فقط غیرفعال می‌گردد.</div>
        ${!pf.isNew ? `<button class="btn btn-sm btn-danger btn-block" style="margin-top:12px" data-delete-product>${icon('trash', 14)} حذف / غیرفعال‌سازی</button>` : ''}
      </div>
    </div>
  </div>`;
}

function bindForm(root, p, ctx) {
  initInputs(root);
  const paint = () => {
    root.querySelector('#unitsWrap').innerHTML = unitsHTML();
    root.querySelector('#pkgWrap').innerHTML = packagesHTML();
    root.querySelector('#breaksWrap').innerHTML = breaksHTML();
    bindArrays();
  };
  const bindArrays = () => {
    root.querySelector('[data-add-unit]')?.addEventListener('click', () => { collectRows(root); pf.units.push({ name: '', factor: 1, sale: true }); paint(); });
    root.querySelectorAll('[data-del-unit]').forEach((b) => b.addEventListener('click', () => { collectRows(root); pf.units.splice(Number(b.dataset.delUnit), 1); paint(); }));
    root.querySelectorAll('[data-preset-unit]').forEach((b) => b.addEventListener('click', () => {
      collectRows(root);
      if (!pf.units.some((u) => u.name === b.dataset.presetUnit)) pf.units.push({ name: b.dataset.presetUnit, factor: num(b.dataset.factor), sale: true });
      paint();
    }));
    root.querySelector('[data-add-pkg]')?.addEventListener('click', () => { collectRows(root); pf.packages.push({ name: '', baseQty: 250, cost: 0, price: 0, barcode: '' }); paint(); });
    root.querySelectorAll('[data-del-pkg]').forEach((b) => b.addEventListener('click', () => { collectRows(root); pf.packages.splice(Number(b.dataset.delPkg), 1); paint(); }));
    root.querySelector('[data-add-break]')?.addEventListener('click', () => { collectRows(root); pf.breaks.push({ minQty: 1000, percent: 5, price: 0, label: '' }); paint(); });
    root.querySelectorAll('[data-del-break]').forEach((b) => b.addEventListener('click', () => { collectRows(root); pf.breaks.splice(Number(b.dataset.delBreak), 1); paint(); }));
  };
  bindArrays();

  root.querySelector('[name="pKind"]')?.addEventListener('change', (e) => {
    root.querySelector('#coffeeCard').style.display = e.target.value === 'coffee' ? '' : 'none';
    root.querySelector('#equipCard').style.display = e.target.value === 'equipment' ? '' : 'none';
    if (e.target.value === 'equipment' && !root.querySelector('[name="pBase"]').value.trim()) root.querySelector('[name="pBase"]').value = 'عدد';
  });

  root.querySelector('[data-save-product]')?.addEventListener('click', async () => {
    collectRows(root);
    const g = (n) => fv(root, n);
    const kind = g('pKind');
    await guard(async () => {
      const data = {
        id: pf.id || undefined,
        name: g('pName'), code: g('pCode'), barcode: g('pBarcode'),
        categoryId: g('pCategory'), brandId: g('pBrand'), kind, baseUnit: g('pBase') || 'عدد',
        description: g('pDesc'), storageLocation: g('pLocation'),
        minStock: fnum(root, 'pMin'), reorderPoint: fnum(root, 'pReorder'),
        purchasePrice: fnum(root, 'pBuy'),
        priceRetail: fnum(root, 'p_priceRetail'), priceWholesale: fnum(root, 'p_priceWholesale'),
        priceColleague: fnum(root, 'p_priceColleague'), priceAgency: fnum(root, 'p_priceAgency'),
        priceSpecial: fnum(root, 'p_priceSpecial'),
        active: root.querySelector('[name="pActive"]').checked,
        units: pf.units, packages: pf.packages, breaks: pf.breaks,
        coffee: kind === 'coffee' ? {
          origin: g('cOrigin'), region: g('cRegion'), beanType: g('cBean'),
          arabicaPct: fnum(root, 'cArabica'), robustaPct: fnum(root, 'cRobusta'),
          roastLevel: g('cRoast'), roastDate: dateValue(root, 'cRoastDate'),
          prodDate: dateValue(root, 'cProdDate'), expiryDate: dateValue(root, 'cExpiry'),
          batchNo: g('cBatch'), packWeight: fnum(root, 'cPackWeight'), packType: g('cPackType'),
          grind: g('cGrind'), flavor: g('cFlavor'),
        } : undefined,
        equipment: kind === 'equipment' ? { model: g('eModel'), country: g('eCountry'), warrantyMonths: fnum(root, 'eWarranty'), power: g('ePower') } : undefined,
        openingQty: fnum(root, 'pOpening'), openingWarehouseId: g('pOpeningWh'),
      };
      const saved = await saveProduct(data);
      toast(`کالای «${saved.name}» ذخیره شد`, 'success');
      pf.id = saved.id; pf.isNew = false;
      location.hash = `#/products/${saved.id}`;
      const { renderRoute } = await import('../app.js');
      renderRoute();
    }, null);
  });

  root.querySelector('[data-delete-product]')?.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'حذف کالا', text: 'اگر کالا در اسناد استفاده شده باشد، فقط غیرفعال می‌شود.', danger: true }))) return;
    await guard(async () => {
      await deleteProduct(pf.id);
      toast('کالا حذف/غیرفعال شد', 'success');
      location.hash = '#/products';
      const { renderRoute } = await import('../app.js');
      renderRoute();
    }, null);
  });
}

/* ---------------- فهرست کالاها ---------------- */
function productsView(params) {
  const kind = params.query.get('kind') || '';
  const stats = catalogStats();
  return `
  ${pageHead({
    title: 'کالاها', sub: 'قهوه، مصرفی، تجهیزات و قطعات — با ویژگی‌های تخصصی قهوه',
    actions: `<button class="btn btn-sm btn-ghost" data-export>${icon('download', 14)} اکسل</button>
      <a class="btn btn-sm btn-primary" href="#/products/new">${icon('plus', 14)} کالای جدید</a>`,
  })}
  <div class="grid grid-4 section">
    ${kpi({ label: 'تعداد کالا', value: toFa(stats.count), unit: 'قلم', icon: 'box', hint: `${toFa(stats.active)} فعال` })}
    ${kpi({ label: 'ارزش موجودی', value: money(stats.inventoryValue), unit: 'تومان', icon: 'layers', tone: 'gold' })}
    ${kpi({ label: 'کالاهای ناموجود', value: toFa(stats.outOfStock), unit: 'قلم', icon: 'alert', tone: 'danger', hint: `${toFa(lowStockProducts().length)} کم‌موجود` })}
    ${kpi({ label: 'دسته‌بندی‌ها', value: toFa(categories().length), unit: 'دسته', icon: 'tag', tone: 'info', hint: `${toFa(brands().length)} برند` })}
  </div>
  <div class="card" style="padding:12px;margin-bottom:12px">
    <div class="row">
      <input class="inp" id="pSearch" placeholder="جست‌وجوی نام، کد، بارکد…" style="max-width:260px">
      <select aria-label="نوع کالا" class="sel" id="pKindFilter" style="max-width:170px"><option value="">همه انواع</option>${PRODUCT_KINDS.map((k) => `<option value="${k.key}" ${kind === k.key ? 'selected' : ''}>${k.label}</option>`).join('')}</select>
      <select aria-label="دستهٔ کالا" class="sel" id="pCatFilter" style="max-width:190px"><option value="">همه دسته‌ها</option>${categories().map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
      <select aria-label="وضعیت موجودی" class="sel" id="pStockFilter" style="max-width:170px"><option value="">همه وضعیت‌ها</option><option value="low">کم‌موجود</option><option value="out">ناموجود</option></select>
      <div class="btn-row" style="margin-inline-start:auto"><a class="btn btn-sm btn-ghost" href="#/products/categories">دسته‌بندی</a><a class="btn btn-sm btn-ghost" href="#/products/pricing">قیمت‌گذاری</a></div>
    </div>
  </div>
  <div id="pTable"></div>`;
}

function productsTable(rows) {
  return table({
    columns: [
      { key: 'name', label: 'کالا', render: (r) => `<div style="display:flex;gap:8px;align-items:center">
        <img src="${r.image || (r.kind === 'coffee' ? './assets/img/cat-coffee.jpg' : r.kind === 'consumable' || r.kind === 'packaging' ? './assets/img/cat-consumables.jpg' : './assets/img/cat-equipment.jpg')}" alt="" style="width:32px;height:32px;border-radius:8px;object-fit:cover">
        <div><div>${esc(r.name)}</div><div class="small muted">${esc(r.code || '')} ${r.coffee?.origin ? `· ${esc(r.coffee.origin)}` : ''}</div></div></div>` },
      { key: 'kind', label: 'نوع', render: (r) => `<span class="badge">${kindLabel(r.kind)}</span>` },
      { key: 'categoryId', label: 'دسته', render: (r) => esc(categoryName(r.categoryId)) },
      { key: 'stock', label: 'موجودی', render: (r) => `<span class="${num(totalStock(r.id)) <= num(r.minStock) ? 'text-danger' : ''}">${qty(totalStock(r.id))} ${esc(r.baseUnit)}</span>` },
      { key: 'avgCost', label: 'بهای تمام‌شده', type: 'money' },
      { key: 'priceRetail', label: 'خرده', type: 'money' },
      { key: 'priceWholesale', label: 'عمده', type: 'money' },
      { key: 'margin', label: 'حاشیه', render: (r) => { const m = pct(num(r.priceRetail) - num(r.avgCost), num(r.priceRetail)); return `<span class="badge ${m >= 25 ? 'success' : m >= 10 ? 'gold' : 'danger'}">${toFa(m.toFixed(0))}٪</span>`; } },
      { key: 'active', label: '', render: (r) => r.active === false ? '<span class="badge">غیرفعال</span>' : '' },
    ],
    rows, rowHref: (r) => `#/products/${r.id}`, empty: 'کالایی یافت نشد',
  });
}

/* ---------------- دسته‌بندی و برند ---------------- */
function categoriesView() {
  const all = categories();
  const roots = all.filter((c) => !c.parentId || !all.some((x) => x.id === c.parentId));
  const treeRows = [];
  for (const r of roots) {
    treeRows.push({ ...r, level: 0 });
    for (const ch of all.filter((c) => c.parentId === r.id)) treeRows.push({ ...ch, level: 1 });
  }
  return `
  ${pageHead({ title: 'دسته‌بندی و برند', sub: 'ساختار درختی دسته‌ها و برندهای قهوه', back: '#/products',
    actions: `<button class="btn btn-sm btn-ghost" data-add-brand>${icon('plus', 14)} برند</button><button class="btn btn-sm btn-primary" data-add-cat>${icon('plus', 14)} دسته‌بندی</button>` })}
  <div class="grid grid-2 section" style="align-items:start">
    <div class="card"><div class="card-head"><h3>دسته‌بندی‌ها</h3><div class="spacer"></div><span class="small muted">${toFa(all.length)} دسته</span></div>
      ${table({
    columns: [
      { key: 'name', label: 'نام', render: (r) => `${r.level ? '↳ ' : ''}${esc(r.name)}` },
      { key: 'kind', label: 'گروه', render: (r) => kindLabel(r.kind) },
      { key: 'count', label: 'کالا', render: (r) => toFa(products().filter((p) => p.categoryId === r.id).length) },
      { key: 'act', label: '', render: (r) => `<div class="row" style="gap:4px"><button class="btn btn-sm btn-ghost" data-edit-cat="${r.id}">${icon('edit', 13)}</button><button class="btn btn-sm btn-danger" data-del-cat="${r.id}">${icon('trash', 13)}</button></div>` },
    ],
    rows: treeRows, dense: true,
  })}
    </div>
    <div class="card"><div class="card-head"><h3>برندها</h3><div class="spacer"></div><span class="small muted">${toFa(brands().length)} برند</span></div>
      ${table({
    columns: [
      { key: 'name', label: 'نام برند' }, { key: 'country', label: 'کشور' },
      { key: 'count', label: 'کالا', render: (r) => toFa(products().filter((p) => p.brandId === r.id).length) },
      { key: 'act', label: '', render: (r) => `<div class="row" style="gap:4px"><button class="btn btn-sm btn-ghost" data-edit-brand="${r.id}">${icon('edit', 13)}</button><button class="btn btn-sm btn-danger" data-del-brand="${r.id}">${icon('trash', 13)}</button></div>` },
    ],
    rows: brands(), dense: true, empty: 'برندی ثبت نشده',
  })}
    </div>
  </div>`;
}

function catModal(rec) {
  openModal({
    title: rec ? 'ویرایش دسته‌بندی' : 'دسته‌بندی جدید', size: 'slim',
    body: `<div class="stack">
      ${field({ label: 'نام', name: 'cName', value: rec?.name, required: true, placeholder: 'قهوه تک‌خاستگاه' })}
      <label class="fld"><span>گروه/نوع</span><select class="sel" name="cKind">${PRODUCT_KINDS.map((k) => `<option value="${k.key}" ${rec?.kind === k.key ? 'selected' : ''}>${k.group}</option>`).join('')}</select></label>
      <label class="fld"><span>والد</span><select class="sel" name="cParent"><option value="">— بدون والد —</option>${categories().filter((c) => c.id !== rec?.id).map((c) => `<option value="${c.id}" ${rec?.parentId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      ${field({ label: 'یادداشت', name: 'cNote', value: rec?.note })}
    </div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="cSave">ذخیره</button>`,
  });
  const root = document.getElementById('modalRoot');
  root.querySelector('#cSave').addEventListener('click', async () => {
    await guard(async () => {
      await saveCategory({ id: rec?.id, name: fv(root, 'cName'), kind: fv(root, 'cKind'), parentId: fv(root, 'cParent'), note: fv(root, 'cNote') });
      closeModal(); toast('ذخیره شد', 'success');
      const { renderRoute } = await import('../app.js'); renderRoute();
    }, null);
  });
}

function brandModal(rec) {
  openModal({
    title: rec ? 'ویرایش برند' : 'برند جدید', size: 'slim',
    body: `<div class="stack">${field({ label: 'نام برند', name: 'bName', value: rec?.name, required: true, placeholder: 'Lavazza' })}${field({ label: 'کشور', name: 'bCountry', value: rec?.country, placeholder: 'ایتالیا' })}</div>`,
    footer: `<button class="btn btn-ghost" data-close>انصراف</button><div class="spacer"></div><button class="btn btn-primary" id="bSave">ذخیره</button>`,
  });
  const root = document.getElementById('modalRoot');
  root.querySelector('#bSave').addEventListener('click', async () => {
    await guard(async () => {
      await saveBrand({ id: rec?.id, name: fv(root, 'bName'), country: fv(root, 'bCountry') });
      closeModal(); toast('ذخیره شد', 'success');
      const { renderRoute } = await import('../app.js'); renderRoute();
    }, null);
  });
}

/* ---------------- بسته‌بندی ---------------- */
function packagingView() {
  const list = products().filter((p) => (p.packages || []).length || p.kind === 'coffee');
  return `
  ${pageHead({ title: 'واحد و بسته‌بندی', sub: 'تبدیل دقیق واحد و بسته با هزینه بسته‌بندی', back: '#/products',
    actions: `<a class="btn btn-sm btn-primary" href="#/products/new">${icon('plus', 14)} کالای جدید</a>` })}
  <div class="card" style="padding:12px;margin-bottom:12px"><div class="hint">هر بسته مقدار دقیق خود را از موجودی کسر می‌کند؛ هزینه بسته‌بندی به بهای تمام‌شده فروش اضافه و از سود کاسته می‌شود.</div></div>
  <div class="grid grid-2 section" style="align-items:start">
    ${list.slice(0, 40).map((p) => `<div class="card">
      <div class="card-head"><h3 style="font-size:13px">${esc(p.name)}</h3><div class="spacer"></div><button class="btn btn-sm btn-ghost" data-pkg-edit="${p.id}">${icon('edit', 13)} ویرایش</button></div>
      <div class="small muted" style="margin-bottom:6px">واحد پایه: ${esc(p.baseUnit)} — موجودی ${qty(totalStock(p.id))} ${esc(p.baseUnit)}</div>
      <div class="pill-list">
        ${saleUnits(p).map((u) => `<span class="badge ${u.package ? 'gold' : 'info'}">${esc(u.name)} = ${toFa(fmt(u.factor))} ${esc(p.baseUnit)}${u.package && u.cost ? ` (+${money(u.cost)})` : ''}</span>`).join('')}
      </div>
    </div>`).join('') || emptyState({ title: 'کالایی با بسته‌بندی تعریف نشده', action: '<a class="btn btn-primary" href="#/products/new">کالای جدید</a>' })}
  </div>`;
}

/* ---------------- قیمت‌گذاری ---------------- */
function pricingView() {
  const rows = activeProducts();
  return `
  ${pageHead({ title: 'قیمت‌گذاری', sub: 'پنج سطح قیمت، پله تعداد و حاشیه سود', back: '#/products',
    actions: `<button class="btn btn-sm btn-ghost" data-export-price>${icon('download', 14)} اکسل قیمت‌ها</button>
      <button class="btn btn-sm btn-ghost" data-print-price>${icon('print', 14)} چاپ</button>` })}
  <div class="card" style="padding:12px;margin-bottom:12px">
    <div class="row"><input class="inp" id="prSearch" placeholder="جست‌وجوی کالا…" style="max-width:280px">
    <span class="small muted">قیمت‌ها به تومان و بر مبنای واحد پایه هر کالا هستند. برای ویرایش روی کالا کلیک کنید.</span></div>
  </div>
  <div id="prTable">${table({
    columns: [
      { key: 'name', label: 'کالا' },
      { key: 'avgCost', label: 'بهای تمام‌شده', type: 'money' },
      { key: 'priceRetail', label: 'خرده', type: 'money' },
      { key: 'priceWholesale', label: 'عمده', type: 'money' },
      { key: 'priceColleague', label: 'همکار', type: 'money' },
      { key: 'priceAgency', label: 'نمایندگی', type: 'money' },
      { key: 'priceSpecial', label: 'ویژه', type: 'money' },
      { key: 'brk', label: 'پله تعداد', render: (r) => (r.breaks || []).length ? `<span class="badge gold">${toFa((r.breaks || []).length)} پله</span>` : '—' },
      { key: 'margin', label: 'حاشیه خرده', render: (r) => { const m = pct(num(r.priceRetail) - num(r.avgCost), num(r.priceRetail)); return toFa(m.toFixed(0)) + '٪'; } },
    ],
    rows, rowHref: (r) => `#/products/${r.id}`,
  })}</div>`;
}

/* ---------------- صفحه ---------------- */
export const page = {
  title: 'کالاها',

  render(params) {
    const sub = params.segments[0] || '';
    if (!sub) return { title: 'کالاها', subtitle: 'کاتالوگ کالا و خدمات', html: productsView(params) };
    if (sub === 'new') { loadForm(null); return { title: 'کالای جدید', subtitle: 'ثبت کالا با ویژگی‌های قهوه', html: formHTML(null) }; }
    if (sub === 'categories' || sub === 'brands') return { title: 'دسته‌بندی و برند', subtitle: 'ساختار کاتالوگ', html: categoriesView() };
    if (sub === 'packaging') return { title: 'واحد و بسته‌بندی', subtitle: 'تبدیل دقیق واحد', html: packagingView() };
    if (sub === 'pricing') return { title: 'قیمت‌گذاری', subtitle: 'سطوح قیمت و پله تعداد', html: pricingView() };
    const p = repo.get('products', sub);
    if (!p) return { title: 'کالا', subtitle: '', html: `<div class="card">${emptyState({ title: 'کالا یافت نشد', action: '<a class="btn btn-primary" href="#/products">فهرست کالاها</a>' })}</div>` };
    loadForm(p);
    return { title: p.name, subtitle: `${kindLabel(p.kind)} — ${categoryName(p.categoryId)}`, html: formHTML(p) };
  },

  mount(root, params) {
    const sub = params.segments[0] || '';
    if (sub === 'new') { bindForm(root, null); return; }
    if (sub === 'categories' || sub === 'brands') {
      root.querySelector('[data-add-cat]')?.addEventListener('click', () => catModal(null));
      root.querySelector('[data-add-brand]')?.addEventListener('click', () => brandModal(null));
      root.querySelectorAll('[data-edit-cat]').forEach((b) => b.addEventListener('click', () => catModal(repo.get('categories', b.dataset.editCat))));
      root.querySelectorAll('[data-edit-brand]').forEach((b) => b.addEventListener('click', () => brandModal(repo.get('brands', b.dataset.editBrand))));
      root.querySelectorAll('[data-del-cat]').forEach((b) => b.addEventListener('click', () => guard(async () => {
        if (!(await confirmDialog({ title: 'حذف دسته‌بندی', text: 'در صورت استفاده در کالاها قابل حذف نیست.', danger: true }))) return;
        await deleteCategory(b.dataset.delCat);
        toast('حذف شد', 'success');
        const { renderRoute } = await import('../app.js'); renderRoute();
      }, null)));
      root.querySelectorAll('[data-del-brand]').forEach((b) => b.addEventListener('click', () => guard(async () => {
        if (!(await confirmDialog({ title: 'حذف برند', text: 'در صورت استفاده در کالاها قابل حذف نیست.', danger: true }))) return;
        await deleteBrand(b.dataset.delBrand);
        toast('حذف شد', 'success');
        const { renderRoute } = await import('../app.js'); renderRoute();
      }, null)));
      return;
    }
    if (sub === 'packaging') {
      root.querySelectorAll('[data-pkg-edit]').forEach((b) => b.addEventListener('click', () => { location.hash = `#/products/${b.dataset.pkgEdit}`; }));
      return;
    }
    if (sub === 'pricing') {
      const draw = () => {
        const q = root.querySelector('#prSearch').value;
        const rows = searchProducts(q, { limit: 400, includeInactive: false });
        const holder = root.querySelector('#prTable');
        holder.innerHTML = table({
          columns: [
            { key: 'name', label: 'کالا' }, { key: 'avgCost', label: 'بهای تمام‌شده', type: 'money' },
            { key: 'priceRetail', label: 'خرده', type: 'money' }, { key: 'priceWholesale', label: 'عمده', type: 'money' },
            { key: 'priceColleague', label: 'همکار', type: 'money' }, { key: 'priceAgency', label: 'نمایندگی', type: 'money' },
            { key: 'priceSpecial', label: 'ویژه', type: 'money' },
            { key: 'margin', label: 'حاشیه', render: (r) => toFa(pct(num(r.priceRetail) - num(r.avgCost), num(r.priceRetail)).toFixed(0)) + '٪' },
          ],
          rows, rowHref: (r) => `#/products/${r.id}`,
        });
        root.querySelectorAll('[data-href]').forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.href; }));
      };
      root.querySelector('#prSearch')?.addEventListener('input', draw);
      root.querySelector('[data-export-price]')?.addEventListener('click', () => guard(async () => {
        await exportReportExcel({
          title: 'لیست قیمت چاو کافی', subtitle: `تاریخ ${jDate(todayISO())}`,
          columns: [
            { key: 'name', label: 'کالا' }, { key: 'code', label: 'کد' }, { key: 'avgCost', label: 'بهای تمام‌شده', type: 'money' },
            { key: 'priceRetail', label: 'خرده', type: 'money' }, { key: 'priceWholesale', label: 'عمده', type: 'money' },
            { key: 'priceColleague', label: 'همکار', type: 'money' }, { key: 'priceAgency', label: 'نمایندگی', type: 'money' },
            { key: 'priceSpecial', label: 'ویژه', type: 'money' },
          ],
          rows: activeProducts(),
        });
        toast('فایل اکسل لیست قیمت ساخته شد', 'success');
      }, null));
      root.querySelector('[data-print-price]')?.addEventListener('click', () => {
        const html = reportPrintHTML({
          title: 'لیست قیمت چاو کافی', subtitle: `تاریخ ${jDate(todayISO())}`,
          columns: [{ key: 'name', label: 'کالا' }, { key: 'priceRetail', label: 'خرده', type: 'money' }, { key: 'priceWholesale', label: 'عمده', type: 'money' }, { key: 'priceColleague', label: 'همکار', type: 'money' }],
          rows: activeProducts(),
        }, { business: getSettings().business });
        printHTML(html);
      });
      return;
    }
    const p = repo.get('products', sub);
    if (p) bindForm(root, p);
  },
};

export { pf as productForm, loadForm as loadProductForm };
