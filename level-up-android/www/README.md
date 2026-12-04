# LEVEL UP — اپلیکیشن شخصی مدیریت رشد فردی (PWA)

فارسی، RTL، تاریخ شمسی+میلادی، آفلاین، قابل نصب. بدون وابستگی و بدون نیاز به بیلد.

## ساختار
- `index.html`، `manifest.webmanifest`، `sw.js`
- `css/app.css`
- `js/jalali.js` تبدیل تاریخ · `js/store.js` ذخیره‌سازی · `js/logic.js` محاسبات/گزارش/آمار · `js/ui.js` اجزای رابط/نمودار · `js/app.js` صفحه‌ها
- `icons/` آیکون‌ها · `fonts/` فونت اختیاری · `docs/` راهنماها

## اجرای محلی
`python3 -m http.server 8000` سپس `http://localhost:8000` (localhost برای Service Worker مجاز است).
