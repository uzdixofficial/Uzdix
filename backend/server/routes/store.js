import { now } from '../db.js';
import { HttpError, invalid, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import * as view from '../lib/serialize.js';
import { orderCode, randomToken, sha256, safeEqual } from '../lib/security.js';
import { publicSettings, readSettings } from '../lib/settings.js';
import { moveStock } from '../lib/inventory.js';
import { PUBLIC_PRODUCTS, priceLines } from '../lib/cart.js';
import { applyCoupon, couponCode } from '../lib/coupons.js';
import { shippingTable } from '../lib/governorates.js';

/** Public catalogue, advertisements, checkout and order tracking. */
export function storeRoutes(router, { db, limit, notify }) {
  router.get('/api/settings', () => publicSettings(db));

  router.get('/api/products', () => {
    const ratings = view.ratings(db);
    return {
      products: db.all(`SELECT * FROM products WHERE ${PUBLIC_PRODUCTS} ORDER BY id DESC`)
        .map((r) => ({ ...view.product(db, r), rating: ratings.get(r.id) ?? null })),
    };
  });

  router.get('/api/ads', () => ({
    ads: db.all('SELECT * FROM ads WHERE active = 1 ORDER BY id DESC').map((r) => view.ad(r)),
  }));

  // Previews a discount code against the current cart. Limited so codes cannot be guessed in bulk.
  router.post('/api/coupons/check', ({ body, ip }) => {
    limit(`coupon:${ip}`, 20, 10 * 60_000, 'محاولات كثيرة لكود الخصم، انتظر قليلًا');
    const { subtotal } = priceLines(db, body.items);
    const { coupon, discount } = applyCoupon(db, body.code, subtotal);
    return { code: coupon.code, discount: discount / 100 };
  });

  router.post('/api/orders', ({ body, ip }) => {
    limit(`order:${ip}`, 10, 10 * 60_000, 'عدد كبير من الطلبات، انتظر قليلًا ثم حاول مرة أخرى');
    const customer = body.customer ?? {};
    const data = {
      name: v.text(customer.name, { field: 'name', label: 'الاسم الكامل', min: 3, max: 80 }),
      phone: v.phone(customer.phone),
      governorate: v.text(customer.governorate, { field: 'governorate', label: 'المحافظة', max: 30 }),
      address: v.text(customer.address, { field: 'address', label: 'العنوان', min: 10, max: 300, multiline: true }),
      notes: v.text(customer.notes, { field: 'notes', label: 'الملاحظات', max: 500, multiline: true }),
    };
    const phoneKey = v.normalizePhone(data.phone);
    const requestId = v.text(body.requestId, { field: 'requestId', label: 'معرّف الطلب', min: 16, max: 80 });
    const receiptKey = randomToken(18);
    let alert = '';

    const result = db.transaction(() => {
      // A repeated submission of the same checkout must not create a second order.
      const existing = db.get('SELECT * FROM orders WHERE request_id = ?', requestId);
      if (existing) {
        if (!safeEqual(existing.phone, data.phone)) throw new HttpError(409, 'duplicate', 'تم إرسال هذا الطلب من قبل');
        db.run('UPDATE orders SET receipt_key_hash = ? WHERE id = ?', sha256(receiptKey), existing.id);
        return { order: view.order(db, existing), receiptKey };
      }

      if (db.get('SELECT 1 FROM blocked_phones WHERE phone = ?', phoneKey)) {
        throw new HttpError(403, 'blocked', 'تعذّر إتمام الطلب بهذا الرقم، تواصل مع خدمة العملاء');
      }
      const settings = readSettings(db);
      const area = shippingTable(settings).find((g) => g.code === data.governorate && g.enabled);
      if (!area) throw invalid('اختر محافظة متاحة للتوصيل', { governorate: 'required' });

      const { lines, subtotal } = priceLines(db, body.items);
      const applied = couponCode(body.coupon) ? applyCoupon(db, body.coupon, subtotal, phoneKey) : null;
      const discount = applied?.discount ?? 0;
      const free = settings.freeDeliveryFrom > 0 && subtotal >= settings.freeDeliveryFrom * 100;
      const delivery = free ? 0 : Math.round(area.fee * 100);
      const total = subtotal - discount + delivery;

      let code = orderCode();
      while (db.get('SELECT 1 FROM orders WHERE code = ?', code)) code = orderCode();
      const time = now();
      const { lastInsertRowid: id } = db.run(
        `INSERT INTO orders (code,request_id,receipt_key_hash,customer_name,phone,phone_key,governorate,address,notes,
                             subtotal,discount,coupon_code,delivery_fee,total,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        code, requestId, sha256(receiptKey), data.name, data.phone, phoneKey, data.governorate, data.address, data.notes,
        subtotal, discount, applied?.coupon.code ?? '', delivery, total, time, time);
      if (applied) db.run('UPDATE coupons SET used = used + 1 WHERE id = ?', applied.coupon.id);
      for (const line of lines) {
        db.run(`INSERT INTO order_items (order_id,product_id,name_ar,name_en,image,size,color,quantity,unit_price)
                VALUES (?,?,?,?,?,?,?,?,?)`,
        id, line.row.id, line.row.name_ar, line.row.name_en, line.color.image || JSON.parse(line.row.images)[0],
        line.size, JSON.stringify({ id: line.color.id, name: line.color.name, hex: line.color.hex }), line.quantity, line.unit);
        moveStock(db, {
          product: line.row, color: line.color, size: line.size, change: -line.quantity,
          type: 'order', actor: 'طلب من المتجر', orderCode: code,
        });
        db.run('UPDATE products SET sold = sold + ? WHERE id = ?', line.quantity, line.row.id);
      }
      db.run('INSERT INTO order_events (order_id,status,note,created_at) VALUES (?,?,?,?)', id, 'received', '', time);
      // No phone or address in the alert: they stay behind the dashboard sign-in.
      alert = `🛍️ طلب جديد ${code}\nالقطع: ${lines.reduce((n, l) => n + l.quantity, 0)}\nالإجمالي: ${total / 100} ج.م\nالمحافظة: ${area.ar}`;
      return { order: view.order(db, db.get('SELECT * FROM orders WHERE id = ?', id)), receiptKey };
    });
    if (alert) notify(alert);
    return result;
  });

  // Anyone with the order ID can follow its status. Phone and address are hidden
  // unless the request also carries the private receipt key issued at checkout.
  router.get('/api/orders/:code', ({ params, req, ip }) => {
    limit(`track:${ip}`, 90, 60_000, 'محاولات كثيرة، انتظر دقيقة ثم حاول مرة أخرى');
    const code = v.westernDigits(decodeURIComponentSafe(params.code)).trim().toUpperCase();
    const row = db.get('SELECT * FROM orders WHERE code = ?', code);
    if (!row) throw notFound('لا يوجد طلب بهذا الرقم، تأكد من كتابته كما ظهر في الإيصال');
    const key = req.headers['x-receipt-key'];
    const owner = !!key && safeEqual(sha256(String(key)), row.receipt_key_hash);
    return { order: view.order(db, row, { masked: !owner }) };
  });
}

function decodeURIComponentSafe(value) {
  try { return decodeURIComponent(value); } catch { return ''; }
}
