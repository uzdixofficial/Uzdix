/** Sales figures for a date range, worked out from the orders themselves. */
import { invalid } from '../lib/errors.js';
import { governorate } from '../lib/governorates.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 800;
// Dates are grouped by the server's local calendar, the same one the dashboard user reads.
const localDay = (iso) => new Date(iso).toLocaleDateString('en-CA');
const shift = (day, by) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
};

export function salesReport(db, from, to) {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const monthly = days > 62;
  const bucket = (day) => (monthly ? day.slice(0, 7) : day);
  const series = new Map();
  for (let day = from; day <= to; day = shift(day, 1)) {
    if (!series.has(bucket(day))) series.set(bucket(day), { period: bucket(day), orders: 0, sales: 0, collected: 0 });
  }

  const orders = db.all('SELECT * FROM orders ORDER BY id').filter((o) => {
    const day = localDay(o.created_at);
    return day >= from && day <= to;
  });
  const ids = new Set(orders.map((o) => o.id));
  const items = db.all('SELECT * FROM order_items').filter((i) => ids.has(i.order_id));
  const byId = new Map(orders.map((o) => [o.id, o]));
  const valid = (o) => o.status !== 'cancelled' && o.status !== 'returned';

  const totals = { orders: orders.length, validOrders: 0, delivered: 0, cancelled: 0, returned: 0,
    sales: 0, collected: 0, pending: 0, discounts: 0, delivery: 0, units: 0 };
  const areas = new Map();
  const coupons = new Map();
  const add = (map, key, base, change) => {
    const row = map.get(key) ?? { ...base };
    for (const [field, value] of Object.entries(change)) row[field] += value;
    map.set(key, row);
  };

  for (const o of orders) {
    if (o.status === 'cancelled') totals.cancelled += 1;
    if (o.status === 'returned') totals.returned += 1;
    if (o.status === 'delivered') totals.delivered += 1;
    const point = series.get(bucket(localDay(o.created_at)));
    point.orders += 1;
    if (!valid(o)) continue;
    totals.validOrders += 1;
    totals.sales += o.total;
    totals.discounts += o.discount;
    totals.delivery += o.delivery_fee;
    point.sales += o.total;
    if (o.status === 'delivered') { totals.collected += o.total; point.collected += o.total; }
    else totals.pending += o.total;
    add(areas, o.governorate, { name: governorate(o.governorate)?.ar ?? 'غير محددة', orders: 0, sales: 0 }, { orders: 1, sales: o.total });
    if (o.coupon_code) add(coupons, o.coupon_code, { code: o.coupon_code, orders: 0, discount: 0 }, { orders: 1, discount: o.discount });
  }

  const products = new Map();
  const colors = new Map();
  const sizes = new Map();
  for (const item of items) {
    if (!valid(byId.get(item.order_id))) continue;
    const color = JSON.parse(item.color);
    totals.units += item.quantity;
    add(products, item.product_id, { name: item.name_ar, units: 0, sales: 0 }, { units: item.quantity, sales: item.quantity * item.unit_price });
    add(colors, color.name.ar, { name: color.name.ar, hex: color.hex, units: 0 }, { units: item.quantity });
    add(sizes, item.size, { name: item.size, units: 0 }, { units: item.quantity });
  }

  const pounds = (row) => {
    const out = { ...row };
    for (const key of ['sales', 'collected', 'pending', 'discounts', 'discount', 'delivery']) if (key in out) out[key] /= 100;
    return out;
  };
  const top = (map, key, limit = 10) => [...map.values()].sort((a, b) => b[key] - a[key]).slice(0, limit).map(pounds);
  return {
    from, to, monthly,
    totals: { ...pounds(totals), average: totals.validOrders ? Math.round(totals.sales / totals.validOrders) / 100 : 0 },
    series: [...series.values()].map(pounds),
    products: top(products, 'units'),
    colors: top(colors, 'units', 8),
    sizes: top(sizes, 'units', 7),
    governorates: top(areas, 'orders', 27),
    coupons: top(coupons, 'orders', 20),
  };
}

export function reportRoutes(router, { db }) {
  router.get('/api/admin/reports', ({ query }) => {
    const today = localDay(new Date().toISOString());
    const to = query.get('to') || today;
    const from = query.get('from') || shift(to, -29);
    if (![from, to].every((d) => DAY.test(d) && !Number.isNaN(Date.parse(d))) || from > to) throw invalid('الفترة غير صحيحة');
    if (Date.parse(to) - Date.parse(from) > MAX_DAYS * 86_400_000) throw invalid('أقصى فترة للتقرير حوالي سنتين');
    return salesReport(db, from, to);
  }, { auth: { permission: 'reports' } });
}
