// Reading and writing numbers and phone numbers.

/** Turns ٠١٢ and ۰۱۲ into 012, so people can type either kind. */
export function latinDigits(text) {
  return String(text ?? '').replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf));
}

export function parseAmount(text) {
  const digits = latinDigits(text).replace(/\D/g, '').slice(0, 12);
  return digits ? Number(digits) : null;
}

export const grouped = (n) => Math.round(n).toLocaleString('en-US');

/** Short form for lists: dinars stand alone, dollars carry their sign. */
export const money = (n, currency) => (currency === 'USD' ? `$${grouped(n)}` : grouped(n));

/**
 * The number WhatsApp needs: country code, no plus, no leading zero.
 * Iraqi numbers are accepted however people write them: 0770…, 770…, +964…, 00964…, +964 0770….
 */
export function waNumber(raw, country = '964') {
  let d = latinDigits(raw).replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = country + d.slice(1);
  else if (d.length === 10 && d.startsWith('7')) d = country + d;
  if (d.startsWith(`${country}0`)) d = country + d.slice(country.length + 1);
  if (d.startsWith('964')) return /^9647\d{9}$/.test(d) ? d : null;
  return /^[1-9]\d{8,14}$/.test(d) ? d : null;
}
