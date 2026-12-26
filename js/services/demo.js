/* ============================================================
   CHAW COFFEE — داده‌های نمونه واقع‌نما
   همه اسناد از مسیر واقعی سرویس‌ها ثبت می‌شوند تا موجودی، بهای تمام‌شده،
   حساب‌ها و گزارش‌ها دقیقاً مثل عملیات واقعی باشند.
   همه رکوردهای نمونه با isDemo = true مشخص می‌شوند و قابل حذف کامل‌اند.
   ============================================================ */

import { repo, setDemoMode, STORE_NAMES, withTx } from '../core/db.js';
import { uid, num, todayISO, addDays, dateISO, nowStamp } from '../core/utils.js';
import { addJalaliMonths, jalaliMonthRange } from '../core/jalaali.js';
import { saveProduct, saveCategory, saveBrand } from './catalog.js';
import { saveCustomer, saveSupplier, addContact } from './parties.js';
import { postPurchase, returnPurchase } from './purchases.js';
import { postSale, returnSale, saveProforma } from './sales.js';
import { recordExpense, recordIncome, recordPayment, clearCheque, bounceCheque, saveFund } from './accounting.js';
import { saveEquipmentUnit } from './equipment.js';
import { logAction, getSettings } from './settings.js';

/** مولد شبه‌تصادفی با دانه ثابت (برای داده تکرارپذیر) */
function rng(seed = 20260101) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
const toFaNum = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const rand = rng();
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const between = (a, b) => Math.round(a + rand() * (b - a));

const CATS = [
  { name: 'قهوه اسپرسو', kind: 'coffee' },
  { name: 'قهوه عربیکا', kind: 'coffee' },
  { name: 'قهوه روبوستا', kind: 'coffee' },
  { name: 'قهوه ترکیبی (Blend)', kind: 'coffee' },
  { name: 'قهوه تک‌خاستگاه', kind: 'coffee' },
  { name: 'قهوه ترک', kind: 'coffee' },
  { name: 'قهوه فرانسه', kind: 'coffee' },
  { name: 'قهوه فوری', kind: 'coffee' },
  { name: 'دانه قهوه سبز', kind: 'coffee' },
  { name: 'پودر ماسالا', kind: 'consumable' },
  { name: 'هات‌چاکلت', kind: 'consumable' },
  { name: 'پودر کاپوچینو', kind: 'consumable' },
  { name: 'سیروپ', kind: 'consumable' },
  { name: 'چای و دمنوش', kind: 'consumable' },
  { name: 'اسپرسوساز صنعتی', kind: 'equipment' },
  { name: 'آسیاب قهوه', kind: 'equipment' },
  { name: 'تجهیزات باریستا', kind: 'equipment' },
  { name: 'قطعات یدکی', kind: 'part' },
  { name: 'ملزومات بسته‌بندی', kind: 'packaging' },
];

const BRANDS = ['لامارزوکو', 'رنکا', 'مازر', 'ویتوریا', 'لوکا', 'چاو رست', 'دی امیکو', 'بتا', 'گراویتی', 'امرسون'];

const COFFEE_PRODUCTS = [
  { name: 'قهوه اسپرسو بلند چاو رست', cat: 'قهوه اسپرسو', brand: 'چاو رست', buy: 780000, retail: 1180000, whole: 1020000, origin: 'برزیل', roast: 'مدیوم', arabica: 70, robusta: 30 },
  { name: 'قهوه اسپرسو کلاسیک لامارزوکو', cat: 'قهوه اسپرسو', brand: 'لامارزوکو', buy: 920000, retail: 1420000, whole: 1240000, origin: 'ایتالیا', roast: 'مدیوم-دارک', arabica: 60, robusta: 40 },
  { name: 'عربیکا اتیوپی سیدامو', cat: 'قهوه عربیکا', brand: 'چاو رست', buy: 1150000, retail: 1780000, whole: 1560000, origin: 'اتیوپی', roast: 'لایت', arabica: 100, robusta: 0 },
  { name: 'عربیکا کلمبیا سوپریمو', cat: 'قهوه عربیکا', brand: 'چاو رست', buy: 1080000, retail: 1680000, whole: 1460000, origin: 'کلمبیا', roast: 'مدیوم', arabica: 100, robusta: 0 },
  { name: 'عربیکا کنیا AA', cat: 'قهوه عربیکا', brand: 'چاو رست', buy: 1240000, retail: 1890000, whole: 1650000, origin: 'کنیا', roast: 'لایت-مدیوم', arabica: 100, robusta: 0 },
  { name: 'روبوستا ویتنام درجه ۱', cat: 'قهوه روبوستا', brand: 'چاو رست', buy: 560000, retail: 890000, whole: 760000, origin: 'ویتنام', roast: 'دارک', arabica: 0, robusta: 100 },
  { name: 'روبوستا اندونزی', cat: 'قهوه روبوستا', brand: 'چاو رست', buy: 610000, retail: 940000, whole: 810000, origin: 'اندونزی', roast: 'دارک', arabica: 0, robusta: 100 },
  { name: 'بلند ۸۰/۲۰ بارista', cat: 'قهوه ترکیبی (Blend)', brand: 'چاو رست', buy: 860000, retail: 1280000, whole: 1120000, origin: 'برزیل/ویتنام', roast: 'مدیوم-دارک', arabica: 80, robusta: 20 },
  { name: 'بلند کافه‌ای ۶۰/۴۰', cat: 'قهوه ترکیبی (Blend)', brand: 'چاو رست', buy: 720000, retail: 1090000, whole: 950000, origin: 'ترکیبی', roast: 'دارک', arabica: 60, robusta: 40 },
  { name: 'قهوه ترک آسیاب‌شده', cat: 'قهوه ترک', brand: 'چاو رست', buy: 890000, retail: 1340000, whole: 1180000, origin: 'برزیل', roast: 'مدیوم', arabica: 85, robusta: 15 },
  { name: 'قهوه فرانسه دارک', cat: 'قهوه فرانسه', brand: 'چاو رست', buy: 830000, retail: 1260000, whole: 1100000, origin: 'ترکیبی', roast: 'فرنچ', arabica: 70, robusta: 30 },
  { name: 'قهوه فوری گلد ۲۰۰ گرمی', cat: 'قهوه فوری', brand: 'چاو رست', buy: 420000, retail: 690000, whole: 590000, origin: 'برزیل', roast: 'فوری', arabica: 100, robusta: 0 },
  { name: 'قهوه سبز برزیل سانتوس', cat: 'دانه قهوه سبز', brand: 'چاو رست', buy: 480000, retail: 620000, whole: 560000, origin: 'برزیل', roast: 'خام', arabica: 100, robusta: 0 },
  { name: 'قهوه سبز اتیوپی', cat: 'دانه قهوه سبز', brand: 'چاو رست', buy: 690000, retail: 880000, whole: 800000, origin: 'اتیوپی', roast: 'خام', arabica: 100, robusta: 0 },
  { name: 'قهوه کپسولی سازگار نسپرسو', cat: 'قهوه ترکیبی (Blend)', brand: 'چاو رست', buy: 320000, retail: 520000, whole: 460000, origin: 'ترکیبی', roast: 'مدیوم', arabica: 80, robusta: 20 },
  { name: 'قهوه دمی V60 مخصوص', cat: 'قهوه تک‌خاستگاه', brand: 'چاو رست', buy: 1210000, retail: 1850000, whole: 1620000, origin: 'پاناما', roast: 'لایت', arabica: 100, robusta: 0 },
];

const CONSUMABLE_PRODUCTS = [
  { name: 'پودر ماسالا چای اصل', cat: 'پودر ماسالا', brand: 'چاو رست', buy: 380000, retail: 620000, whole: 520000, unit: 'گرم' },
  { name: 'هات‌چاکلت بلژیکی', cat: 'هات‌چاکلت', brand: 'دی امیکو', buy: 450000, retail: 720000, whole: 610000, unit: 'گرم' },
  { name: 'پودر کاپوچینو وانیلی', cat: 'پودر کاپوچینو', brand: 'دی امیکو', buy: 340000, retail: 560000, whole: 470000, unit: 'گرم' },
  { name: 'سیروپ وانیل ۱ لیتری', cat: 'سیروپ', brand: 'دی امیکو', buy: 290000, retail: 480000, whole: 410000, unit: 'عدد' },
  { name: 'سیروپ کارامل ۱ لیتری', cat: 'سیروپ', brand: 'دی امیکو', buy: 290000, retail: 480000, whole: 410000, unit: 'عدد' },
  { name: 'سیروپ فندق ۱ لیتری', cat: 'سیروپ', brand: 'دی امیکو', buy: 295000, retail: 490000, whole: 415000, unit: 'عدد' },
  { name: 'چای سیاه سیلان', cat: 'چای و دمنوش', brand: 'چاو رست', buy: 210000, retail: 360000, whole: 300000, unit: 'گرم' },
  { name: 'دمنوش میوه‌های جنگلی', cat: 'چای و دمنوش', brand: 'چاو رست', buy: 260000, retail: 430000, whole: 370000, unit: 'گرم' },
  { name: 'پودر ماچا ژاپنی', cat: 'پودر کاپوچینو', brand: 'چاو رست', buy: 980000, retail: 1480000, whole: 1290000, unit: 'گرم' },
  { name: 'شکلات تخت اسپرت', cat: 'هات‌چاکلت', brand: 'دی امیکو', buy: 320000, retail: 520000, whole: 450000, unit: 'گرم' },
];

const EQUIPMENT_PRODUCTS = [
  { name: 'اسپرسوساز صنعتی دو گروپ لامارزوکو', cat: 'اسپرسوساز صنعتی', brand: 'لامارزوکو', buy: 480000000, retail: 620000000, whole: 585000000, model: 'Linea PB', country: 'ایتالیا', warranty: 24 },
  { name: 'اسپرسوساز نیمه‌صنعتی رنکا', cat: 'اسپرسوساز صنعتی', brand: 'رنکا', buy: 265000000, retail: 349000000, whole: 329000000, model: 'V3', country: 'ایتالیا', warranty: 18 },
  { name: 'اسپرسوساز مازر کدینا', cat: 'اسپرسوساز صنعتی', brand: 'مازر', buy: 312000000, retail: 405000000, whole: 383000000, model: 'Codina', country: 'ایتالیا', warranty: 18 },
  { name: 'اسپرسوساز خانگی رنکا سیلویا', cat: 'اسپرسوساز صنعتی', brand: 'رنکا', buy: 78000000, retail: 104000000, whole: 98000000, model: 'Silvia', country: 'ایتالیا', warranty: 12 },
  { name: 'آسیاب قهوه صنعتی مازر مژور', cat: 'آسیاب قهوه', brand: 'مازر', buy: 142000000, retail: 189000000, whole: 178000000, model: 'Major', country: 'ایتالیا', warranty: 12 },
  { name: 'آسیاب قهوه لوکا M47', cat: 'آسیاب قهوه', brand: 'لوکا', buy: 46000000, retail: 64000000, whole: 59000000, model: 'M47', country: 'ایتالیا', warranty: 12 },
  { name: 'آسیاب قهوه ویتوریا', cat: 'آسیاب قهوه', brand: 'ویتوریا', buy: 39000000, retail: 55000000, whole: 51000000, model: 'KBS', country: 'ایتالیا', warranty: 12 },
  { name: 'دستگاه دم‌آوری بچ برو', cat: 'تجهیزات باریستا', brand: 'بتا', buy: 98000000, retail: 132000000, whole: 124000000, model: 'Batch Brew 2', country: 'ترکیه', warranty: 12 },
  { name: 'تمپر برقی پولسار', cat: 'تجهیزات باریستا', brand: 'گراویتی', buy: 21000000, retail: 31000000, whole: 28500000, model: 'Pulsar', country: 'چین', warranty: 12 },
  { name: 'ترازو دیجیتال آکایا', cat: 'تجهیزات باریستا', brand: 'امرسون', buy: 9200000, retail: 14500000, whole: 13200000, model: 'ACAIA Lunar', country: 'چین', warranty: 6 },
  { name: 'پیچر شیر ۶۰۰ میلی‌لیتر', cat: 'تجهیزات باریستا', brand: 'امرسون', buy: 1800000, retail: 3200000, whole: 2800000, model: 'Milk Pitcher', country: 'چین', warranty: 0 },
  { name: 'ناک‌باکس چوبی', cat: 'تجهیزات باریستا', brand: 'امرسون', buy: 2400000, retail: 4200000, whole: 3700000, model: 'Knock Box', country: 'چین', warranty: 0 },
  { name: 'پمپ آب اسپرسوساز حرفه‌ای', cat: 'قطعات یدکی', brand: 'لوکا', buy: 6800000, retail: 11200000, whole: 9900000, model: 'Procon', country: 'ایتالیا', warranty: 3 },
  { name: 'گروه سر کامل اسپرسوساز', cat: 'قطعات یدکی', brand: 'لامارزوکو', buy: 14500000, retail: 22500000, whole: 20500000, model: 'Group Head', country: 'ایتالیا', warranty: 3 },
  { name: 'تیغه آسیاب فولادی ۸۳ میلی‌متر', cat: 'قطعات یدکی', brand: 'مازر', buy: 2900000, retail: 5200000, whole: 4600000, model: '83mm Burr', country: 'ایتالیا', warranty: 0 },
];

const SUPPLIERS = [
  ['شرکت بازرگانی کافه‌لند', '۰۲۱-۸۸۷۷۶۶۵۵', 'تهران'],
  ['تأمین کالای قهوه البرز', '۰۲۱-۶۶۵۵۴۴۳۳', 'کرج'],
  ['گروه صنعتی اسپرسو ماشین', '۰۲۱-۹۱۰۰۲۲۳۳', 'تهران'],
  ['پخش مواد اولیه کافی‌شاپ نوشین', '۰۳۱-۳۳۴۴۵۵۶۶', 'اصفهان'],
  ['بازرگانی دی امیکو ایران', '۰۲۱-۲۲۳۳۴۴۵۵', 'تهران'],
  ['واردات تجهیزات رنکا پارس', '۰۲۱-۴۴۵۵۶۶۷۷', 'تهران'],
  ['قهوه سبز آسیا ترید', '۰۲۱-۵۵۶۶۷۷۸۸', 'تهران'],
  ['لوازم یدکی مازر شرق', '۰۵۱-۳۷۷۸۸۹۹۰', 'مشهد'],
  ['بسته‌بندی نوین پک', '۰۲۱-۷۷۸۸۹۹۰۰', 'تهران'],
  ['شرکت حمل‌ونقل بار سریع', '۰۲۱-۹۹۰۰۱۱۲۲', 'تهران'],
];

const CUSTOMERS = [
  ['کافه رست تهران', 'cafe', '۰۹۱۲۱۱۱۲۲۳۳', 'تهران', 'wholesale', 600000000],
  ['کافی‌شاپ بلک واتر', 'cafe', '۰۹۱۲۳۳۳۴۴۵۵', 'تهران', 'wholesale', 420000000],
  ['کافه کتاب نارنج', 'cafe', '۰۹۱۹۴۴۴۵۵۶۶', 'تهران', 'wholesale', 300000000],
  ['قهوه فروشی دانه طلایی', 'shop', '۰۹۱۳۵۵۵۶۶۷۷', 'کرج', 'wholesale', 480000000],
  ['فروشگاه مواد غذایی آفتاب', 'shop', '۰۹۱۴۶۶۶۷۷۸۸', 'اصفهان', 'wholesale', 250000000],
  ['کافه بارista', 'cafe', '۰۹۳۵۷۷۷۸۸۹۹', 'مشهد', 'wholesale', 250000000],
  ['رستوران ایتالیایی ترامونت', 'cafe', '۰۹۱۲۸۸۸۹۹۰۰', 'تهران', 'colleague', 360000000],
  ['هتل اسپیناس', 'corporate', '۰۲۱۹۹۹۰۰۱۱۲۲', 'تهران', 'special', 1440000000],
  ['شرکت مایکروسافت ایران', 'corporate', '۰۲۱۲۲۳۳۴۴۵۵۶', 'تهران', 'special', 960000000],
  ['نمایندگی قهوه شمال', 'agent', '۰۹۱۱۱۲۳۴۵۶۷', 'رشت', 'agency', 720000000],
  ['نمایندگی قهوه جنوب', 'agent', '۰۹۱۷۲۲۳۴۵۶۷', 'شیراز', 'agency', 660000000],
  ['همکار پخش مرکزی', 'colleague', '۰۹۱۲۵۵۶۶۷۷۸', 'تهران', 'colleague', 360000000],
  ['همکار تجهیزات غرب', 'colleague', '۰۹۱۲۶۶۷۷۸۸۹', 'همدان', 'colleague', 300000000],
  ['کافه نخل', 'cafe', '۰۹۱۷۳۳۴۴۵۵۶', 'بندرعباس', 'wholesale', 250000000],
  ['کافه سنتی گل‌ها', 'cafe', '۰۹۳۱۲۳۴۵۶۷۸', 'تبریز', 'wholesale', 250000000],
  ['باشگاه ورزشی پارس', 'corporate', '۰۲۱۸۸۷۷۶۶۵۵', 'تهران', 'wholesale', 250000000],
  ['آژانس هواپیمایی پرواز', 'corporate', '۰۲۱۶۶۵۵۴۴۳۳', 'تهران', 'wholesale', 250000000],
  ['سوپرمارکت افق', 'shop', '۰۹۱۵۴۴۴۵۵۶۶', 'قم', 'wholesale', 250000000],
  ['کافه چای و قهوه', 'cafe', '۰۹۳۴۳۳۴۴۵۵۶', 'یزد', 'wholesale', 250000000],
  ['فروشگاه عطر قهوه', 'shop', '۰۹۱۶۲۲۳۴۵۶۷', 'اهواز', 'wholesale', 250000000],
  ['مشتری خرده — علی رضایی', 'normal', '۰۹۱۲۱۱۱۲۲۳۳', 'تهران', 'retail', 0],
  ['مشتری خرده — مریم احمدی', 'normal', '۰۹۳۵۱۲۳۴۵۶۷', 'تهران', 'retail', 0],
  ['مشتری خرده — سعید کریمی', 'normal', '۰۹۱۹۸۷۶۵۴۳۲', 'تهران', 'retail', 0],
  ['مشتری خرده — نگار موسوی', 'normal', '۰۹۱۲۰۰۱۱۲۲۳', 'تهران', 'retail', 0],
  ['مشتری خرده — حسین نوری', 'normal', '۰۹۱۲۸۸۷۷۶۶۵', 'تهران', 'retail', 0],
  ['کافه باران', 'cafe', '۰۹۳۳۱۱۲۲۳۳۴', 'تهران', 'wholesale', 260000000],
  ['کافه رستا', 'cafe', '۰۹۳۸۴۴۵۵۶۶۷', 'تهران', 'wholesale', 250000000],
  ['فروشگاه دانه', 'shop', '۰۹۱۲۳۳۴۴۵۵۶', 'تهران', 'wholesale', 250000000],
  ['کافه ویترین', 'cafe', '۰۹۳۰۱۲۳۴۵۶۷', 'تهران', 'wholesale', 250000000],
  ['کافه آفتابگردان', 'cafe', '۰۹۳۶۵۵۶۶۷۷۸', 'کرج', 'wholesale', 250000000],
];

const EXPENSES = [
  ['rent', 'اجاره ماهانه مغازه و انبار'], ['salary', 'حقوق پرسنل فروشگاه'], ['ads', 'تبلیغات اینستاگرام'],
  ['packaging', 'خرید پاکت و لیبل'], ['freight', 'هزینه ارسال سفارش‌ها'], ['utility', 'برق و آب و گاز'],
  ['comm', 'اینترنت و خطوط تلفن'], ['bankfee', 'کارمزد بانکی'], ['repair', 'تعمیر دستگاه آسیاب'],
  ['service', 'سرویس اسپرسوساز مشتری'],
];

export async function seedDemoData({ onProgress = () => {} } = {}) {
  const operational = ['products', 'customers', 'suppliers', 'sales', 'purchases', 'journal', 'equipmentUnits', 'payments', 'expenses', 'proformas'];
  const realDocs = operational.some((s) => repo.all(s).some((r) => !r.isDemo));
  if (realDocs) {
    throw new Error('برای بارگذاری داده نمونه، سامانه باید خالی باشد. ابتدا از داده‌های واقعی پشتیبان بگیرید و آن‌ها را پاک کنید؛ داده نمونه هرگز روی اسناد واقعی نوشته نمی‌شود.');
  }
  setDemoMode(true);
  try {
    onProgress('دسته‌بندی و برندها…');
    const catIds = {};
    for (const c of CATS) {
      const rec = await saveCategory({ name: c.name, kind: c.kind });
      catIds[c.name] = rec.id;
    }
    const brandIds = {};
    for (const b of BRANDS) {
      const rec = await saveBrand({ name: b });
      brandIds[b] = rec.id;
    }

    onProgress('کالاها و قیمت‌گذاری…');
    const prodIds = {};
    const makeUnits = (unit) => (unit === 'گرم'
      ? [{ name: 'کیلوگرم', factor: 1000 }, { name: 'نیم‌کیلو', factor: 500 }, { name: 'ربع‌کیلو', factor: 250 }]
      : []);
    const coffeePackages = (basePrice) => ([
      { name: 'بسته ۲۵۰ گرمی', baseQty: 250, cost: 12000, price: Math.round(basePrice * 0.25) + 15000 },
      { name: 'بسته ۵۰۰ گرمی', baseQty: 500, cost: 14000, price: Math.round(basePrice * 0.5) + 22000 },
      { name: 'بسته ۱ کیلوگرمی', baseQty: 1000, cost: 20000, price: Math.round(basePrice) + 30000 },
    ]);

    for (const cp of COFFEE_PRODUCTS) {
      const rec = await saveProduct({
        name: cp.name, kind: 'coffee', categoryId: catIds[cp.cat], brandId: brandIds[cp.brand],
        baseUnit: 'گرم', units: makeUnits('گرم'), packages: coffeePackages(cp.retail),
        purchasePrice: cp.buy, priceRetail: cp.retail, priceWholesale: cp.whole,
        priceColleague: Math.round(cp.whole * 0.97), priceAgency: Math.round(cp.whole * 0.94),
        priceSpecial: Math.round(cp.whole * 0.92),
        breaks: [{ minQty: 5000, percent: 4, label: '۵ کیلو به بالا' }, { minQty: 20000, percent: 8, label: '۲۰ کیلو به بالا' }],
        minStock: 5000, reorderPoint: 8000,
        coffee: {
          origin: cp.origin, region: cp.origin, beanType: 'دانه رست‌شده', arabicaPct: cp.arabica, robustaPct: cp.robusta,
          roastLevel: cp.roast, roastDate: addDays(todayISO(), -between(5, 40)), expiryDate: addDays(todayISO(), between(120, 300)),
          prodDate: addDays(todayISO(), -between(5, 40)), batchNo: `B-${between(1000, 9999)}`,
          packWeight: 1000, packType: 'کیسه لمینت', grind: 'دانه کامل', flavor: 'شکلات، کاراملی',
        },
      });
      prodIds[cp.name] = rec.id;
    }
    for (const cp of CONSUMABLE_PRODUCTS) {
      const rec = await saveProduct({
        name: cp.name, kind: 'consumable', categoryId: catIds[cp.cat], brandId: brandIds[cp.brand],
        baseUnit: cp.unit, units: cp.unit === 'گرم' ? makeUnits('گرم') : [],
        purchasePrice: cp.buy, priceRetail: cp.retail, priceWholesale: cp.whole,
        priceColleague: Math.round(cp.whole * 0.96), priceSpecial: Math.round(cp.whole * 0.93),
        minStock: 2, reorderPoint: 4,
      });
      prodIds[cp.name] = rec.id;
    }
    for (const ep of EQUIPMENT_PRODUCTS) {
      const rec = await saveProduct({
        name: ep.name, kind: ep.cat === 'قطعات یدکی' ? 'part' : 'equipment', categoryId: catIds[ep.cat], brandId: brandIds[ep.brand],
        baseUnit: 'عدد', purchasePrice: ep.buy, priceRetail: ep.retail, priceWholesale: ep.whole,
        priceColleague: Math.round(ep.whole * 0.97), priceAgency: Math.round(ep.whole * 0.95), priceSpecial: Math.round(ep.whole * 0.92),
        minStock: 1, reorderPoint: 2,
        equipment: { model: ep.model, country: ep.country, warrantyMonths: ep.warranty, power: '۲۲۰ ولت' },
      });
      prodIds[ep.name] = rec.id;
    }
    // ملزومات بسته‌بندی
    for (const [name, price] of [['پاکت کرافت قهوه ۲۵۰ گرمی', 4500], ['لیبل برچسب حرارتی', 1200], ['نخ دوخت بسته', 800]]) {
      const rec = await saveProduct({ name, kind: 'packaging', categoryId: catIds['ملزومات بسته‌بندی'], baseUnit: 'عدد', purchasePrice: price, priceRetail: Math.round(price * 1.6), priceWholesale: Math.round(price * 1.3), minStock: 100, reorderPoint: 200 });
      prodIds[name] = rec.id;
    }

    onProgress('تأمین‌کنندگان و مشتریان…');
    const supIds = [];
    for (const [name, phone, city] of SUPPLIERS) {
      const rec = await saveSupplier({ name, phone, city, address: `${city} — خیابان اصلی`, economicCode: `۴۱${between(10000000, 99999999)}` });
      supIds.push(rec.id);
    }
    const custIds = [];
    for (const [name, type, phone, city, level, limit] of CUSTOMERS) {
      const rec = await saveCustomer({
        name, type, phone, city, address: `${city} — نشانی نمونه`, priceLevel: level, creditLimit: limit,
        settlementDays: limit > 0 ? 30 : 0, referrer: type === 'normal' ? 'معرفی مشتری' : '',
      });
      if (type !== 'normal') {
        await addContact(rec.id, { date: addDays(todayISO(), -between(3, 25)), type: 'call', subject: 'پیگیری سفارش ماهانه', result: 'سفارش جدید ثبت شد', nextDate: addDays(todayISO(), between(3, 20)) });
      }
      custIds.push(rec.id);
    }
    const wholesaleCust = custIds.slice(0, 20);
    const retailCust = custIds.slice(20);

    onProgress('خرید و ورود کالا…');
    const coffeeList = COFFEE_PRODUCTS.map((p) => p.name);
    const consumableList = CONSUMABLE_PRODUCTS.map((p) => p.name);
    const equipmentList = EQUIPMENT_PRODUCTS.map((p) => p.name);

    const purchases = [];
    // موجودی افتتاحیهٔ قهوه: یک رسید بزرگ در ابتدای دوره
    {
      const openDate = addDays(todayISO(), -150);
      const lines = coffeeList.map((name) => ({
        productId: prodIds[name], qty: between(55, 75), unit: 'کیلوگرم', unitPrice: 0,
        batch: { batchNo: `B-${between(1000, 9999)}`, roastDate: addDays(openDate, -between(1, 8)), expiryDate: addDays(openDate, between(180, 300)) },
      }));
      for (const l of lines) l.unitPrice = COFFEE_PRODUCTS.find((c) => prodIds[c.name] === l.productId)?.buy || 900000;
      const p = await postPurchase({
        date: openDate, supplierId: pick(supIds.slice(0, 4)), warehouseId: 'wh_roast', lines,
        freight: between(800000, 1600000), packaging: between(200000, 400000), discount: 0, taxRate: 0,
        payments: [{ method: 'bank', amount: 0 }],
      }).catch((e) => { console.warn('demo opening purchase failed', e.message); return null; });
      if (p) {
        purchases.push(p);
        await recordPayment({ direction: 'out', partyType: 'supplier', partyId: p.supplierId, amount: Math.round(p.total * 0.6), method: 'bank', date: addDays(openDate, 5), refType: 'purchase', refId: p.id, note: `پرداخت بابت خرید ${p.no}` }).catch(() => {});
      }
    }
    // خرید دوره‌ای مصرفی‌ها (سیروپ، پودر، چای…) تا در فروش خرده کم نیاید
    for (let d = 120; d >= 0; d -= 30) {
      const date = addDays(todayISO(), -d);
      const lines = consumableList.map((name) => {
        const def = CONSUMABLE_PRODUCTS.find((c) => c.name === name);
        return { productId: prodIds[name], qty: between(8, 20), unit: def.unit === 'گرم' ? 'کیلوگرم' : 'عدد', unitPrice: def.buy };
      });
      await postPurchase({
        date, supplierId: pick(supIds), warehouseId: 'wh_pack', taxRate: 9,
        lines, payments: [{ method: 'bank', amount: 0 }],
      }).then((p) => recordPayment({ direction: 'out', partyType: 'supplier', partyId: p.supplierId, amount: Math.round(p.total * 0.7), method: 'bank', date: addDays(date, 4), refType: 'purchase', refId: p.id, note: `پرداخت بابت ${p.no}` })).catch(() => null);
    }
    // خرید قطعات یدکی برای اسناد خدمات
    {
      const partLines = EQUIPMENT_PRODUCTS.filter((p) => p.cat === 'قطعات یدکی').map((p) => ({
        productId: prodIds[p.name], qty: between(6, 12), unit: 'عدد', unitPrice: p.buy,
      }));
      await postPurchase({
        date: addDays(todayISO(), -110), supplierId: supIds[2], warehouseId: 'wh_equip', taxRate: 9,
        lines: partLines, payments: [{ method: 'bank', amount: 0 }],
      }).then((p) => recordPayment({ direction: 'out', partyType: 'supplier', partyId: p.supplierId, amount: Math.round(p.total * 0.8), method: 'bank', date: addDays(todayISO(), -105), refType: 'purchase', refId: p.id, note: `پرداخت بابت ${p.no}` })).catch(() => null);
    }
    // خرید مصرفی و تجهیزات
    for (let i = 0; i < 12; i += 1) {
      const date = addDays(todayISO(), -between(5, 100));
      const consumable = i % 2 === 0;
      const names = consumable ? consumableList.slice(i % 5, (i % 5) + 3) : [equipmentList[i % equipmentList.length]];
      const lines = names.map((name) => {
        const def = [...CONSUMABLE_PRODUCTS, ...EQUIPMENT_PRODUCTS].find((c) => c.name === name);
        const line = { productId: prodIds[name], qty: consumable ? between(5, 20) : 1, unit: def.unit || 'عدد', unitPrice: def.buy };
        if (!consumable) {
          const isPart = def.cat === 'قطعات یدکی';
          line.serials = isPart ? [] : [{ serial: `SN-${between(100000, 999999)}`, brand: def.brand, model: def.model, country: def.country, year: '۲۰۲۵', warrantyMonths: def.warranty, qty: 1 }];
        }
        return line;
      });
      const p = await postPurchase({
        date, supplierId: pick(supIds), warehouseId: consumable ? 'wh_pack' : 'wh_equip', lines,
        freight: between(100000, 500000), taxRate: 9,
        payments: [{ method: 'bank', amount: 0 }],
      }).catch((e) => { console.warn('demo purchase failed', e.message); return null; });
      if (!p) continue;
      purchases.push(p);
      if (rand() > 0.5) {
        await recordPayment({ direction: 'out', partyType: 'supplier', partyId: p.supplierId, amount: Math.round(p.total * 0.6), method: 'bank', date: addDays(date, 3), refType: 'purchase', refId: p.id, note: `پرداخت بابت ${p.no}` });
      }
    }
    // خرید ملزومات بسته‌بندی و ورود آن به انبار
    for (let d = 90; d >= 0; d -= 30) {
      const date = addDays(todayISO(), -d);
      await postPurchase({
        date, supplierId: supIds[8], warehouseId: 'wh_pack', taxRate: 0,
        lines: [
          { productId: prodIds['پاکت کرافت قهوه ۲۵۰ گرمی'], qty: 500, unit: 'عدد', unitPrice: 4500 },
          { productId: prodIds['لیبل برچسب حرارتی'], qty: 1000, unit: 'عدد', unitPrice: 1200 },
        ],
        payments: [{ method: 'cash', amount: 0 }],
      }).then((p) => recordPayment({ direction: 'out', partyType: 'supplier', partyId: p.supplierId, amount: p.total, method: 'cash', date, refType: 'purchase', refId: p.id, note: `تسویه ${p.no}` })).catch(() => {});
    }

    // ---------- انتقال بین انبارها ----------
    onProgress('انتقال بین انبارها…');
    const { transferStock, adjustStock, stockIn, unitFactor } = await import('./inventory.js');
    const { CODES } = await import('../core/accounts.js');
    for (let i = 0; i < coffeeList.length; i += 1) {
      const name = coffeeList[i];
      const p = repo.get('products', prodIds[name]);
      if (!p) continue;
      const qtyBase = between(8, 16) * 1000;
      if (num(stockIn(p.id, 'wh_roast')) < qtyBase * 1.15) continue;
      const date = addDays(todayISO(), -between(4, 70));
      const id = uid('trf');
      try {
        const res = await transferStock({
          productId: p.id, qtyBase, fromWarehouseId: 'wh_roast', toWarehouseId: 'wh_pack',
          date, refId: id, note: 'انتقال برای بسته‌بندی سفارش‌ها',
        });
        await repo.put('transfers', {
          id, no: `TR-${toFaNum(i + 1)}`, date, productId: p.id, productName: p.name,
          fromWarehouseId: 'wh_roast', toWarehouseId: 'wh_pack', qtyBase,
          value: num(res.cost), unitCost: num(res.unitCost),
          note: 'انتقال برای بسته‌بندی سفارش‌ها', user: 'انباردار', createdAt: nowStamp(),
        });
      } catch (e) { /* انتقال نمونه ناموفق — نادیده */ }
    }

    onProgress('فروش عمده و خرده…');
    const sales = [];
    let failedSales = 0;
    const failSamples = [];
    for (let d = 120; d >= 0; d -= 1) {
      const date = addDays(todayISO(), -d);
      // تأمین دوره‌ای: هر ۲۰ روز یک خرید تازه و انتقال بخشی به انبار بسته‌بندی
      if (d > 0 && (d % 20 === 0 || d === 6)) {
        const bigRound = d === 6;
        const restockLines = coffeeList.filter(() => rand() > 0.1).map((name) => ({
          productId: prodIds[name], qty: bigRound ? between(45, 60) : between(25, 35), unit: 'کیلوگرم', unitPrice: 0,
          batch: { batchNo: `B-${between(1000, 9999)}`, roastDate: addDays(date, -between(1, 5)), expiryDate: addDays(date, between(180, 300)) },
        }));
        for (const l of restockLines) l.unitPrice = COFFEE_PRODUCTS.find((c) => prodIds[c.name] === l.productId)?.buy || 900000;
        const rp = await postPurchase({
          date, supplierId: pick(supIds.slice(0, 4)), warehouseId: 'wh_roast', taxRate: 0,
          lines: restockLines, payments: [{ method: 'bank', amount: 0 }],
        }).catch(() => null);
        if (rp) {
          purchases.push(rp);
          await recordPayment({ direction: 'out', partyType: 'supplier', partyId: rp.supplierId, amount: Math.round(rp.total * 0.7), method: 'bank', date: addDays(date, 3), refType: 'purchase', refId: rp.id, note: `پرداخت بابت ${rp.no}` }).catch(() => {});
        }
        for (const name of coffeeList.filter(() => rand() > 0.7)) {
          const p2 = repo.get('products', prodIds[name]);
          if (!p2) continue;
          const need = 12000;
          if (num(stockIn(p2.id, 'wh_roast')) < need * 2) continue;
          await transferStock({ productId: p2.id, qtyBase: need, fromWarehouseId: 'wh_roast', toWarehouseId: 'wh_pack', date, refId: '', note: 'انتقال برای بسته‌بندی' }).catch(() => {});
        }
      }
      const isWeekend = [4, 5].includes(new Date(date).getDay());
      const count = isWeekend ? between(4, 7) : between(2, 4);
      for (let k = 0; k < count; k += 1) {
        const wholesale = rand() > 0.42;
        const cust = wholesale ? pick(wholesaleCust) : pick(retailCust);
        const names = wholesale
          ? coffeeList.filter(() => rand() > 0.55).slice(0, 3)
          : [...coffeeList.filter(() => rand() > 0.9).slice(0, 1), ...consumableList.filter(() => rand() > 0.92).slice(0, 1)];
        if (!names.length) names.push(pick(coffeeList));
        const whId = wholesale ? 'wh_roast' : 'wh_pack';
        const lines = names.map((name) => {
          const unit = wholesale ? (rand() > 0.5 ? 'کیلوگرم' : 'بسته ۱ کیلوگرمی') : (rand() > 0.5 ? 'بسته ۲۵۰ گرمی' : 'بسته ۵۰۰ گرمی');
          return { productId: prodIds[name], qty: wholesale ? between(1, 6) : 1, unit, discount: 0 };
        }).filter((l) => {
          // فقط اقلامی که در این انبار موجودی دارند (مثل فروش واقعی: از موجودی فعلی می‌فروشیم)
          const pr = repo.get('products', l.productId);
          if (!pr) return false;
          const need = num(l.qty) * num(unitFactor(pr, l.unit), 1);
          return num(stockIn(pr.id, whId)) >= need;
        });
        if (!lines.length) continue;
        const totalPay = { method: wholesale ? (rand() > 0.5 ? 'cash' : 'bank') : pick(['cash', 'card', 'card']), amount: 0 };
        try {
          const sale = await postSale({
            date, type: wholesale ? 'wholesale' : 'retail', customerId: cust,
            warehouseId: wholesale ? 'wh_roast' : 'wh_pack',
            lines, discount: rand() > 0.85 ? between(20000, 150000) : 0, shipping: wholesale ? between(0, 250000) : 0,
            payments: [totalPay], note: '',
          });
          sales.push(sale);
          const ratio = rand();
          const payAmount = wholesale
            ? (ratio > 0.22 ? sale.total : Math.round(sale.total * between(25, 70) / 100))
            : (ratio > 0.35 ? sale.total : Math.round(sale.total * between(40, 80) / 100));
          if (payAmount > 0) {
            if (wholesale && rand() > 0.82) {
              await recordPayment({
                direction: 'in', partyType: 'customer', partyId: cust, amount: payAmount, method: 'cheque',
                date, refType: 'sale', refId: sale.id, note: `چک بابت فاکتور ${sale.no}`,
                cheque: { no: `${between(100000, 999999)}`, dueDate: addDays(date, between(10, 45)), bankName: pick(['ملت', 'صادرات', 'پارس‌آیان', 'سامان', 'پاسارگاد']), serial: `${between(1000000, 9999999)}` },
              });
            } else {
              await recordPayment({
                direction: 'in', partyType: 'customer', partyId: cust, amount: payAmount,
                method: totalPay.method, date, refType: 'sale', refId: sale.id, note: `دریافت بابت ${sale.no}`,
              });
            }
          }
        } catch (e) {
          // موجودی کافی نبود — در داده نمونه طبیعی است؛ شمارش می‌کنیم تا کیفیت داده سنجیده شود
          failedSales += 1;
          if (failSamples.length < 6) {
            const whId = wholesale ? 'wh_roast' : 'wh_pack';
            const detail = lines.map((l) => {
              const pr = repo.get('products', l.productId);
              const st = pr?.stocks || {};
              return `${pr?.name}:${Math.round(st[whId] || 0)}/*${Math.round(pr?.stock || 0)}`;
            }).join(' , ');
            failSamples.push(`d=${d} wh=${whId} lines=[${detail}] :: ${String(e?.message || e).slice(0, 50)}`);
          }
        }
      }
    }

    // فروش تجهیزات با سریال
    onProgress('فروش تجهیزات سریال‌دار…');
    const inStockUnits = repo.all('equipmentUnits').filter((u) => u.status === 'in_stock' && u.isDemo);
    for (let i = 0; i < Math.min(6, inStockUnits.length); i += 1) {
      const unit = inStockUnits[i];
      const cust = pick(wholesaleCust);
      const date = addDays(todayISO(), -between(5, 80));
      const prod = repo.get('products', unit.productId);
      try {
        const sale = await postSale({
          date, type: 'wholesale', customerId: cust, warehouseId: 'wh_equip',
          lines: [{ productId: unit.productId, qty: 1, unit: 'عدد', unitPrice: prod.priceWholesale, equipmentUnitId: unit.id, warrantyMonths: unit.warrantyMonths || 12 }],
          payments: [{ method: 'bank', amount: Math.round(prod.priceWholesale * 0.5) }],
          overrideCredit: true,
        });
        sales.push(sale);
        await recordPayment({ direction: 'in', partyType: 'customer', partyId: cust, amount: Math.round(prod.priceWholesale * 0.3), method: 'bank', date: addDays(date, 10), refType: 'sale', refId: sale.id, note: `پرداخت بخش دوم ${sale.no}` });
      } catch (e) { console.warn('demo equipment sale failed', e.message); }
    }
    // سرویس و نصب
    onProgress('خدمات پس از فروش…');
    const { saveTicket, closeTicket } = await import('./equipment.js');
    const soldUnits = repo.all('equipmentUnits').filter((u) => u.status === 'sold' && u.isDemo);
    for (let i = 0; i < Math.min(5, soldUnits.length); i += 1) {
      const u = soldUnits[i];
      const date = addDays(todayISO(), -between(3, 40));
      const t = await saveTicket({
        date, type: i % 3 === 0 ? 'install' : 'repair', customerId: u.customerId, equipmentId: u.id,
        problem: i % 3 === 0 ? 'نصب و راه‌اندازی دستگاه' : 'افت فشار گروه و نشتی',
        technician: pick(['رضا محمدی', 'امیر حسینی', 'بابک صادقی']),
        laborCost: between(800000, 3500000),
        parts: i % 3 === 0 ? [] : [{ productId: prodIds['پمپ آب اسپرسوساز حرفه‌ای'], qty: 1, unitPrice: 11200000 }],
      });
      await closeTicket(t.id, { date, paid: true, method: 'cash' });
    }

    // موجودی امروز: یک رسید تازه تا کاربر بتواند بلافاصله فاکتور بزند
    await postPurchase({
      date: todayISO(), supplierId: pick(supIds.slice(0, 4)), warehouseId: 'wh_roast', taxRate: 0,
      lines: coffeeList.slice(0, 6).map((name) => ({
        productId: prodIds[name], qty: 12, unit: 'کیلوگرم', unitPrice: 0,
        batch: { batchNo: `B-${between(1000, 9999)}`, roastDate: addDays(todayISO(), -2), expiryDate: addDays(todayISO(), between(150, 300)) },
      })).map((l) => ({ ...l, unitPrice: COFFEE_PRODUCTS.find((c) => prodIds[c.name] === l.productId).buy })),
      payments: [{ method: 'bank', amount: 0 }],
    }).catch((e) => console.warn('demo restock failed', e.message));

    // تضمین داشبورد پر: اگر امروز/این ماه فروشی ثبت نشده باشد، یک فروش نمونه امروز ثبت می‌شود
    const monthRange = jalaliMonthRange(todayISO());
    const hasThisMonth = sales.some((x) => x.date >= monthRange.from && x.date <= monthRange.to);
    if (!hasThisMonth) {
      try {
        const cust = pick(wholesaleCust);
        const names = coffeeList.slice(0, 2);
        const sale = await postSale({
          date: todayISO(), type: 'wholesale', customerId: cust, warehouseId: 'wh_roast',
          lines: names.map((name) => ({ productId: prodIds[name], qty: 2, unit: 'کیلوگرم', discount: 0 })),
          payments: [{ method: 'bank', amount: 0 }], note: 'فروش نمونه امروز',
        });
        sales.push(sale);
      } catch (e) {
        console.warn('demo today-sale failed', e.message);
      }
    }

    // برگشت از فروش (۲ مورد)
    const bigSales = sales.filter((s) => s.type === 'wholesale').slice(-6);
    for (let i = 0; i < Math.min(2, bigSales.length); i += 1) {
      const s = bigSales[i * 2] || bigSales[i];
      const line = s.lines[0];
      await returnSale({
        saleId: s.id, date: addDays(s.date, 2), reason: 'مرجوعی مشتری — بسته‌بندی آسیب‌دیده',
        items: [{ lineId: line.id, qty: 1 }], refundMethod: 'account',
      }).catch(() => {});
    }
    // برگشت از خرید
    if (purchases.length > 3) {
      const p = purchases[2];
      const line = p.lines[0];
      await returnPurchase({ purchaseId: p.id, date: addDays(p.date, 3), reason: 'کیفیت نامناسب بچ', items: [{ lineId: line.id, qty: 1 }] }).catch(() => {});
    }

    onProgress('هزینه‌ها و اسناد مالی…');
    // هزینه‌ها به نسبت فروش همان ماه محاسبه می‌شوند تا صورت سود و زیان واقع‌نما باشد
    const salesByMonth = new Map();
    for (const sale of sales) {
      const key = jalaliMonthRange(sale.date).from;
      salesByMonth.set(key, (salesByMonth.get(key) || 0) + num(sale.total));
    }
    const EXPENSE_SHARE = [
      ['salary', 'حقوق پرسنل فروشگاه', 0.085],
      ['rent', 'اجاره ماهانه مغازه و انبار', 0.045],
      ['utility', 'برق و آب و گاز', 0.018],
      ['ads', 'تبلیغات اینستاگرام و کوپن', 0.010],
      ['freight', 'هزینه ارسال سفارش‌ها', 0.010],
      ['comm', 'اینترنت و خطوط تلفن', 0.004],
      ['repair', 'سرویس و تعمیر تجهیزات فروشگاه', 0.006],
      ['bankfee', 'کارمزد بانکی و درگاه', 0.003],
      ['packaging', 'خرید پاکت و لیبل', 0.004],
    ];
    for (const [monthStart, monthTotal] of [...salesByMonth.entries()].sort()) {
      if (!monthTotal) continue;
      const range = jalaliMonthRange(monthStart);
      for (const [cat, title, share] of EXPENSE_SHARE) {
        const amount = Math.round((monthTotal * share) / 50000) * 50000;
        if (amount < 200000) continue;
        await recordExpense({
          date: addDays(range.from, between(0, 4)), category: cat, title, amount,
          method: rand() > 0.45 ? 'cash' : 'bank',
        }).catch(() => {});
      }
    }
    await recordIncome({ date: addDays(todayISO(), -20), title: 'درآمد اجاره غرفه نمایشگاه', amount: 25000000, method: 'bank' });
    await recordIncome({ date: addDays(todayISO(), -11), title: 'درآمد نصب و راه‌اندازی دستگاه', amount: between(9000000, 18000000), method: 'cash' });
    await recordIncome({ date: addDays(todayISO(), -5), title: 'فروش ضایعات بسته‌بندی', amount: between(2500000, 6000000), method: 'cash' });

    // چک‌ها: وصول و برگشت
    const cheques = repo.all('cheques').filter((c) => c.status === 'held');
    for (let i = 0; i < cheques.length; i += 1) {
      const ch = cheques[i];
      if (ch.direction === 'received') {
        if (i % 5 === 0) await bounceCheque(ch.id, { date: todayISO(), reason: 'عدم موجودی کافی صادرکننده' }).catch(() => {});
        else if (i % 2 === 0) await clearCheque(ch.id, { date: addDays(ch.date, between(10, 20)) }).catch(() => {});
      } else if (i % 2 === 0) {
        await clearCheque(ch.id, { date: addDays(ch.date, between(5, 20)) }).catch(() => {});
      }
    }
    // پیش‌فاکتور/سفارش باز
    for (let i = 0; i < 3; i += 1) {
      await saveProforma({
        kind: i === 0 ? 'order' : 'proforma', date: addDays(todayISO(), -between(1, 10)),
        customerId: pick(wholesaleCust), type: 'wholesale', warehouseId: 'wh_roast',
        lines: [{ productId: prodIds[pick(coffeeList)], qty: between(5, 20), unit: 'کیلوگرم' }],
        validUntil: addDays(todayISO(), between(5, 30)), note: 'سفارش ماهانه کافه',
      }).catch(() => {});
    }

    // ---------- انبارگردانی با مغایرت واقعی ----------
    onProgress('انبارگردانی…');
    const { postJournal } = await import('./accounting.js');
    for (let i = 0; i < 2; i += 1) {
      const whId = i === 0 ? 'wh_roast' : 'wh_pack';
      const date = addDays(todayISO(), -between(6, 55));
      const id = uid('cnt');
      const no = `CNT-${toFaNum(i + 1)}`;
      const picks = repo.all('products')
        .filter((p) => num(stockIn(p.id, whId)) > 8000)
        .slice(i * 4, i * 4 + 3);
      const lines = [];
      let diffQty = 0;
      let diffValue = 0;
      for (const p of picks) {
        const sys = num(stockIn(p.id, whId));
        const counted = Math.round(sys * (rand() > 0.5 ? 0.982 : 1.014));
        const res = await adjustStock({
          productId: p.id, warehouseId: whId, targetQty: counted, date,
          refType: 'count', refId: id, reason: 'انبارگردانی دوره‌ای',
        }).catch(() => null);
        if (!res || !num(res.diff)) continue;
        lines.push({ productId: p.id, name: p.name, system: sys, counted, diff: num(res.diff), value: num(res.value) });
        diffQty += num(res.diff);
        diffValue += num(res.value);
        if (num(res.value) !== 0) {
          const v = Math.abs(Math.round(num(res.value)));
          await postJournal({
            date, desc: `انبارگردانی ${no} — ${p.name}`, refType: 'count', refId: id,
            lines: num(res.value) < 0
              ? [{ accountCode: CODES.waste, debit: v, desc: `کسری انبار ${p.name}` }, { accountCode: CODES.inventory, credit: v, desc: `کاهش موجودی ${p.name}` }]
              : [{ accountCode: CODES.inventory, debit: v, desc: `اضافه انبار ${p.name}` }, { accountCode: CODES.waste, credit: v, desc: `تعدیل انبار ${p.name}` }],
          }).catch(() => {});
        }
      }
      if (!lines.length) continue;
      await repo.put('counts', {
        id, no, date, warehouseId: whId, lines, diffQty, diffValue,
        user: 'انباردار', createdAt: nowStamp(),
      });
    }

    // ---------- بچ نزدیک انقضا (برای هشدار بچ) ----------
    await postPurchase({
      date: addDays(todayISO(), -25), supplierId: supIds[1], warehouseId: 'wh_roast', taxRate: 0,
      lines: [{
        productId: prodIds[coffeeList[2]], qty: 8, unit: 'کیلوگرم',
        unitPrice: COFFEE_PRODUCTS.find((c) => c.name === coffeeList[2])?.buy || 900000,
        batch: { batchNo: 'B-EXP-1001', roastDate: addDays(todayISO(), -28), expiryDate: addDays(todayISO(), 21) },
      }],
      payments: [{ method: 'cash', amount: 0 }],
    }).catch(() => {});

    // ---------- چند قلم زیر حداقل موجودی (هشدار انبار) ----------
    const lowPicks = repo.all('products')
      .filter((p) => p.active !== false && p.kind === 'coffee' && num(p.stock) > 2000)
      .sort((a, b) => num(a.stock) - num(b.stock))
      .slice(0, 3);
    for (const p of lowPicks) {
      await repo.put('products', {
        ...p,
        minStock: Math.round(num(p.stock) * 1.25),
        reorderPoint: Math.round(num(p.stock) * 1.6),
      });
    }

    // ---------- خدمات اخیر (بسته و پرداخت‌شده) ----------
    const recentSoldUnits = repo.all('equipmentUnits').filter((u) => u.status === 'sold' && u.isDemo);
    for (let i = 0; i < Math.min(2, recentSoldUnits.length); i += 1) {
      const date = addDays(todayISO(), -between(1, 4));
      const t = await saveTicket({
        date, type: i === 0 ? 'repair' : 'install',
        customerId: recentSoldUnits[i].customerId, equipmentId: recentSoldUnits[i].id,
        problem: i === 0 ? 'سرویس دوره‌ای و تنظیم فشار گروه' : 'نصب و آموزش باریستا',
        technician: pick(['رضا محمدی', 'بابک صادقی']),
        laborCost: between(2500000, 6500000),
        parts: [],
      }).catch(() => null);
      if (t) await closeTicket(t.id, { date, paid: true, method: 'cash' }).catch(() => {});
    }

    // ---------- تیکت‌های باز خدمات ----------
    const openUnits = repo.all('equipmentUnits').filter((u) => u.status === 'sold' && u.isDemo);
    for (let i = 0; i < Math.min(2, openUnits.length); i += 1) {
      await saveTicket({
        date: addDays(todayISO(), -between(1, 6)), type: 'repair',
        customerId: openUnits[i].customerId, equipmentId: openUnits[i].id,
        problem: 'صدای غیرعادی گروه و افت فشار بخار',
        technician: pick(['رضا محمدی', 'امیر حسینی']), laborCost: 0, parts: [],
      }).catch(() => {});
    }

    // ---------- پیش‌فاکتور تبدیل‌شده به فاکتور ----------
    try {
      const pf = await saveProforma({
        kind: 'proforma', date: addDays(todayISO(), -4),
        customerId: pick(wholesaleCust), type: 'wholesale', warehouseId: 'wh_roast',
        lines: [{ productId: prodIds[coffeeList[0]], qty: 10, unit: 'کیلوگرم' }],
        validUntil: addDays(todayISO(), 20), note: 'سفارش تأیید شد و به فاکتور تبدیل شد',
      });
      await postSale({
        date: addDays(todayISO(), -2), type: 'wholesale', customerId: pf.customerId,
        warehouseId: 'wh_roast', proformaId: pf.id,
        lines: pf.lines.map((l) => ({ productId: l.productId, qty: l.qty, unit: l.unit, discount: 0 })),
        payments: [{ method: 'bank', amount: 0 }],
      });
    } catch (e) { /* نمونهٔ تبدیل پیش‌فاکتور — نادیده */ }

    // موجودی اولیه نقدی صندوق و بانک (سند افتتاحیه)
    onProgress('مانده افتتاحیه صندوق و بانک…');
    await withTx(['journal'], async () => {
      const { postJournal } = await import('./accounting.js');
      await postJournal({
        date: addDays(todayISO(), -120), desc: 'مانده اول دوره صندوق و بانک', refType: 'opening', refId: 'demo-opening',
        lines: [
          { accountCode: '1101', debit: 80000000, desc: 'موجودی نقد صندوق' },
          { accountCode: '110201', debit: 1400000000, desc: 'موجودی حساب بانک ملت' },
          { accountCode: '3103', credit: 1480000000, desc: 'مانده افتتاحیه' },
        ],
      });
    });
    const s = await getSettings();
    void s;
    await logAction('demo-seed', 'system', 'demo', 'بارگذاری داده نمونه');

    const storeCount = (store) => repo.all(store).filter((r) => r.isDemo).length;
    return {
      products: Object.keys(prodIds).length, customers: custIds.length, suppliers: supIds.length,
      sales: sales.length, purchases: purchases.length, failedSales, failSamples: failSamples.slice(0, 3),
      transfers: storeCount('transfers'), counts: storeCount('counts'),
      tickets: storeCount('serviceTickets'), cheques: storeCount('cheques'),
      expenses: storeCount('expenses'), payments: storeCount('payments'),
    };
  } finally {
    setDemoMode(false);
  }
}

/** حذف کامل داده‌های نمونه */
export async function purgeDemoData() {
  const demoStores = ['products', 'categories', 'brands', 'stockMoves', 'batches', 'costLayers', 'customers', 'suppliers',
    'purchases', 'purchaseReturns', 'sales', 'salesReturns', 'proformas', 'payments', 'cheques', 'expenses', 'incomes',
    'journal', 'equipmentUnits', 'serviceTickets', 'transfers', 'counts', 'contacts', 'audit'];
  const removed = {};
  for (const store of demoStores) {
    const rows = repo.all(store);
    const keep = rows.filter((r) => !r.isDemo);
    removed[store] = rows.length - keep.length;
    if (removed[store] > 0) await repo.replaceStore(store, keep);
  }
  // بازسازی موجودی و بهای تمام‌شده از گردش باقی‌مانده
  const { products, } = await import('./catalog.js');
  for (const p of products()) {
    const moves = repo.all('stockMoves').filter((m) => m.productId === p.id);
    const stocks = {};
    for (const m of moves) stocks[m.warehouseId] = Math.round(((stocks[m.warehouseId] || 0) + num(m.qtyBase)) * 1000) / 1000;
    const stock = Object.values(stocks).reduce((a, b) => a + b, 0);
    const remainingLayers = repo.all('costLayers').filter((l) => l.productId === p.id);
    const qty = remainingLayers.reduce((a, l) => a + num(l.remaining), 0);
    const value = remainingLayers.reduce((a, l) => a + num(l.remaining) * num(l.unitCost), 0);
    await repo.put('products', { ...p, stocks, stock, avgCost: qty > 0 ? Math.round(value / qty) : num(p.avgCost) });
  }
  await logAction('demo-purge', 'system', 'demo', 'حذف داده‌های نمونه');
  return removed;
}

/** وضعیت داده نمونه: تعداد اسناد نمونه و کل اسناد سامانه */
/** آیا سامانه برای بارگذاری داده نمونه آماده است؟ (خالی و بدون داده نمونه) */
export function canSeedDemo() {
  const operational = ['products', 'customers', 'suppliers', 'sales', 'purchases', 'journal', 'equipmentUnits', 'payments', 'expenses', 'proformas'];
  const realDocs = operational.some((s) => repo.all(s).some((r) => !r.isDemo));
  const demoDocs = STORE_NAMES.some((s) => repo.all(s).some((r) => r.isDemo));
  return !realDocs && !demoDocs;
}

export function demoStatus() {
  const summary = demoSummary();
  const totalDemo = Object.values(summary).reduce((a, b) => a + b, 0);
  const all = STORE_NAMES.reduce((a, s) => a + repo.all(s).length, 0);
  return { hasDemo: totalDemo > 0, counts: { total: totalDemo, all }, byStore: summary };
}

export function demoSummary() {
  return STORE_NAMES.reduce((acc, s) => {
    const demo = repo.all(s).filter((r) => r.isDemo).length;
    if (demo) acc[s] = demo;
    return acc;
  }, {});
}
