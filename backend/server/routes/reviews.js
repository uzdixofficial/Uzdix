import { now } from '../db.js';
import { HttpError, invalid, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { maskName } from '../lib/serialize.js';
import { safeEqual, sha256 } from '../lib/security.js';
import { writeLog } from '../lib/log.js';

const STATUS_ACTIONS = { approved: 'نشر', hidden: 'إخفاء', pending: 'إعادة للمراجعة' };

/** Reviews come only from customers whose order was delivered, and appear after the team approves them. */
export function reviewRoutes(router, { db, limit, notify }) {
  router.get('/api/products/:id/reviews', ({ params }) => {
    const rows = db.all(`SELECT r.* FROM reviews r JOIN products p ON p.id = r.product_id
      WHERE r.product_id = ? AND r.status = 'approved' AND p.deleted = 0 AND p.visible = 1 ORDER BY r.id DESC LIMIT 100`,
    Number(params.id));
    return {
      reviews: rows.map((r) => ({ id: r.id, rating: r.rating, body: r.body, author: r.author, reply: r.reply, createdAt: r.created_at })),
    };
  });

  router.post('/api/reviews', ({ body, ip }) => {
    limit(`review:${ip}`, 15, 60 * 60_000, 'محاولات كثيرة، حاول لاحقًا');
    const code = v.westernDigits(v.text(body.code, { field: 'code', label: 'رقم الطلب', min: 1, max: 20 })).toUpperCase();
    const rating = v.integer(body.rating, { field: 'rating', label: 'التقييم', min: 1, max: 5 });
    const text = v.text(body.body, { field: 'body', label: 'رأيك', max: 800, multiline: true });
    const result = db.transaction(() => {
      const order = db.get('SELECT * FROM orders WHERE code = ?', code);
      // The private receipt key, or the phone number on the order, shows the writer placed it.
      const owns = order && ((body.receiptKey && safeEqual(sha256(String(body.receiptKey)), order.receipt_key_hash))
        || (body.phone && v.normalizePhone(body.phone) === order.phone_key));
      if (!owns) throw new HttpError(403, 'not_yours', 'رقم الطلب أو رقم الهاتف غير مطابق', { phone: 'mismatch' });
      if (order.status !== 'delivered') throw new HttpError(409, 'not_delivered', 'تقدر تقيّم المنتج بعد استلام الطلب');
      const item = db.get('SELECT * FROM order_items WHERE order_id = ? AND product_id = ?', order.id, Number(body.productId));
      if (!item) throw invalid('هذا المنتج ليس ضمن الطلب');
      if (db.get('SELECT 1 FROM reviews WHERE order_id = ? AND product_id = ?', order.id, item.product_id)) {
        throw new HttpError(409, 'reviewed', 'قيّمت هذا المنتج من قبل');
      }
      db.run('INSERT INTO reviews (product_id,order_id,rating,body,author,created_at) VALUES (?,?,?,?,?,?)',
        item.product_id, order.id, rating, text, maskName(order.customer_name), now());
      return { name: item.name_ar };
    });
    notify(`⭐ تقييم جديد (${rating}/5) على «${result.name}» في انتظار المراجعة`);
    return { ok: true };
  });

  // ───── Staff side ─────
  const perm = { auth: { permission: 'reviews' } };
  const find = (id) => {
    const row = db.get('SELECT * FROM reviews WHERE id = ?', Number(id));
    if (!row) throw notFound('التقييم غير موجود');
    return row;
  };

  router.get('/api/admin/reviews', ({ query }) => {
    const status = query.get('status') ?? '';
    const rows = db.all(`SELECT r.*, o.code AS order_code, p.name_ar AS product FROM reviews r
      JOIN orders o ON o.id = r.order_id LEFT JOIN products p ON p.id = r.product_id ORDER BY r.id DESC LIMIT 500`);
    return {
      pending: rows.filter((r) => r.status === 'pending').length,
      reviews: rows.filter((r) => !status || r.status === status).map((r) => ({
        id: r.id, productId: r.product_id, product: r.product ?? '', orderCode: r.order_code, author: r.author,
        rating: r.rating, body: r.body, status: r.status, reply: r.reply, createdAt: r.created_at,
      })),
    };
  }, perm);

  router.patch('/api/admin/reviews/:id', ({ params, body, user, ip }) => {
    const row = find(params.id);
    // Staff can publish, hide or answer a review, never rewrite what the customer said.
    const status = body.status ?? row.status;
    if (!Object.hasOwn(STATUS_ACTIONS, status)) throw invalid('حالة غير معروفة');
    const reply = body.reply === undefined ? row.reply : v.text(body.reply, { field: 'reply', label: 'الرد', max: 600, multiline: true });
    db.run('UPDATE reviews SET status = ?, reply = ? WHERE id = ?', status, reply, row.id);
    const done = [status !== row.status && STATUS_ACTIONS[status], reply !== row.reply && 'رد المتجر'].filter(Boolean);
    if (done.length) writeLog(db, { user, ip, action: 'review.update', target: `تقييم #${row.id}`, details: done.join('، ') });
    return { ok: true };
  }, perm);
}
