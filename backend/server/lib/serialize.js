import { variantsOf } from './inventory.js';
import { governorate } from './governorates.js';

/** Average and number of published reviews per product id. */
export const ratings = (db) => new Map(db.all(
  "SELECT product_id, ROUND(AVG(rating), 1) AS average, COUNT(*) AS count FROM reviews WHERE status = 'approved' GROUP BY product_id")
  .map((r) => [r.product_id, { average: r.average, count: r.count }]));

const pounds = (piasters) => (piasters === null ? null : piasters / 100);
// Shoppers can buy at most 10 per line, so larger quantities are not disclosed per variant.
const PUBLIC_CAP = 10;

export function product(db, row, { admin = false } = {}) {
  const price = pounds(row.price);
  const salePrice = pounds(row.sale_price);
  const data = {
    id: row.id,
    name: { ar: row.name_ar, en: row.name_en },
    description: { ar: row.description_ar, en: row.description_en },
    price,
    salePrice,
    finalPrice: salePrice ?? price,
    discount: salePrice === null ? 0 : Math.round((1 - row.sale_price / row.price) * 100),
    offerLabel: row.offer_label,
    sizes: JSON.parse(row.sizes),
    colors: JSON.parse(row.colors),
    images: JSON.parse(row.images),
    stock: row.stock,
    variants: variantsOf(db, row).map((v) => ({
      color: v.color.name.en, size: v.size, quantity: admin ? v.quantity : Math.min(v.quantity, PUBLIC_CAP),
    })),
    featured: !!row.featured,
    sold: row.sold,
    createdAt: row.created_at,
  };
  if (admin) Object.assign(data, { visible: !!row.visible, updatedAt: row.updated_at });
  return data;
}

export function order(db, row, { masked = false, admin = false } = {}) {
  const items = db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', row.id).map((item) => ({
    productId: item.product_id,
    name: { ar: item.name_ar, en: item.name_en },
    image: item.image,
    size: item.size,
    color: JSON.parse(item.color),
    quantity: item.quantity,
    unitPrice: pounds(item.unit_price),
    lineTotal: pounds(item.unit_price * item.quantity),
  }));
  const history = db.all(`SELECT e.status, e.note, e.created_at, u.display_name FROM order_events e
                          LEFT JOIN users u ON u.id = e.actor_id WHERE e.order_id = ? ORDER BY e.id`, row.id)
    .map((e) => ({
      status: e.status,
      note: e.note,
      createdAt: e.created_at,
      // Staff identities are only ever included for the dashboard.
      ...(admin ? { by: e.display_name ?? 'العميل' } : {}),
    }));
  const confirmer = admin && row.confirmed_by ? db.get('SELECT display_name FROM users WHERE id = ?', row.confirmed_by) : null;
  return {
    code: row.code,
    status: row.status,
    labels: JSON.parse(row.labels),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    paymentMethod: row.payment_method,
    masked,
    customer: masked
      ? {
        name: maskName(row.customer_name),
        phone: `${'•'.repeat(Math.max(row.phone.length - 3, 0))}${row.phone.slice(-3)}`,
        address: '',
        notes: '',
      }
      : { name: row.customer_name, phone: row.phone, address: row.address, notes: row.notes },
    items,
    governorate: masked ? null : governorate(row.governorate),
    subtotal: pounds(row.subtotal),
    discount: pounds(row.discount),
    // The code itself and review state only concern whoever placed the order.
    ...(masked ? {} : {
      couponCode: row.coupon_code,
      reviewed: db.all('SELECT product_id FROM reviews WHERE order_id = ?', row.id).map((r) => r.product_id),
    }),
    ...(admin ? { confirmedAt: row.confirmed_at, confirmedBy: confirmer?.display_name ?? '' } : {}),
    deliveryFee: pounds(row.delivery_fee),
    total: pounds(row.total),
    history,
  };
}

export function maskName(name) {
  const [first, ...rest] = name.split(/\s+/);
  return [first, ...rest.map((part) => `${part[0]}.`)].join(' ');
}

export function ad(row, { admin = false } = {}) {
  const data = {
    id: row.id, title: row.title, description: row.description, label: row.label,
    link: row.link, image: row.image, placement: row.placement, version: row.updated_at,
  };
  if (admin) Object.assign(data, { active: !!row.active, createdAt: row.created_at, updatedAt: row.updated_at });
  return data;
}

/** The only shape of a chat message a customer ever receives: no staff id, name or username. */
export function publicMessage(row) {
  return { id: row.id, sender: row.sender, body: row.body, createdAt: row.created_at };
}
