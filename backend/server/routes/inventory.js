import { now } from '../db.js';
import { HttpError, invalid, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { writeLog } from '../lib/log.js';
import { moveStock, quantityOf, variantsOf } from '../lib/inventory.js';
import { readSettings } from '../lib/settings.js';
import { PUBLIC_PRODUCTS } from '../lib/cart.js';

const PAGE_SIZE = 40;
const OPERATIONS = { add: 'إضافة', remove: 'خصم', set: 'جرد' };

/** Inventory dashboard: current quantities, restocking, corrections and movement history. */
export function inventoryRoutes(router, { db, limit }) {
  const perm = { auth: { permission: 'inventory' } };

  // A shopper asks to be told when a sold-out colour and size is back. The team contacts them.
  router.post('/api/stock-requests', ({ body, ip }) => {
    limit(`stock-request:${ip}`, 10, 60 * 60_000, 'طلبات كثيرة، حاول لاحقًا');
    const phone = v.normalizePhone(v.phone(body.phone));
    const product = db.get(`SELECT * FROM products WHERE id = ? AND ${PUBLIC_PRODUCTS}`, Number(body.productId));
    const color = product && JSON.parse(product.colors).find((c) => c.name.en === body.color);
    if (!color || !JSON.parse(product.sizes).includes(body.size)) throw notFound('المنتج أو المقاس غير متاح');
    if (quantityOf(db, product.id, color.id, body.size) > 0) throw new HttpError(409, 'available', 'المقاس متاح دلوقتي، حدّث الصفحة');
    // Asking again after being contacted puts the request back on the list.
    db.run(`INSERT INTO stock_requests (product_id,color_id,size,phone,created_at) VALUES (?,?,?,?,?)
            ON CONFLICT(product_id,color_id,size,phone) DO UPDATE SET contacted_at = NULL, created_at = excluded.created_at`,
    product.id, color.id, body.size, phone, now());
    return { ok: true };
  });

  router.get('/api/admin/stock-requests', () => ({
    requests: db.all(`SELECT r.*, p.name_ar, p.colors, p.sizes FROM stock_requests r JOIN products p ON p.id = r.product_id
      WHERE p.deleted = 0 ORDER BY r.contacted_at IS NOT NULL, r.id DESC LIMIT 500`).map((r) => {
      const color = JSON.parse(r.colors).find((c) => c.id === r.color_id);
      return {
        id: r.id, productId: r.product_id, product: r.name_ar, color: color?.name.ar ?? 'لون محذوف', size: r.size,
        phone: r.phone, createdAt: r.created_at, contactedAt: r.contacted_at,
        available: color && JSON.parse(r.sizes).includes(r.size) ? quantityOf(db, r.product_id, r.color_id, r.size) : 0,
      };
    }),
  }), perm);

  router.patch('/api/admin/stock-requests/:id', ({ params, body, user, ip }) => {
    const row = db.get('SELECT * FROM stock_requests WHERE id = ?', Number(params.id));
    if (!row) throw notFound('الطلب غير موجود');
    db.run('UPDATE stock_requests SET contacted_at = ? WHERE id = ?', body.contacted === false ? null : now(), row.id);
    writeLog(db, { user, ip, action: 'stock_request.update', target: row.phone, details: body.contacted === false ? 'إعادة للقائمة' : 'تم التواصل' });
    return { ok: true };
  }, perm);

  router.delete('/api/admin/stock-requests/:id', ({ params, user, ip }) => {
    const row = db.get('SELECT * FROM stock_requests WHERE id = ?', Number(params.id));
    if (!row) throw notFound('الطلب غير موجود');
    db.run('DELETE FROM stock_requests WHERE id = ?', row.id);
    writeLog(db, { user, ip, action: 'stock_request.delete', target: row.phone });
    return { ok: true };
  }, perm);

  router.get('/api/admin/inventory', () => {
    // Units inside orders: `reserved` are not delivered yet, `delivered` reached the customer.
    const ordered = new Map();
    for (const item of db.all(`SELECT i.product_id, i.size, i.color, i.quantity, o.status
                               FROM order_items i JOIN orders o ON o.id = i.order_id`)) {
      const color = JSON.parse(item.color);
      const key = `${item.product_id}|${color.id ?? color.name.en}|${item.size}`;
      const entry = ordered.get(key) ?? { reserved: 0, delivered: 0 };
      if (item.status === 'cancelled' || item.status === 'returned') continue;
      entry[item.status === 'delivered' ? 'delivered' : 'reserved'] += item.quantity;
      ordered.set(key, entry);
    }
    const lastRestock = new Map(db.all(`SELECT product_id, MAX(created_at) AS at FROM stock_movements
                                        WHERE type = 'restock' GROUP BY product_id`).map((r) => [r.product_id, r.at]));

    const products = db.all('SELECT * FROM products WHERE deleted = 0 ORDER BY id DESC').map((row) => {
      const price = (row.sale_price ?? row.price) / 100;
      const variants = variantsOf(db, row).map(({ color, size, quantity }) => {
        // Orders placed before the upgrade refer to the colour by name instead of id.
        const byId = ordered.get(`${row.id}|${color.id}|${size}`);
        const byName = ordered.get(`${row.id}|${color.name.en}|${size}`);
        return {
          colorId: color.id, size, quantity,
          reserved: (byId?.reserved ?? 0) + (byName?.reserved ?? 0),
          delivered: (byId?.delivered ?? 0) + (byName?.delivered ?? 0),
        };
      });
      const sum = (key) => variants.reduce((total, x) => total + x[key], 0);
      return {
        id: row.id,
        name: { ar: row.name_ar, en: row.name_en },
        image: JSON.parse(row.images)[0],
        visible: !!row.visible,
        price,
        sizes: JSON.parse(row.sizes),
        colors: JSON.parse(row.colors).map((c) => ({ id: c.id, name: c.name, hex: c.hex })),
        variants,
        total: sum('quantity'),
        reserved: sum('reserved'),
        delivered: sum('delivered'),
        value: Math.round(sum('quantity') * price * 100) / 100,
        lastRestockAt: lastRestock.get(row.id) ?? null,
      };
    });
    return { threshold: readSettings(db).lowStockThreshold, products };
  }, perm);

  // One request covers a single correction or a whole shipment; it succeeds or fails as a unit.
  router.post('/api/admin/inventory/adjust', ({ body, user, ip }) => db.transaction(() => {
    const product = db.get('SELECT * FROM products WHERE id = ? AND deleted = 0', Number(body.productId));
    if (!product) throw notFound('المنتج غير موجود');
    const operation = body.operation;
    if (!Object.hasOwn(OPERATIONS, operation)) throw invalid('نوع العملية غير معروف');
    const note = v.text(body.note, { field: 'note', label: 'السبب', min: operation === 'add' ? 0 : 3, max: 200 });
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) throw invalid('اكتب كمية لصنف واحد على الأقل');

    const colors = JSON.parse(product.colors);
    const sizes = JSON.parse(product.sizes);
    const seen = new Set();
    const done = [];
    for (const item of body.items) {
      const color = colors.find((c) => c.id === item?.colorId);
      if (!color || !sizes.includes(item.size)) throw invalid('هذا اللون أو المقاس لم يعد موجودًا، حدّث الصفحة');
      const key = `${color.id}|${item.size}`;
      if (seen.has(key)) throw invalid('تم تكرار نفس الصنف');
      seen.add(key);
      const quantity = v.integer(item.quantity, {
        field: 'quantity', label: 'الكمية', min: operation === 'set' ? 0 : 1, max: operation === 'set' ? 100000 : 10000,
      });
      const current = quantityOf(db, product.id, color.id, item.size);
      let change = quantity;
      if (operation === 'remove') change = -quantity;
      if (operation === 'set') {
        // A count must be based on the number the person saw; an order may have changed it since.
        if (item.expected !== current) {
          throw new HttpError(409, 'changed', `تغيّرت الكمية أثناء التعديل (أصبحت ${current})، أعد المحاولة`);
        }
        change = quantity - current;
      }
      if (current + change > 100000) throw invalid('الكمية أكبر من الحد المسموح');
      if (change === 0) continue;
      const { before, balance } = moveStock(db, {
        product, color, size: item.size, change, note, user,
        type: { add: 'restock', remove: 'remove', set: 'correction' }[operation],
      });
      done.push(`${color.name.ar} ${item.size}: ${before} ← ${balance}`);
    }
    if (done.length) {
      writeLog(db, {
        user, ip, action: `inventory.${operation}`, target: product.name_ar,
        details: `${done.join('، ')}${note ? ` (${note})` : ''}`,
      });
    }
    return { changed: done.length, updatedAt: now() };
  }), perm);

  router.get('/api/admin/inventory/movements', ({ query }) => {
    const filters = [];
    const args = [];
    const equals = (column, value) => { if (value) { filters.push(`${column} = ?`); args.push(value); } };
    equals('product_id', Number(query.get('productId')) || null);
    equals('color_id', query.get('colorId'));
    equals('size', query.get('size'));
    equals('type', query.get('type'));
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const total = db.get(`SELECT COUNT(*) AS n FROM stock_movements ${where}`, ...args).n;
    const page = Math.max(Number(query.get('page')) || 1, 1);
    const rows = db.all(`SELECT * FROM stock_movements ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      ...args, PAGE_SIZE, (page - 1) * PAGE_SIZE);
    return {
      total,
      pages: Math.max(Math.ceil(total / PAGE_SIZE), 1),
      movements: rows.map((m) => ({
        id: m.id, createdAt: m.created_at, product: m.product_name, color: m.color_name, size: m.size,
        change: m.change, balance: m.balance, type: m.type, note: m.note, actor: m.actor_name, orderCode: m.order_code,
      })),
    };
  }, perm);
}
