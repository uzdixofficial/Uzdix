/** Turns what the browser sent into priced lines. Prices, names and stock always come from the database. */
import { HttpError, invalid } from './errors.js';
import * as v from './validate.js';
import { quantityOf } from './inventory.js';

export const PUBLIC_PRODUCTS = 'deleted = 0 AND visible = 1';

export function priceLines(db, items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 30) {
    throw invalid('السلة فارغة أو تحتوي على عدد غير مسموح من المنتجات');
  }
  const wanted = new Map();
  const lines = items.map((item) => {
    const row = db.get(`SELECT * FROM products WHERE id = ? AND ${PUBLIC_PRODUCTS}`,
      v.integer(item?.productId, { field: 'items', label: 'المنتج', min: 1, max: 1e9 }));
    if (!row) throw new HttpError(409, 'unavailable', 'أحد المنتجات لم يعد متاحًا، حدّث السلة');
    const color = JSON.parse(row.colors).find((c) => c.name.en === item.color);
    if (!JSON.parse(row.sizes).includes(item.size) || !color) {
      throw invalid(`المقاس أو اللون غير متاح للمنتج: ${row.name_ar}`);
    }
    const quantity = v.integer(item.quantity, { field: 'items', label: 'الكمية', min: 1, max: 10 });
    const key = `${row.id}|${color.id}|${item.size}`;
    const total = (wanted.get(key) ?? 0) + quantity;
    wanted.set(key, total);
    const available = quantityOf(db, row.id, color.id, item.size);
    if (total > available) {
      const name = `«${row.name_ar}» (${color.name.ar}، ${item.size})`;
      throw new HttpError(409, 'stock', available ? `المتاح من ${name} هو ${available} فقط` : `نفد مخزون ${name}`);
    }
    return { row, color, size: item.size, quantity, unit: row.sale_price ?? row.price };
  });
  return { lines, subtotal: lines.reduce((sum, l) => sum + l.unit * l.quantity, 0) };
}
