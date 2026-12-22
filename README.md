# WrtMax Firmware — Dongwon KT DW02-412H

ImmortalWrt 24.10 + Argon + صفحة Quick Setup، لنسختي الفلاش **64M** و **128M**.

## هيكل المستودع
```
.github/workflows/build-wrtmax.yml   البناء على GitHub Actions
configs/                             common.config + 64m.config + 128m.config
branding/logo.png                    شعارك
scripts/brand.py                     يستبدل شعارات وأيقونات Argon ويكتب البانر
files/etc/uci-defaults/99-wrtmax-*   الشبكة / الجدار الناري / الهوية / الواي فاي
files/etc/init.d/wrtmax-wifi         يطبق إعدادات الواي فاي بعد ظهور الراديو
files/usr/libexec/wrtmax/wifi-setup
files/lib/upgrade/keep.d/wrtmax      يمنع إعادة ضبط إعداداتك بعد الترقية
package/luci-app-quicksetup/         صفحة Quick Setup (JS + RPC + menu + ACL + Makefile)
```

## 1) الشعار
شعارك موجود مسبقاً في `branding/logo.png`. لتغييره استبدل الملف بنفس الاسم (يفضل PNG مربع بخلفية شفافة).
ولاستخدام SVG: احذف `logo.png` وضع `branding/logo.svg`.

## 2) الرفع والبناء
1. أنشئ مستودعاً جديداً في GitHub.
2. فك الضغط وارفع **محتويات** مجلد `WrtMax-DW02-412H` إلى جذر المستودع.
   - مجلد `.github` مخفي في بعض الأنظمة وقد لا يُرفع بالسحب والإفلات. الأضمن:
     ```sh
     cd WrtMax-DW02-412H
     git init && git add -A && git commit -m "WrtMax" && git branch -M main
     git remote add origin https://github.com/USER/REPO.git && git push -u origin main
     ```
   - أو من الموقع: Add file ← Create new file باسم `.github/workflows/build-wrtmax.yml` والصق محتواه.
3. تبويب **Actions** ← **Build WrtMax (DW02-412H)** ← **Run workflow** واختر 64m أو 128m أو both.
4. بعد انتهاء البناء (عدة ساعات غالباً) نزّل الـ Artifact، وفيه `*-squashfs-factory.img` و `*-squashfs-sysupgrade.bin`.

> ملف factory لهذا الجهاز امتداده `.img` وليس `.bin` (هكذا يعرّفه المصدر).

## 3) التثبيت
**تأكد من حجم فلاش جهازك (64M أو 128M) قبل الكتابة.**

- من OpenWrt/ImmortalWrt موجود: System ← Flash ← ارفع `sysupgrade.bin`.
- من برنامج المصنع (يحتاج كيبل UART بمستوى 3.3V، ‏115200): أوقف الإقلاع في U-Boot، ثم:
  ```
  tftpboot 0x81000000 <image>-factory.img
  nand erase 0x1000000
  nand write 0x81000000 0x1000000 ${filesize}
  setenv bootpart 2
  saveenv
  ```
  هذه الخطوات من رسالة إضافة الجهاز إلى OpenWrt. احتفظ بنسخة احتياطية من قسم `art` (معايرة الواي فاي).

## 4) بعد أول إقلاع
- ضع جهازك على IP ثابت مثل `192.168.1.10/24` (الراوتر لا يوزع DHCP).
- افتح `http://192.168.1.20`. الواي فاي قد يتأخر دقيقة أو دقيقتين في أول إقلاع.
- **عيّن كلمة مرور فوراً** (System ← Administration): الشبكتان مفتوحتان ولا توجد كلمة مرور للوحة.

## ملاحظات تقنية
- **دمج WAN:** السويتش منافذه 1 (WAN) و 2–5 (LAN) و 0 للمعالج. تم تعطيل وضع VLAN في السويتش فتصبح المنافذ الخمسة شبكة واحدة على `eth0`، وتمر الإطارات الموسومة (Tagged) لكي تعمل ميزة Add VLAN.
- **ترتيب الراديو:** السكربت يحدد 2.4G و 5G حسب `band` وليس حسب اسم `radio0/radio1`.
- **TX Power:** يُترك فارغاً = أقصى قدرة يسمح بها بلد CA.
- **Save في قسم VLAN:** يكتب الإعدادات (commit) دون إعادة تحميل الشبكة.
- **Save & Apply:** إن لم يصل المتصفح للراوتر خلال 60 ثانية تُسترجع الإعدادات السابقة. **Apply unchecked** يطبق دون استرجاع.
- بعد Add VLAN ينتقل الواي فاي إلى الـ VLAN، والإدارة تكون من منفذ سلكي (غير موسوم).
- **حذف VLAN:** من Network ← Wireless أعد الشبكة إلى `lan`، ثم احذف الواجهة `VLAN<ID>` وجهازي `Pro<ID>` و `br-lan.<ID>`.
- **وضع Client:** الصفحة لا تضبط كلمة مرور الشبكة البعيدة؛ اضبطها من Network ← Wireless.

## المنافذ
المنفذ 80 فقط مفتوح. SSH معطل.
- تفعيل HTTPS: من Services ← uHTTPd أضف `0.0.0.0:443` إلى HTTPS listeners، أو:
  `uci add_list uhttpd.main.listen_https='0.0.0.0:443'; uci commit uhttpd; /etc/init.d/uhttpd restart`
- تفعيل SSH: فعّل خدمة dropbear من System ← Startup بعد ضبط `dropbear.@dropbear[0].enable=1`، وأضف قاعدة جدار ناري للمنفذ 22.
- تفعيل DHCP لاحقاً يحتاج أيضاً قاعدة جدار ناري لمنفذ UDP 67.
