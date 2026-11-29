import { invalid } from './errors.js';

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export const westernDigits = (value) =>
  String(value).replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));

/** Trimmed string with control characters removed. Newlines are kept only when `multiline`. */
export function text(value, { field, label, min = 0, max = 200, multiline = false } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw invalid(`قيمة غير صالحة: ${label}`, { [field]: 'invalid' });
  let out = value.replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, ' ').trim();
  if (out.length < min) {
    throw invalid(min === 1 ? `${label} مطلوب` : `${label} يجب ألا يقل عن ${min} أحرف`, { [field]: 'short' });
  }
  if (out.length > max) throw invalid(`${label} أطول من المسموح (${max} حرفًا)`, { [field]: 'long' });
  return out;
}

export function integer(value, { field, label, min = 0, max = 1_000_000 } = {}) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(westernDigits(value)) : value;
  if (!Number.isInteger(n) || n < min || n > max) {
    throw invalid(`${label} يجب أن يكون رقمًا صحيحًا بين ${min} و ${max}`, { [field]: 'range' });
  }
  return n;
}

/** Converts a price in pounds to an integer number of piasters. */
export function money(value, { field, label, min = 0, max = 1_000_000 } = {}) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(westernDigits(value)) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) {
    throw invalid(`${label} غير صالح`, { [field]: 'range' });
  }
  return Math.round(n * 100);
}

export function phone(value) {
  const out = westernDigits(text(value, { field: 'phone', label: 'رقم الهاتف', min: 1, max: 30 })).replace(/[\s\-()]/g, '');
  if (!/^\+?\d{10,15}$/.test(out)) throw invalid('رقم الهاتف غير صحيح، مثال: 01012345678', { phone: 'format' });
  return out;
}

/** Allows only internal hash routes and absolute http(s) links (blocks javascript:, data: …). */
export function link(value, { field = 'link', label = 'الرابط' } = {}) {
  const out = text(value, { field, label, max: 300 });
  if (!out || /^#\/[\w\-/?=&.%]*$/.test(out)) return out;
  try {
    const url = new URL(out);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch { /* falls through */ }
  throw invalid(`${label} يجب أن يبدأ بـ https:// أو #/`, { [field]: 'format' });
}

/** Only images the server itself stores may be referenced. */
export function imagePath(value, field = 'image') {
  const out = text(value, { field, label: 'الصورة', max: 200 });
  if (out && !/^\/(uploads|assets\/images\/products)\/[\w-]+\.(png|jpg|webp|gif|svg)$/.test(out)) {
    throw invalid('مسار الصورة غير صالح، ارفع الصورة من جهازك', { [field]: 'format' });
  }
  return out;
}

/** One spelling per Egyptian number, so "+20 101…" and "0101…" count as the same customer. */
export function normalizePhone(value) {
  let digits = westernDigits(value).replace(/\D/g, '').replace(/^00/, '');
  if (digits.length === 12 && digits.startsWith('20')) digits = `0${digits.slice(2)}`;
  return digits;
}
