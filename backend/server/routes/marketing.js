/** Discount codes. */
import { now } from '../db.js';
import { HttpError, invalid, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { couponCode } from '../lib/coupons.js';
import { writeLog } from '../lib/log.js';

export function marketingRoutes(router, { db }) {
  const perm = { auth: { permission: 'coupons' } };
  const view = (c) => ({
    id: c.id, code: c.code, type: c.type, value: c.type === 'fixed' ? c.value / 100 : c.value,
    minSubtotal: c.min_subtotal / 100, maxUses: c.max_uses, used: c.used, onePerPhone: !!c.one_per_phone,
    startsAt: c.starts_at, endsAt: c.ends_at, active: !!c.active, createdAt: c.created_at,
  });
  const date = (value, field, label) => {
    const out = v.text(value, { field, label, max: 10 });
    if (out && (!/^\d{4}-\d{2}-\d{2}$/.test(out) || Number.isNaN(Date.parse(out)))) throw invalid(`${label} غير صالح`, { [field]: 'format' });
    return out;
  };
  const read = (body) => {
    const code = couponCode(body.code);
    if (!/^[A-Z0-9_-]{3,20}$/.test(code)) throw invalid('الكود من 3 إلى 20 حرفًا إنجليزيًا أو رقمًا', { code: 'format' });
    if (!['percent', 'fixed'].includes(body.type)) throw invalid('اختر نوع الخصم', { type: 'required' });
    const value = body.type === 'percent'
      ? v.integer(body.value, { field: 'value', label: 'نسبة الخصم', min: 1, max: 90 })
      : v.money(body.value, { field: 'value', label: 'قيمة الخصم', min: 1, max: 100000 });
    const empty = (x) => x === '' || x === null || x === undefined;
    const startsAt = date(body.startsAt, 'startsAt', 'تاريخ البداية');
    const endsAt = date(body.endsAt, 'endsAt', 'تاريخ الانتهاء');
    if (startsAt && endsAt && endsAt < startsAt) throw invalid('تاريخ الانتهاء قبل البداية', { endsAt: 'order' });
    return [code, body.type, value,
      empty(body.minSubtotal) ? 0 : v.money(body.minSubtotal, { field: 'minSubtotal', label: 'الحد الأدنى' }),
      empty(body.maxUses) ? null : v.integer(body.maxUses, { field: 'maxUses', label: 'عدد مرات الاستخدام', min: 1 }),
      body.onePerPhone === false ? 0 : 1, startsAt, endsAt, body.active === false ? 0 : 1];
  };
  const find = (id) => {
    const row = db.get('SELECT * FROM coupons WHERE id = ?', Number(id));
    if (!row) throw notFound('كود الخصم غير موجود');
    return row;
  };
  const unique = (code, id = 0) => {
    if (db.get('SELECT 1 FROM coupons WHERE code = ? AND id <> ?', code, id)) {
      throw new HttpError(409, 'duplicate', 'هذا الكود مستخدم من قبل', { code: 'duplicate' });
    }
  };
  const label = (c) => (c.type === 'percent' ? `${c.value}%` : `${c.value / 100} ج.م`);

  router.get('/api/admin/coupons', () => ({ coupons: db.all('SELECT * FROM coupons ORDER BY id DESC').map(view) }), perm);

  router.post('/api/admin/coupons', ({ body, user, ip }) => {
    const data = read(body);
    unique(data[0]);
    const { lastInsertRowid } = db.run(`INSERT INTO coupons
      (code,type,value,min_subtotal,max_uses,one_per_phone,starts_at,ends_at,active,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ...data, now());
    const row = find(lastInsertRowid);
    writeLog(db, { user, ip, action: 'coupon.create', target: row.code, details: label(row) });
    return { coupon: view(row) };
  }, perm);

  router.put('/api/admin/coupons/:id', ({ params, body, user, ip }) => {
    const row = find(params.id);
    const data = read(body);
    unique(data[0], row.id);
    // Orders remember the code they used, so a used code keeps its spelling.
    if (data[0] !== row.code && db.get('SELECT 1 FROM orders WHERE coupon_code = ?', row.code)) {
      throw new HttpError(409, 'used', 'لا يمكن تغيير نص كود استُخدم في طلبات، أنشئ كودًا جديدًا', { code: 'used' });
    }
    db.run(`UPDATE coupons SET code=?,type=?,value=?,min_subtotal=?,max_uses=?,one_per_phone=?,starts_at=?,ends_at=?,active=? WHERE id=?`,
      ...data, row.id);
    const next = find(row.id);
    writeLog(db, { user, ip, action: 'coupon.update', target: next.code, details: `${label(next)}${next.active ? '' : ' (متوقف)'}` });
    return { coupon: view(next) };
  }, perm);

  router.delete('/api/admin/coupons/:id', ({ params, user, ip }) => {
    const row = find(params.id);
    db.run('DELETE FROM coupons WHERE id = ?', row.id);
    writeLog(db, { user, ip, action: 'coupon.delete', target: row.code });
    return { ok: true };
  }, perm);
}
