// Sample shops for trying the app. They are rebuilt on every visit and never leave the device.

import { addMonths, dateInMonth, isoDate, monthOf, dayOf } from './dates.js';

// name, type, area, rent, currency, tenant, phone, rent day, months rented, months paid, extra paid, position
const SHOPS = [
  ['أسواق الرحمن', 'market', 'الكرادة', 400000, 'IQD', 'أبو مصطفى', '07700000001', 1, 14, 12, 0, [33.2989, 44.4331]],
  ['صالون الأناقة', 'barber', 'الكرادة', 250000, 'IQD', 'حيدر كريم', '07700000002', 5, 9, 9, 0, [33.3012, 44.4296]],
  ['موبايلات نور', 'phones', 'المنصور', 350000, 'IQD', 'سيف علي', '07700000003', 3, 11, 10, 200000, [33.3147, 44.3535]],
  ['مطعم ديوان', 'restaurant', 'المنصور', 750000, 'IQD', 'رعد جاسم', '07700000004', 1, 20, 23, 0, [33.3129, 44.3581]],
  ['صيدلية الشفاء', 'pharmacy', 'زيونة', 500, 'USD', 'سارة محمد', '07700000005', 10, 7, 7, 0, [33.3262, 44.4569]],
  ['پۆشاکی ڕۆژ', 'clothes', 'الكرادة', 450000, 'IQD', 'شیلان عومەر', '07500000006', 2, 6, 5, 0, [33.2971, 44.4372]],
  ['كافيه شناشيل', 'cafe', 'زيونة', 600000, 'IQD', 'زينب فاضل', '07700000007', 28, 5, 4, 0, [33.3285, 44.4602]],
  ['مجوهرات الماسة', 'gold', 'الكاظمية', 800, 'USD', 'عمار حسين', '07700000008', 1, 18, 18, 0, [33.3793, 44.3402]],
  ['مخبز تنور', 'bakery', 'الكاظمية', 300000, 'IQD', 'ئاراس ئەحمەد', '', 1, 8, 8, 0, null],
  ['محل الزاوية', 'other', 'المنصور', 275000, 'IQD', null],
];

export async function fillDemo(store, language) {
  const today = isoDate();
  const month = monthOf(today);
  const old = ['shop', 'tenancy', 'payment', 'photo', 'setting'].flatMap((type) => [...store.all(type), ...store.all(type, { deleted: true })].map((r) => r.id));
  if (old.length) await store.clear();
  if (!store.meta.get('lang')) await store.setMeta('lang', language);

  const changes = [];
  const add = (type, id, patch) => changes.push({ type, id, patch });
  SHOPS.forEach(([name, type, area, price, currency, tenant, phone, dueDay, months, paid, extra, spot], i) => {
    const shopId = `shop-${i}`;
    add('shop', shopId, { name, type, area, price, currency, createdAt: i + 1, geo: spot ? { lat: spot[0], lng: spot[1] } : undefined });
    if (!tenant) return;
    const firstMonth = addMonths(month, 1 - months);
    const tenancyId = `tenant-${i}`;
    add('tenancy', tenancyId, { shopId, name: tenant, phone: phone || undefined, lang: name.startsWith('پ') ? 'ckb' : 'ar', startDate: dateInMonth(firstMonth, dueDay), dueDay, firstMonth, oldDebt: 0, currency, rents: [{ from: firstMonth, amount: price }] });
    const recorded = Math.min(paid, 4);
    if (paid > recorded) add('payment', `paid-${i}`, { tenancyId, amount: price * (paid - recorded), date: dateInMonth(addMonths(firstMonth, paid - recorded - 1), dueDay), opening: true });
    for (let k = 0; k < recorded; k++) {
      const date = dateInMonth(addMonths(firstMonth, Math.min(paid - recorded + k, months - 1)), dueDay + (k % 3));
      add('payment', `paid-${i}-${k}`, { tenancyId, amount: price, date: date > today ? today : date });
    }
    if (extra) add('payment', `part-${i}`, { tenancyId, amount: extra, date: dayOf(today) > 3 ? dateInMonth(month, 3) : today });
  });
  const left = addMonths(month, -2);
  add('tenancy', 'tenant-left', { shopId: 'shop-9', name: 'وسام عادل', phone: '07700000010', lang: 'ar', startDate: dateInMonth(addMonths(left, -5), 1), dueDay: 1, firstMonth: addMonths(left, -5), endMonth: left, leftOn: dateInMonth(left, 28), oldDebt: 0, currency: 'IQD', rents: [{ from: addMonths(left, -5), amount: 275000 }] });
  add('payment', 'paid-left', { tenancyId: 'tenant-left', amount: 275000 * 5, date: dateInMonth(addMonths(left, -1), 1) });
  add('setting', 'rate', { per100: 142000, date: today });
  await store.save(changes);
}
