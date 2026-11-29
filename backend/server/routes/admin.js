import { ACTIVE_STATUSES, CLOSED_STATUSES, ORDER_STATUSES, SIZES } from '../config.js';
import { restockOrder, uncountSales } from '../lib/orders.js';
import { releaseCoupon } from '../lib/coupons.js';
import { GOVERNORATES, governorate } from '../lib/governorates.js';
import { now } from '../db.js';
import { HttpError, invalid, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import * as view from '../lib/serialize.js';
import { saveImage } from '../lib/uploads.js';
import { writeLog } from '../lib/log.js';
import { moveStock, newColorId, pruneVariants, variantsOf } from '../lib/inventory.js';
import { readSettings } from '../lib/settings.js';

export const STATUS_AR = {
  received: 'تم استلام الطلب',
  preparing: 'قيد التجهيز',
  ready: 'جاهز للاستلام',
  out_for_delivery: 'في الطريق إليك',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
  returned: 'مرتجع',
};

/** `existing` holds the product's current colour ids, which stock records point to. */
function productInput(body, existing = []) {
  const price = v.money(body.price, { field: 'price', label: 'السعر الأصلي', min: 1 });
  const hasSale = body.salePrice !== null && body.salePrice !== '' && body.salePrice !== undefined;
  const salePrice = hasSale ? v.money(body.salePrice, { field: 'salePrice', label: 'سعر الخصم', min: 1 }) : null;
  if (salePrice !== null && salePrice >= price) {
    throw invalid('سعر الخصم يجب أن يكون أقل من السعر الأصلي', { salePrice: 'range' });
  }
  const sizes = SIZES.filter((s) => Array.isArray(body.sizes) && body.sizes.includes(s));
  if (!sizes.length) throw invalid('اختر مقاسًا واحدًا على الأقل', { sizes: 'required' });
  if (!Array.isArray(body.colors) || !body.colors.length || body.colors.length > 12) {
    throw invalid('أضف لونًا واحدًا على الأقل (بحد أقصى 12)', { colors: 'required' });
  }
  const colors = body.colors.map((c) => {
    const hex = v.text(c?.hex, { field: 'colors', label: 'كود اللون', min: 4, max: 7 });
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) throw invalid('كود اللون غير صالح', { colors: 'format' });
    const known = existing.includes(c.id);
    return {
      id: known ? c.id : newColorId(),
      name: {
        ar: v.text(c.name?.ar, { field: 'colors', label: 'اسم اللون بالعربية', min: 1, max: 30 }),
        en: v.text(c.name?.en, { field: 'colors', label: 'اسم اللون بالإنجليزية', min: 1, max: 30 }),
      },
      hex: hex.toLowerCase(),
      image: v.imagePath(c.image, 'colors'),
    };
  });
  if (new Set(colors.map((c) => c.name.en.toLowerCase())).size !== colors.length) {
    throw invalid('أسماء الألوان بالإنجليزية يجب ألا تتكرر', { colors: 'duplicate' });
  }
  if (new Set(colors.map((c) => c.id)).size !== colors.length) throw invalid('بيانات الألوان غير صالحة', { colors: 'duplicate' });
  const images = (Array.isArray(body.images) ? body.images : []).map((i) => v.imagePath(i, 'images')).filter(Boolean).slice(0, 8);
  if (!images.length) throw invalid('ارفع صورة واحدة على الأقل للمنتج', { images: 'required' });

  return {
    name_ar: v.text(body.name?.ar, { field: 'nameAr', label: 'اسم المنتج بالعربية', min: 2, max: 80 }),
    name_en: v.text(body.name?.en, { field: 'nameEn', label: 'اسم المنتج بالإنجليزية', min: 2, max: 80 }),
    description_ar: v.text(body.description?.ar, { field: 'descriptionAr', label: 'الوصف بالعربية', min: 5, max: 800, multiline: true }),
    description_en: v.text(body.description?.en, { field: 'descriptionEn', label: 'الوصف بالإنجليزية', min: 5, max: 800, multiline: true }),
    price,
    sale_price: salePrice,
    offer_label: v.text(body.offerLabel, { field: 'offerLabel', label: 'وسم العرض', max: 30 }),
    sizes: JSON.stringify(sizes),
    colors: JSON.stringify(colors),
    images: JSON.stringify(images),
    featured: body.featured ? 1 : 0,
    visible: body.visible === false ? 0 : 1,
  };
}

function adInput(body) {
  const placement = ['top', 'middle', 'floating'].includes(body.placement) ? body.placement : 'middle';
  return {
    title: v.text(body.title, { field: 'title', label: 'عنوان الإعلان', min: 2, max: 90 }),
    description: v.text(body.description, { field: 'description', label: 'الوصف', max: 260 }),
    label: v.text(body.label, { field: 'label', label: 'الوسم', max: 30 }),
    link: v.link(body.link),
    image: v.imagePath(body.image),
    placement,
    active: body.active ? 1 : 0,
  };
}

function productChanges(before, after) {
  const labels = {
    name_ar: 'الاسم', name_en: 'الاسم (EN)', description_ar: 'الوصف', description_en: 'الوصف (EN)',
    price: 'السعر', sale_price: 'سعر الخصم', offer_label: 'وسم العرض', sizes: 'المقاسات', colors: 'الألوان',
    images: 'الصور', featured: 'مميز', visible: 'الظهور',
  };
  return Object.entries(labels).filter(([key]) => before[key] !== after[key]).map(([key, label]) => {
    if (key === 'price' || key === 'sale_price') {
      const show = (x) => (x === null ? '—' : x / 100);
      return `${label}: ${show(before[key])} ← ${show(after[key])}`;
    }
    return label;
  }).join('، ');
}

const insert = (db, table, data) => {
  const keys = Object.keys(data);
  return db.run(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, ...Object.values(data));
};
const update = (db, table, id, data) =>
  db.run(`UPDATE ${table} SET ${Object.keys(data).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...Object.values(data), id);

/** Dashboard: overview, orders, products, advertisements, uploads and logs. */
export function adminRoutes(router, { db, config }) {
  const can = (permission, extra = {}) => ({ auth: { permission }, ...extra });

  router.get('/api/admin/overview', ({ user }) => {
    const has = (p) => user.permissions.includes(p);
    const out = {};
    if (has('orders')) {
      const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0]));
      for (const row of db.all('SELECT status, COUNT(*) AS n FROM orders GROUP BY status')) counts[row.status] = row.n;
      const money = db.get(`SELECT COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','returned') THEN total ELSE 0 END),0) AS all_total,
        COALESCE(SUM(CASE WHEN status = 'delivered' THEN total ELSE 0 END),0) AS collected FROM orders`);
      out.orders = {
        counts,
        total: Object.values(counts).reduce((a, b) => a + b, 0),
        value: money.all_total / 100,
        collected: money.collected / 100,
        unconfirmed: db.get("SELECT COUNT(*) AS n FROM orders WHERE status = 'received' AND confirmed_at IS NULL").n,
        recent: db.all('SELECT * FROM orders ORDER BY id DESC LIMIT 6').map((r) => ({
          code: r.code, customer: r.customer_name, total: r.total / 100, status: r.status, createdAt: r.created_at,
        })),
      };
    }
    if (has('products')) out.products = { total: db.get('SELECT COUNT(*) AS n FROM products WHERE deleted = 0').n };
    if (has('inventory')) {
      const { lowStockThreshold } = readSettings(db);
      const variants = db.all('SELECT * FROM products WHERE deleted = 0')
        .flatMap((p) => variantsOf(db, p).map((x) => ({ productId: p.id, name: p.name_ar, color: x.color.name.ar, size: x.size, quantity: x.quantity })));
      const attention = variants.filter((x) => x.quantity <= lowStockThreshold).sort((a, b) => a.quantity - b.quantity);
      out.inventory = {
        units: variants.reduce((sum, x) => sum + x.quantity, 0),
        out: attention.filter((x) => x.quantity === 0).length,
        low: attention.filter((x) => x.quantity > 0).length,
        attention: attention.slice(0, 8),
      };
    }
    if (has('support')) {
      out.support = { unread: db.get('SELECT COUNT(*) AS n FROM conversations WHERE staff_unread > 0').n };
    }
    if (has('ads')) out.ads = { active: db.get('SELECT COUNT(*) AS n FROM ads WHERE active = 1').n };
    if (has('reviews')) out.reviews = { pending: db.get("SELECT COUNT(*) AS n FROM reviews WHERE status = 'pending'").n };
    if (has('inventory')) {
      out.inventory.requests = db.get(`SELECT COUNT(*) AS n FROM stock_requests r JOIN products p ON p.id = r.product_id
        WHERE r.contacted_at IS NULL AND p.deleted = 0`).n;
    }
    return out;
  }, { auth: {} });

  // Small and frequent: what is waiting for staff, and the newest order and customer message.
  router.get('/api/admin/alerts', ({ user }) => {
    const has = (p) => user.permissions.includes(p);
    const out = {};
    if (has('orders')) {
      out.orders = db.get(`SELECT COALESCE(MAX(id),0) AS latestId,
        COALESCE(SUM(status = 'received' AND confirmed_at IS NULL),0) AS pending FROM orders`);
    }
    if (has('support')) {
      out.support = {
        unread: db.get('SELECT COUNT(*) AS n FROM conversations WHERE staff_unread > 0').n,
        latestId: db.get("SELECT COALESCE(MAX(id),0) AS n FROM messages WHERE sender = 'customer'").n,
      };
    }
    return out;
  }, { auth: {} });

  // ───── Orders ─────
  router.get('/api/admin/orders', ({ query }) => {
    const status = query.get('status');
    const search = v.westernDigits(query.get('q') ?? '').trim().toLowerCase();
    const from = query.get('from');
    const to = query.get('to');
    const day = (iso) => new Date(iso).toLocaleDateString('en-CA');
    const area = query.get('governorate');
    const rows = db.all('SELECT * FROM orders ORDER BY id DESC')
      .filter((o) => !status || (status === 'unconfirmed' ? o.status === 'received' && !o.confirmed_at : o.status === status))
      .filter((o) => !area || o.governorate === area)
      .filter((o) => !from || day(o.created_at) >= from)
      .filter((o) => !to || day(o.created_at) <= to)
      .filter((o) => !search || [o.code, o.customer_name, o.phone, o.address, o.labels].some((x) => x.toLowerCase().includes(search)));
    return {
      governorates: GOVERNORATES.map(({ code, ar }) => ({ code, ar })),
      total: rows.length,
      orders: rows.slice(0, 300).map((o) => ({
        code: o.code, customer: o.customer_name, phone: o.phone, total: o.total / 100, status: o.status,
        labels: JSON.parse(o.labels), createdAt: o.created_at, confirmed: !!o.confirmed_at,
        governorate: governorate(o.governorate)?.ar ?? '',
        items: db.get('SELECT SUM(quantity) AS n FROM order_items WHERE order_id = ?', o.id).n,
      })),
    };
  }, can('orders'));

  const findOrder = (code) => {
    const row = db.get('SELECT * FROM orders WHERE code = ?', String(code).toUpperCase());
    if (!row) throw notFound('الطلب غير موجود');
    return row;
  };
  const orderDetails = (row) => ({
    order: view.order(db, row, { admin: true }),
    blocked: !!db.get('SELECT 1 FROM blocked_phones WHERE phone = ?', row.phone_key),
    requireConfirmation: readSettings(db).requireConfirmation,
    otherOrders: db.all('SELECT code, total, status, created_at FROM orders WHERE phone_key = ? AND id <> ? ORDER BY id DESC LIMIT 20', row.phone_key, row.id)
      .map((o) => ({ code: o.code, total: o.total / 100, status: o.status, createdAt: o.created_at })),
  });

  router.get('/api/admin/orders/:code', ({ params }) => orderDetails(findOrder(params.code)), can('orders'));

  router.patch('/api/admin/orders/:code', ({ params, body, user, ip }) => db.transaction(() => {
    const row = findOrder(params.code);
    const status = body.status ?? row.status;
    if (!ORDER_STATUSES.includes(status)) throw invalid('حالة الطلب غير معروفة');
    const note = v.text(body.note, { field: 'note', label: 'التحديث', max: 300 });
    let labels = JSON.parse(row.labels);
    if (body.labels !== undefined) {
      if (!Array.isArray(body.labels) || body.labels.length > 6) throw invalid('الحد الأقصى 6 وسوم', { labels: 'range' });
      labels = [...new Set(body.labels.map((l) => v.text(l, { field: 'labels', label: 'الوسم', min: 1, max: 30 })))];
    }
    const time = now();
    const statusChanged = status !== row.status;
    const labelsChanged = JSON.stringify(labels) !== row.labels;
    if (statusChanged) {
      if (CLOSED_STATUSES.includes(row.status)) {
        throw new HttpError(409, 'closed', `الطلب ${STATUS_AR[row.status]} ولا يمكن تغيير حالته`);
      }
      if (CLOSED_STATUSES.includes(status) && note.length < 3) {
        throw invalid('اكتب السبب (يظهر للعميل في صفحة التتبع)', { note: 'required' });
      }
      if (status === 'cancelled' && row.status === 'delivered') {
        throw new HttpError(409, 'delivered', 'الطلب تم تسليمه، سجّله «مرتجع» بدل الإلغاء');
      }
      if (status === 'returned' && !['out_for_delivery', 'delivered'].includes(row.status)) {
        throw new HttpError(409, 'not_shipped', 'المرتجع للطلبات التي خرجت للتوصيل أو تم تسليمها، استخدم «ملغي»');
      }
      if (ACTIVE_STATUSES.indexOf(status) > 0 && !row.confirmed_at && readSettings(db).requireConfirmation) {
        throw new HttpError(409, 'unconfirmed', 'أكّد الطلب مع العميل أولًا');
      }
      if (CLOSED_STATUSES.includes(status)) {
        // Cancelled pieces never left the shop. Returned ones go back unless they came back damaged.
        if (status === 'cancelled') restockOrder(db, row, user, 'order_cancel');
        else if (body.restock !== false) restockOrder(db, row, user, 'customer_return');
        uncountSales(db, row);
        if (status === 'cancelled') releaseCoupon(db, row.coupon_code);
      }
    }
    if (!statusChanged && !labelsChanged && !note) return orderDetails(row);
    db.run('UPDATE orders SET status = ?, labels = ?, updated_at = ? WHERE id = ?', status, JSON.stringify(labels), time, row.id);
    if (statusChanged || note) {
      db.run('INSERT INTO order_events (order_id,status,note,actor_id,created_at) VALUES (?,?,?,?,?)', row.id, status, note, user.id, time);
    }
    if (statusChanged) {
      writeLog(db, { user, ip, action: 'order.status', target: row.code, details: `${STATUS_AR[row.status]} ← ${STATUS_AR[status]}${note ? ` (${note})` : ''}` });
    } else if (note) {
      writeLog(db, { user, ip, action: 'order.note', target: row.code, details: note });
    }
    if (labelsChanged) writeLog(db, { user, ip, action: 'order.labels', target: row.code, details: labels.join('، ') || 'حذف كل الوسوم' });
    return orderDetails(findOrder(row.code));
  }), can('orders'));

  router.post('/api/admin/orders/:code/confirm', ({ params, body, user, ip }) => db.transaction(() => {
    const row = findOrder(params.code);
    if (CLOSED_STATUSES.includes(row.status)) throw new HttpError(409, 'closed', 'الطلب مغلق');
    const confirmed = body.confirmed !== false;
    if (confirmed !== !!row.confirmed_at) {
      db.run('UPDATE orders SET confirmed_at = ?, confirmed_by = ?, updated_at = ? WHERE id = ?',
        confirmed ? now() : null, confirmed ? user.id : null, now(), row.id);
      writeLog(db, { user, ip, action: confirmed ? 'order.confirm' : 'order.unconfirm', target: row.code });
    }
    return orderDetails(findOrder(row.code));
  }), can('orders'));

  // ───── Products ─────
  const findProduct = (id) => {
    const row = db.get('SELECT * FROM products WHERE id = ? AND deleted = 0', Number(id));
    if (!row) throw notFound('المنتج غير موجود');
    return row;
  };

  router.get('/api/admin/products', () => ({
    products: db.all('SELECT * FROM products WHERE deleted = 0 ORDER BY id DESC').map((r) => view.product(db, r, { admin: true })),
  }), can('products'));

  router.post('/api/admin/products', ({ body, user, ip }) => db.transaction(() => {
    const data = productInput(body);
    // Optional opening quantity applied to every colour and size.
    const opening = v.integer(body.initialStock ?? 0, { field: 'initialStock', label: 'الكمية الافتتاحية', min: 0, max: 10000 });
    if (opening > 0 && !user.permissions.includes('inventory')) {
      throw new HttpError(403, 'forbidden', 'ليست لديك صلاحية إضافة مخزون، اترك الكمية الافتتاحية صفرًا');
    }
    const time = now();
    const { lastInsertRowid } = insert(db, 'products', { ...data, created_at: time, updated_at: time });
    const row = findProduct(lastInsertRowid);
    if (opening > 0) {
      for (const { color, size } of variantsOf(db, row)) {
        moveStock(db, { product: row, color, size, change: opening, type: 'initial', note: 'رصيد افتتاحي', user });
      }
    }
    const saved = findProduct(row.id);
    writeLog(db, { user, ip, action: 'product.create', target: data.name_ar, details: `السعر ${data.price / 100}، المخزون ${saved.stock}` });
    return { product: view.product(db, saved, { admin: true }) };
  }), can('products'));

  router.put('/api/admin/products/:id', ({ params, body, user, ip }) => db.transaction(() => {
    const before = findProduct(params.id);
    // Refuse to overwrite another editor's changes. Quantities are managed in the inventory page.
    if (body.updatedAt && body.updatedAt !== before.updated_at) {
      throw invalid('تم تعديل المنتج من شخص آخر، أعد فتحه ثم احفظ');
    }
    const data = productInput(body, JSON.parse(before.colors).map((c) => c.id));
    update(db, 'products', before.id, { ...data, updated_at: now() });
    pruneVariants(db, before, findProduct(before.id), user);
    writeLog(db, { user, ip, action: 'product.update', target: data.name_ar, details: productChanges(before, data) || 'بدون تغييرات' });
    return { product: view.product(db, findProduct(before.id), { admin: true }) };
  }), can('products'));

  router.delete('/api/admin/products/:id', ({ params, user, ip }) => {
    const row = findProduct(params.id);
    // Soft delete: past orders and receipts keep their data.
    db.run('UPDATE products SET deleted = 1, updated_at = ? WHERE id = ?', now(), row.id);
    writeLog(db, { user, ip, action: 'product.delete', target: row.name_ar });
    return { ok: true };
  }, can('products'));

  router.post('/api/admin/uploads', ({ body, user }) => {
    if (!user.permissions.includes('products') && !user.permissions.includes('ads')) {
      throw new HttpError(403, 'forbidden', 'ليست لديك صلاحية لرفع الصور');
    }
    return { url: saveImage(config.uploadDir, body.dataUrl) };
  }, { auth: {}, bodyLimit: 6 * 1024 * 1024 });

  // ───── Advertisements ─────
  const findAd = (id) => {
    const row = db.get('SELECT * FROM ads WHERE id = ?', Number(id));
    if (!row) throw notFound('الإعلان غير موجود');
    return row;
  };

  router.get('/api/admin/ads', () => ({
    ads: db.all('SELECT * FROM ads ORDER BY id DESC').map((r) => view.ad(r, { admin: true })),
  }), can('ads'));

  router.post('/api/admin/ads', ({ body, user, ip }) => {
    const data = adInput(body);
    const time = now();
    const { lastInsertRowid } = insert(db, 'ads', { ...data, created_at: time, updated_at: time });
    writeLog(db, { user, ip, action: 'ad.create', target: data.title, details: data.active ? 'مفعّل' : 'متوقف' });
    return { ad: view.ad(findAd(lastInsertRowid), { admin: true }) };
  }, can('ads'));

  router.put('/api/admin/ads/:id', ({ params, body, user, ip }) => {
    const before = findAd(params.id);
    const data = adInput(body);
    update(db, 'ads', before.id, { ...data, updated_at: now() });
    writeLog(db, { user, ip, action: 'ad.update', target: data.title });
    return { ad: view.ad(findAd(before.id), { admin: true }) };
  }, can('ads'));

  router.patch('/api/admin/ads/:id', ({ params, body, user, ip }) => {
    const row = findAd(params.id);
    const active = body.active ? 1 : 0;
    db.run('UPDATE ads SET active = ?, updated_at = ? WHERE id = ?', active, now(), row.id);
    writeLog(db, { user, ip, action: active ? 'ad.activate' : 'ad.deactivate', target: row.title });
    return { ad: view.ad(findAd(row.id), { admin: true }) };
  }, can('ads'));

  router.delete('/api/admin/ads/:id', ({ params, user, ip }) => {
    const row = findAd(params.id);
    db.run('DELETE FROM ads WHERE id = ?', row.id);
    writeLog(db, { user, ip, action: 'ad.delete', target: row.title });
    return { ok: true };
  }, can('ads'));

  // ───── Logs ─────
  router.get('/api/admin/logs', ({ query, user }) => {
    const founder = user.role === 'founder';
    const search = (query.get('q') ?? '').trim().toLowerCase();
    const type = query.get('type') ?? '';
    const page = Math.max(Number(query.get('page')) || 1, 1);
    const rows = db.all('SELECT * FROM logs ORDER BY id DESC LIMIT 5000')
      .filter((l) => founder || l.category === 'admin')
      .filter((l) => !type || l.action.startsWith(`${type}.`))
      .filter((l) => !search || `${l.actor_name} ${l.action} ${l.target} ${l.details}`.toLowerCase().includes(search));
    return {
      total: rows.length,
      pages: Math.max(Math.ceil(rows.length / 40), 1),
      logs: rows.slice((page - 1) * 40, page * 40).map((l) => ({
        id: l.id, createdAt: l.created_at, actor: l.actor_name, role: l.actor_role,
        action: l.action, target: l.target, details: l.details, ...(founder ? { ip: l.ip } : {}),
      })),
    };
  }, can('logs'));
}
