import { moveStock } from './inventory.js';

/** Puts an order's pieces back on the shelf. A colour or size removed since the order has nowhere to go. */
export function restockOrder(db, row, user, type) {
  for (const item of db.all('SELECT * FROM order_items WHERE order_id = ?', row.id)) {
    const product = db.get('SELECT * FROM products WHERE id = ?', item.product_id);
    const ordered = JSON.parse(item.color);
    const color = product && JSON.parse(product.colors).find((c) => (ordered.id ? c.id === ordered.id : c.name.en === ordered.name.en));
    if (color && JSON.parse(product.sizes).includes(item.size)) {
      moveStock(db, { product, color, size: item.size, change: item.quantity, type, user, orderCode: row.code });
    }
  }
}

/** Removes an order's pieces from the "sold" counters. */
export function uncountSales(db, row) {
  for (const item of db.all('SELECT * FROM order_items WHERE order_id = ?', row.id)) {
    db.run('UPDATE products SET sold = MAX(sold - ?, 0) WHERE id = ?', item.quantity, item.product_id);
  }
}
