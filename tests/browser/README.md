# بازرسی چیدمان در مرورگر واقعی (اختیاری)

این ابزار بخشی از `npm test` نیست، چون به یک مرورگر نیاز دارد.
برای اجرا:

```bash
# ۱) مرورگر هدلس
npm i -D puppeteer-core @sparticuz/chromium

# ۲) سرو کردن اپ روی ۸۰۸۰
npm start

# ۳) بازرسی همهٔ مسیرها × ۸ اندازه
npm run audit:responsive            # فقط گزارش
npm run audit:responsive -- --shots # + اسکرین‌شات هر صفحه
npm run audit:responsive 375        # فقط یک اندازه
```

اگر Chromium سیستمی دارید، کافی است مسیرش را بدهید:

```bash
PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium npm run audit:responsive
```

سنجه‌ها در هر صفحه: سرریز افقی (`scrollWidth > clientWidth`)، عناصر بیرون از
ویوپورت، هدف‌های لمسی کوچک‌تر از ۳۲px، خطاهای کنسول و درخواست‌های ۴xx/۵xx.
کد خروج غیرصفر یعنی دست‌کم یک مشکل پیدا شده است.

> در Debianهای بدون `libnss3`، اسکریپت خودش کتابخانه‌های همراه
> `@sparticuz/chromium` (`al2023.tar.br`) را باز می‌کند و در
> `LD_LIBRARY_PATH` می‌گذارد.
