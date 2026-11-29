/** Customers grouped by phone number, and the numbers that may no longer order. */
import { now } from '../db.js';
import { invalid } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { writeLog } from '../lib/log.js';
import { governorate } from '../lib/governorates.js';

const PAGE_SIZE = 30;

export function customerRoutes(router, { db }) {
  const perm = { auth: { permission: 'orders' } };

  router.get('/api/admin/customers', ({ query }) => {
    const search = v.westernDigits(query.get('q') ?? '').trim().toLowerCase();
    const filter = query.get('filter') ?? '';
    const blocked = new Map(db.all('SELECT * FROM blocked_phones').map((b) => [b.phone, b]));
    const customers = new Map();
    for (const o of db.all('SELECT * FROM orders ORDER BY id DESC')) {
      let c = customers.get(o.phone_key);
      if (!c) {
        // Newest first, so the name and area shown are the latest ones used.
        c = { phone: o.phone_key, name: o.customer_name, governorate: o.governorate, lastOrderAt: o.created_at, lastCode: o.code,
          orders: 0, delivered: 0, cancelled: 0, returned: 0, spent: 0, names: new Set() };
        customers.set(o.phone_key, c);
      }
      c.orders += 1;
      c.names.add(o.customer_name.toLowerCase());
      if (o.status === 'delivered') { c.delivered += 1; c.spent += o.total; }
      if (o.status === 'cancelled') c.cancelled += 1;
      if (o.status === 'returned') c.returned += 1;
    }
    // A number can be blocked before it ever ordered.
    for (const b of blocked.values()) {
      if (!customers.has(b.phone)) {
        customers.set(b.phone, { phone: b.phone, name: '', governorate: '', lastOrderAt: null, lastCode: '',
          orders: 0, delivered: 0, cancelled: 0, returned: 0, spent: 0, names: new Set() });
      }
    }
    const list = [...customers.values()]
      .filter((c) => !search || c.phone.includes(search.replace(/^\+?20/, '0')) || [...c.names].some((n) => n.includes(search)))
      .filter((c) => (filter === 'blocked' ? blocked.has(c.phone) : filter === 'repeat' ? c.orders > 1
        : filter === 'returns' ? c.cancelled + c.returned > 0 : true));
    const page = Math.max(Number(query.get('page')) || 1, 1);
    return {
      total: list.length,
      pages: Math.max(Math.ceil(list.length / PAGE_SIZE), 1),
      customers: list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(({ names, spent, ...c }) => {
        const block = blocked.get(c.phone);
        return { ...c, governorate: governorate(c.governorate)?.ar ?? '', spent: spent / 100, blocked: block ? { reason: block.reason, by: block.actor_name, at: block.created_at } : null };
      }),
    };
  }, perm);

  router.post('/api/admin/customers/block', ({ body, user, ip }) => {
    const phone = v.normalizePhone(v.phone(body.phone));
    const reason = v.text(body.reason, { field: 'reason', label: 'السبب', min: 3, max: 200 });
    db.run(`INSERT INTO blocked_phones (phone,reason,actor_name,created_at) VALUES (?,?,?,?)
            ON CONFLICT(phone) DO UPDATE SET reason = excluded.reason, actor_name = excluded.actor_name`,
    phone, reason, user.display_name, now());
    writeLog(db, { user, ip, action: 'customer.block', target: phone, details: reason });
    return { ok: true };
  }, perm);

  router.post('/api/admin/customers/unblock', ({ body, user, ip }) => {
    const phone = v.normalizePhone(body.phone ?? '');
    if (!db.run('DELETE FROM blocked_phones WHERE phone = ?', phone).changes) throw invalid('هذا الرقم غير محظور');
    writeLog(db, { user, ip, action: 'customer.unblock', target: phone });
    return { ok: true };
  }, perm);
}
