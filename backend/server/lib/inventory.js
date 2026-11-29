/**
 * Stock is tracked per variant (product + colour + size). Every change goes through `moveStock`,
 * which records it in `stock_movements` and keeps `products.stock` equal to the sum of the variants.
 */
import crypto from 'node:crypto';
import { now } from '../db.js';
import { HttpError } from './errors.js';

export const newColorId = () => crypto.randomBytes(4).toString('hex');

export const quantityOf = (db, productId, colorId, size) =>
  db.get('SELECT quantity FROM inventory WHERE product_id = ? AND color_id = ? AND size = ?', productId, colorId, size)?.quantity ?? 0;

/** Every colour × size the product is sold in, with the available quantity. */
export function variantsOf(db, product) {
  const rows = db.all('SELECT color_id, size, quantity FROM inventory WHERE product_id = ?', product.id);
  const stored = new Map(rows.map((r) => [`${r.color_id}|${r.size}`, r.quantity]));
  const sizes = JSON.parse(product.sizes);
  return JSON.parse(product.colors).flatMap((color) =>
    sizes.map((size) => ({ color, size, quantity: stored.get(`${color.id}|${size}`) ?? 0 })));
}

const syncTotal = (db, productId) => db.run(
  'UPDATE products SET stock = (SELECT COALESCE(SUM(quantity),0) FROM inventory WHERE product_id = ?) WHERE id = ?',
  productId, productId);

/** Adds `change` (positive or negative) to one variant. Call inside a transaction. */
export function moveStock(db, { product, color, size, change, type, note = '', user = null, actor, orderCode = '' }) {
  const before = quantityOf(db, product.id, color.id, size);
  const balance = before + change;
  if (balance < 0) {
    throw new HttpError(409, 'stock', `الكمية المتاحة من «${product.name_ar}» (${color.name.ar}، ${size}) هي ${before} فقط`);
  }
  db.run(`INSERT INTO inventory (product_id,color_id,size,quantity) VALUES (?,?,?,?)
          ON CONFLICT(product_id,color_id,size) DO UPDATE SET quantity = excluded.quantity`,
  product.id, color.id, size, balance);
  db.run(`INSERT INTO stock_movements (created_at,product_id,product_name,color_id,color_name,size,change,balance,type,note,actor_id,actor_name,order_code)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  now(), product.id, product.name_ar, color.id, color.name.ar, size, change, balance, type, note,
  user?.id ?? null, actor ?? user?.display_name ?? 'النظام', orderCode);
  syncTotal(db, product.id);
  return { before, balance };
}

/** After a product edit: clears the stock of colours or sizes that were removed, keeping a record. */
export function pruneVariants(db, before, after, user) {
  const colors = new Set(JSON.parse(after.colors).map((c) => c.id));
  const sizes = new Set(JSON.parse(after.sizes));
  const oldColors = new Map(JSON.parse(before.colors).map((c) => [c.id, c]));
  for (const row of db.all('SELECT * FROM inventory WHERE product_id = ?', before.id)) {
    if (colors.has(row.color_id) && sizes.has(row.size)) continue;
    if (row.quantity > 0) {
      moveStock(db, {
        product: before, color: oldColors.get(row.color_id) ?? { id: row.color_id, name: { ar: '—' } }, size: row.size,
        change: -row.quantity, type: 'variant_removed', note: 'حذف اللون أو المقاس من المنتج', user,
      });
    }
    db.run('DELETE FROM inventory WHERE product_id = ? AND color_id = ? AND size = ?', before.id, row.color_id, row.size);
  }
  syncTotal(db, before.id);
}

/** Spreads a single total evenly over all variants (demo data and upgrades from version 1). */
export function distributeStock(db, productId, total, type, note) {
  const product = db.get('SELECT * FROM products WHERE id = ?', productId);
  const variants = variantsOf(db, product);
  const base = Math.floor(total / variants.length);
  let extra = total % variants.length;
  for (const { color, size } of variants) {
    const change = base + (extra-- > 0 ? 1 : 0);
    if (change > 0) moveStock(db, { product, color, size, change, type, note });
  }
  syncTotal(db, productId);
}
