/* ============================================================
   CHAW COFFEE — ساختار حساب‌ها (کدینگ سلسله‌مراتبی)
   ============================================================ */

/** انواع حساب و ماهیت */
export const TYPES = {
  asset: { label: 'دارایی', nature: 'debit', pl: false },
  liability: { label: 'بدهی', nature: 'credit', pl: false },
  equity: { label: 'سرمایه', nature: 'credit', pl: false },
  revenue: { label: 'درآمد', nature: 'credit', pl: true },
  expense: { label: 'هزینه', nature: 'debit', pl: true },
};

export const CODES = {
  cash: '1101',
  bank: '1102',
  ar: '1103',            // حساب مشتریان
  inventory: '1104',
  chequeIn: '1105',
  packagingStock: '1106',
  vatIn: '1107',
  equipAsset: '1201',
  ap: '2101',            // تأمین‌کنندگان
  vatOut: '2102',
  chequeOut: '2103',
  others: '2104',
  capital: '3101',
  retained: '3102',
  sales: '4101',
  salesReturn: '4102',
  salesDiscount: '4103',
  serviceRevenue: '4104',
  otherIncome: '4105',
  cogs: '5101',
  serviceCost: '5102',
  waste: '5103',
  retainedOpening: '3103',
};

/** دسته‌بندی هزینه‌های پیش‌فرض (قابل توسعه) */
export const EXPENSE_CATEGORIES = [
  { key: 'rent', name: 'اجاره', code: '6101' },
  { key: 'salary', name: 'حقوق و دستمزد', code: '6102' },
  { key: 'freight', name: 'حمل‌ونقل', code: '6103' },
  { key: 'packaging', name: 'بسته‌بندی', code: '6104' },
  { key: 'repair', name: 'تعمیرات', code: '6105' },
  { key: 'ads', name: 'تبلیغات', code: '6106' },
  { key: 'comm', name: 'اینترنت و تلفن', code: '6107' },
  { key: 'utility', name: 'آب و برق و گاز', code: '6108' },
  { key: 'bankfee', name: 'هزینه بانکی', code: '6109' },
  { key: 'tax', name: 'عوارض و مالیات', code: '6110' },
  { key: 'service', name: 'خدمات و پشتیبانی', code: '6111' },
  { key: 'other', name: 'سایر هزینه‌ها', code: '6199' },
];

const RAW = [
  // گروه‌های اصلی
  { code: '1', name: 'دارایی‌ها', type: 'asset', group: true },
  { code: '11', name: 'دارایی جاری', type: 'asset', group: true, parent: '1' },
  { code: '1101', name: 'صندوق', type: 'asset', parent: '11' },
  { code: '1102', name: 'بانک‌ها', type: 'asset', parent: '11', group: true },
  { code: '1103', name: 'حساب‌های دریافتنی تجاری (مشتریان)', type: 'asset', parent: '11' },
  { code: '1104', name: 'موجودی کالا', type: 'asset', parent: '11' },
  { code: '1105', name: 'اسناد دریافتنی (چک‌های دریافتی)', type: 'asset', parent: '11' },
  { code: '1106', name: 'موجودی ملزومات و بسته‌بندی', type: 'asset', parent: '11' },
  { code: '1107', name: 'اعتبار مالیاتی (ارزش افزوده خرید)', type: 'asset', parent: '11' },
  { code: '12', name: 'دارایی غیرجاری', type: 'asset', group: true, parent: '1' },
  { code: '1201', name: 'تجهیزات و دارایی ثابت', type: 'asset', parent: '12' },
  { code: '1202', name: 'استهلاک انباشته', type: 'asset', parent: '12', nature: 'credit' },
  { code: '2', name: 'بدهی‌ها', type: 'liability', group: true },
  { code: '21', name: 'بدهی جاری', type: 'liability', group: true, parent: '2' },
  { code: '2101', name: 'حساب‌های پرداختنی تجاری (تأمین‌کنندگان)', type: 'liability', parent: '21' },
  { code: '2102', name: 'مالیات و عوارض فروش (ارزش افزوده)', type: 'liability', parent: '21' },
  { code: '2103', name: 'اسناد پرداختنی (چک‌های پرداختی)', type: 'liability', parent: '21' },
  { code: '2104', name: 'سایر بستانکاران', type: 'liability', parent: '21' },
  { code: '3', name: 'سرمایه و حقوق صاحبان', type: 'equity', group: true },
  { code: '3101', name: 'سرمایه اولیه', type: 'equity', parent: '3' },
  { code: '3102', name: 'سود (زیان) انباشته', type: 'equity', parent: '3' },
  { code: '3103', name: 'مانده افتتاحیه', type: 'equity', parent: '3' },
  { code: '4', name: 'درآمدها', type: 'revenue', group: true },
  { code: '4101', name: 'فروش کالا', type: 'revenue', parent: '4' },
  { code: '4102', name: 'برگشت از فروش', type: 'revenue', parent: '4', nature: 'debit' },
  { code: '4103', name: 'تخفیف فروش', type: 'revenue', parent: '4', nature: 'debit' },
  { code: '4104', name: 'درآمد خدمات و تعمیرات', type: 'revenue', parent: '4' },
  { code: '4105', name: 'سایر درآمدها', type: 'revenue', parent: '4' },
  { code: '5', name: 'بهای تمام‌شده', type: 'expense', group: true },
  { code: '5101', name: 'بهای تمام‌شده کالای فروش‌رفته', type: 'expense', parent: '5' },
  { code: '5102', name: 'بهای تمام‌شده خدمات', type: 'expense', parent: '5' },
  { code: '5103', name: 'ضایعات و کسری انبار', type: 'expense', parent: '5' },
  { code: '6', name: 'هزینه‌های عملیاتی', type: 'expense', group: true },
  { code: '6199', name: 'سایر هزینه‌ها', type: 'expense', parent: '6' },
  { code: '6101', name: 'اجاره', type: 'expense', parent: '6' },
  { code: '6102', name: 'حقوق و دستمزد', type: 'expense', parent: '6' },
  { code: '6103', name: 'حمل‌ونقل', type: 'expense', parent: '6' },
  { code: '6104', name: 'بسته‌بندی', type: 'expense', parent: '6' },
  { code: '6105', name: 'تعمیرات', type: 'expense', parent: '6' },
  { code: '6106', name: 'تبلیغات و بازاریابی', type: 'expense', parent: '6' },
  { code: '6107', name: 'اینترنت و تلفن', type: 'expense', parent: '6' },
  { code: '6108', name: 'آب و برق و گاز', type: 'expense', parent: '6' },
  { code: '6109', name: 'کارمزد بانکی', type: 'expense', parent: '6' },
  { code: '6110', name: 'عوارض و مالیات', type: 'expense', parent: '6' },
  { code: '6111', name: 'خدمات و پشتیبانی', type: 'expense', parent: '6' },
];

export function defaultAccounts() {
  return RAW.map((a) => ({
    id: a.code,
    code: a.code,
    name: a.name,
    type: a.type,
    parentCode: a.parent || null,
    nature: a.nature || TYPES[a.type].nature,
    group: !!a.group,
    system: true,
    postable: !a.group,
    active: true,
  }));
}

export function accountName(accounts, code) {
  const a = accounts.find((x) => x.code === code);
  return a ? `${a.code} — ${a.name}` : code;
}

/** مانده یک حساب از جمع بدهکار/بستانکار با توجه به ماهیت */
export function balanceOf(accounts, code) {
  const a = accounts.find((x) => x.code === code);
  return a ? a.balance || 0 : 0;
}
