// Sample shops for trying the app. They are rebuilt on every visit and never leave the device.

import { addMonths, dateInMonth, isoDate, monthOf, dayOf } from './dates.js';

// type, rent, currency, phone, rent day, months rented, months paid, extra paid, position
const SHOPS = [
  ['market', 400000, 'IQD', '07700000001', 1, 14, 12, 0, [33.2989, 44.4331]],
  ['barber', 250000, 'IQD', '07700000002', 5, 9, 9, 0, [33.3012, 44.4296]],
  ['phones', 350000, 'IQD', '07700000003', 3, 11, 10, 200000, [33.3147, 44.3535]],
  ['restaurant', 750000, 'IQD', '07700000004', 1, 20, 23, 0, [33.3129, 44.3581]],
  ['pharmacy', 500, 'USD', '07700000005', 10, 7, 7, 0, [33.3262, 44.4569]],
  ['clothes', 450000, 'IQD', '07500000006', 2, 6, 5, 0, [33.2971, 44.4372]],
  ['cafe', 600000, 'IQD', '07700000007', 28, 5, 4, 0, [33.3285, 44.4602]],
  ['gold', 800, 'USD', '07700000008', 1, 18, 18, 0, [33.3793, 44.3402]],
  ['bakery', 300000, 'IQD', '', 1, 8, 8, 0, null],
  ['other', 275000, 'IQD'],
];

// The same shops in each language: name, area, tenant. The tenant of the last one has moved out.
const NAMES = {
  ar: [
    ['أسواق الرحمن', 'الكرادة', 'أبو مصطفى'], ['صالون الأناقة', 'الكرادة', 'حيدر كريم'], ['موبايلات نور', 'المنصور', 'سيف علي'],
    ['مطعم ديوان', 'المنصور', 'رعد جاسم'], ['صيدلية الشفاء', 'زيونة', 'سارة محمد'], ['أزياء روز', 'الكرادة', 'شيلان عمر'],
    ['كافيه شناشيل', 'زيونة', 'زينب فاضل'], ['مجوهرات الماسة', 'الكاظمية', 'عمار حسين'], ['مخبز تنور', 'الكاظمية', 'آراس أحمد'],
    ['محل الزاوية', 'المنصور', 'وسام عادل'],
  ],
  ckb: [
    ['مارکێتی ڕەحمان', 'کەڕادە', 'ئەبو مستەفا'], ['سالۆنی جوانی', 'کەڕادە', 'حەیدەر کەریم'], ['مۆبایلی نوور', 'مەنسوور', 'سەیف عەلی'],
    ['چێشتخانەی دیوان', 'مەنسوور', 'ڕەعد جاسم'], ['دەرمانخانەی شیفا', 'زەیوونە', 'سارا محەمەد'], ['پۆشاکی ڕۆژ', 'کەڕادە', 'شێلان عومەر'],
    ['کافێی شەناشیل', 'زەیوونە', 'زەینەب فازل'], ['زێڕینگەری ئەڵماس', 'کازمیە', 'عەممار حوسێن'], ['نانەواخانەی تەنوور', 'کازمیە', 'ئاراس ئەحمەد'],
    ['دوکانی گۆشە', 'مەنسوور', 'ویسام عادل'],
  ],
  en: [
    ['Rahman Market', 'Karrada', 'Abu Mustafa'], ['Elegance Salon', 'Karrada', 'Haider Karim'], ['Noor Mobiles', 'Mansour', 'Saif Ali'],
    ['Diwan Restaurant', 'Mansour', 'Raad Jasim'], ['Shifa Pharmacy', 'Zayouna', 'Sara Mohammed'], ['Rose Fashion', 'Karrada', 'Shilan Omar'],
    ['Shanasheel Café', 'Zayouna', 'Zainab Fadhil'], ['Diamond Jewelry', 'Kadhimiya', 'Ammar Hussein'], ['Tannour Bakery', 'Kadhimiya', 'Aras Ahmed'],
    ['Corner Shop', 'Mansour', 'Wissam Adel'],
  ],
};

// Places the owner rents from others: type, rent, rent day, months rented, months paid.
const PLACES = [['warehouse', 350000, 1, 10, 9], ['land', 200000, 5, 6, 6]];
const RENTED = {
  ar: [['مخزن البضاعة', 'جميلة', 'أبو كرار'], ['أرض الكراج', 'الدورة', 'أم زينب']],
  ckb: [['کۆگای کەلوپەل', 'جەمیلە', 'ئەبو کەڕار'], ['زەوی گەراج', 'دۆرە', 'ئوم زەینەب']],
  en: [['Goods warehouse', 'Jamila', 'Abu Karrar'], ['Garage land', 'Dora', 'Umm Zainab']],
};

export async function fillDemo(store, language) {
  const today = isoDate();
  const month = monthOf(today);
  const old = ['shop', 'tenancy', 'payment', 'photo', 'setting', 'place'].flatMap((type) => [...store.all(type), ...store.all(type, { deleted: true })].map((r) => r.id));
  if (old.length) await store.clear();

  const changes = [];
  const add = (type, id, patch) => changes.push({ type, id, patch });
  SHOPS.forEach(([type, price, currency, phone, dueDay, months, paid, extra, spot], i) => {
    const [name, area, tenant] = NAMES[language][i];
    const shopId = `shop-${i}`;
    add('shop', shopId, { name, type, area, price, currency, createdAt: i + 1, geo: spot ? { lat: spot[0], lng: spot[1] } : undefined });
    if (!months) return;
    const firstMonth = addMonths(month, 1 - months);
    const tenancyId = `tenant-${i}`;
    add('tenancy', tenancyId, { shopId, name: tenant, phone: phone || undefined, lang: language, startDate: dateInMonth(firstMonth, dueDay), dueDay, firstMonth, oldDebt: 0, currency, rents: [{ from: firstMonth, amount: price }] });
    const recorded = Math.min(paid, 4);
    if (paid > recorded) add('payment', `paid-${i}`, { tenancyId, amount: price * (paid - recorded), date: dateInMonth(addMonths(firstMonth, paid - recorded - 1), dueDay), opening: true });
    for (let k = 0; k < recorded; k++) {
      const date = dateInMonth(addMonths(firstMonth, Math.min(paid - recorded + k, months - 1)), dueDay + (k % 3));
      add('payment', `paid-${i}-${k}`, { tenancyId, amount: price, date: date > today ? today : date });
    }
    if (extra) add('payment', `part-${i}`, { tenancyId, amount: extra, date: dayOf(today) > 3 ? dateInMonth(month, 3) : today });
  });
  const left = addMonths(month, -2);
  add('tenancy', 'tenant-9', { shopId: 'shop-9', name: NAMES[language][9][2], phone: '07700000010', lang: language, startDate: dateInMonth(addMonths(left, -5), 1), dueDay: 1, firstMonth: addMonths(left, -5), endMonth: left, leftOn: dateInMonth(left, 28), oldDebt: 0, currency: 'IQD', rents: [{ from: addMonths(left, -5), amount: 275000 }] });
  add('payment', 'paid-left', { tenancyId: 'tenant-9', amount: 275000 * 5, date: dateInMonth(addMonths(left, -1), 1) });
  PLACES.forEach(([type, price, dueDay, months, paid], i) => {
    const [name, area, owner] = RENTED[language][i];
    const firstMonth = addMonths(month, 1 - months);
    add('place', `place-${i}`, { name, area, owner, type, phone: `0770000002${i}`, createdAt: 100 + i, startDate: dateInMonth(firstMonth, dueDay), dueDay, firstMonth, oldDebt: 0, price, currency: 'IQD', rents: [{ from: firstMonth, amount: price }] });
    add('payment', `sent-${i}`, { tenancyId: `place-${i}`, amount: price * paid, date: dateInMonth(addMonths(firstMonth, Math.min(paid, months) - 1), 1) });
  });
  add('setting', 'rate', { per100: 142000, date: today });
  await store.save(changes);
}

/** When the language changes, the samples follow it, except the ones somebody has renamed. */
export async function translateDemo(store, language) {
  const changes = [];
  const follow = (i, type, id, field, column, extra) => {
    const now = store.get(type, id)?.[field];
    const word = NAMES[language][i][column];
    if (now !== word && Object.values(NAMES).some((names) => names[i][column] === now)) changes.push({ type, id, patch: { [field]: word, ...extra } });
  };
  for (const i of SHOPS.keys()) {
    follow(i, 'shop', `shop-${i}`, 'name', 0);
    follow(i, 'shop', `shop-${i}`, 'area', 1);
    follow(i, 'tenancy', `tenant-${i}`, 'name', 2, { lang: language });
  }
  PLACES.forEach((_, i) => ['name', 'area', 'owner'].forEach((field, column) => {
    const now = store.get('place', `place-${i}`)?.[field];
    const word = RENTED[language][i][column];
    if (now !== word && Object.values(RENTED).some((names) => names[i][column] === now)) changes.push({ type: 'place', id: `place-${i}`, patch: { [field]: word } });
  }));
  if (changes.length) await store.save(changes);
}
