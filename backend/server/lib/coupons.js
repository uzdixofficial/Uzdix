import { HttpError } from './errors.js';
import { westernDigits } from './validate.js';

export const couponCode = (value) => westernDigits(value ?? '').trim().toUpperCase().slice(0, 40);
export const today = () => new Date().toLocaleDateString('en-CA');

const fail = (code, message, fields) => new HttpError(422, code, message, fields);

/**
 * Checks a discount code against a subtotal (piasters). The phone, when known, enforces "once per customer".
 * Returns the coupon row and the discount in piasters.
 */
export function applyCoupon(db, input, subtotal, phoneKey = '') {
  const row = db.get('SELECT * FROM coupons WHERE code = ?', couponCode(input));
  const date = today();
  if (!row || !row.active || (row.starts_at && date < row.starts_at) || (row.ends_at && date > row.ends_at)
      || (row.max_uses !== null && row.used >= row.max_uses)) {
    throw fail('coupon_invalid', 'كود الخصم غير صحيح أو انتهت صلاحيته');
  }
  if (subtotal < row.min_subtotal) {
    throw fail('coupon_min', `كود الخصم يعمل مع الطلبات من ${row.min_subtotal / 100} ج.م`, { min: row.min_subtotal / 100 });
  }
  if (row.one_per_phone && phoneKey && db.get(
    "SELECT 1 FROM orders WHERE phone_key = ? AND coupon_code = ? AND status <> 'cancelled'", phoneKey, row.code)) {
    throw fail('coupon_used', 'استخدمت كود الخصم ده قبل كده');
  }
  const wanted = row.type === 'percent' ? Math.round((subtotal * row.value) / 100) : row.value;
  return { coupon: row, discount: Math.min(wanted, subtotal) };
}

/** Gives a use back when an order is cancelled or removed before delivery. */
export const releaseCoupon = (db, code) =>
  code && db.run('UPDATE coupons SET used = MAX(used - 1, 0) WHERE code = ?', code);
