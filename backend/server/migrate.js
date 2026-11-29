import fs from 'node:fs';
import path from 'node:path';
import { distributeStock, newColorId } from './lib/inventory.js';
import { normalizePhone } from './lib/validate.js';
import { DEFAULT_SETTINGS, writeSettings } from './lib/settings.js';

export const SCHEMA_VERSION = 3;

/** Upgrades an existing database in place. A copy is saved next to it first. */
export function migrate(db, config) {
  const version = db.get('PRAGMA user_version').user_version;
  if (version >= SCHEMA_VERSION) return;

  // A brand new database has no user yet, so there is nothing worth copying.
  if (db.get('SELECT 1 FROM users')) {
    const backup = path.join(config.dataDir, `store.backup-v${version || 1}-${Date.now()}.db`);
    if (!fs.existsSync(backup)) db.exec(`VACUUM INTO '${backup.replaceAll("'", "''")}'`);
  }

  db.transaction(() => {
    if (version < 2) splitStock(db);
    ordersAndSecurity(db);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
}

/** Version 2: stock moved from one number per product to one per colour and size. */
function splitStock(db) {
  for (const product of db.all('SELECT * FROM products')) {
    const colors = JSON.parse(product.colors).map((c) => ({ id: newColorId(), ...c }));
    db.run('UPDATE products SET colors = ?, stock = 0 WHERE id = ?', JSON.stringify(colors), product.id);
    distributeStock(db, product.id, product.stock, 'migration', 'توزيع تلقائي للرصيد القديم، راجعه بالجرد');
  }
  // Admins who already manage products also get the new inventory permission.
  for (const user of db.all("SELECT id, permissions FROM users WHERE role = 'admin'")) {
    const list = JSON.parse(user.permissions);
    if (list.includes('products') && !list.includes('inventory')) {
      db.run('UPDATE users SET permissions = ? WHERE id = ?', JSON.stringify([...list, 'inventory']), user.id);
    }
  }
}

/** Version 3: delivery areas, discounts, order closing, two-step sign-in, and the Uzdix name. */
function ordersAndSecurity(db) {
  const addColumn = (table, name, definition) => {
    if (!db.all(`PRAGMA table_info(${table})`).some((c) => c.name === name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
    }
  };
  addColumn('orders', 'phone_key', "TEXT NOT NULL DEFAULT ''");
  addColumn('orders', 'governorate', "TEXT NOT NULL DEFAULT ''");
  addColumn('orders', 'discount', 'INTEGER NOT NULL DEFAULT 0');
  addColumn('orders', 'coupon_code', "TEXT NOT NULL DEFAULT ''");
  addColumn('orders', 'confirmed_at', 'TEXT');
  addColumn('orders', 'confirmed_by', 'INTEGER');
  addColumn('users', 'totp_secret', "TEXT NOT NULL DEFAULT ''");
  addColumn('users', 'totp_enabled', 'INTEGER NOT NULL DEFAULT 0');
  addColumn('users', 'totp_last_step', 'INTEGER NOT NULL DEFAULT 0');
  addColumn('users', 'recovery_codes', "TEXT NOT NULL DEFAULT '[]'");
  for (const order of db.all("SELECT id, phone FROM orders WHERE phone_key = ''")) {
    db.run('UPDATE orders SET phone_key = ? WHERE id = ?', normalizePhone(order.phone), order.id);
  }
  db.exec('CREATE INDEX IF NOT EXISTS orders_by_phone ON orders(phone_key)');

  const renames = [['Y&M', 'Uzdix'], ['طبعة Y على الصدر', 'طبعة U على الصدر'], ['Y emblem', 'U emblem']];
  const columns = {
    products: ['name_ar', 'name_en', 'description_ar', 'description_en', 'offer_label'],
    ads: ['title', 'description', 'label'],
    order_items: ['name_ar', 'name_en'],
    settings: ['value'],
  };
  for (const [table, names] of Object.entries(columns)) {
    for (const name of names) {
      for (const [from, to] of renames) db.run(`UPDATE ${table} SET ${name} = replace(${name}, ?, ?)`, from, to);
    }
  }
  // The brand's own email and social accounts replace whatever stood in for them before.
  const { contactEmail, instagram, facebook, tiktok } = DEFAULT_SETTINGS;
  writeSettings(db, { contactEmail, instagram, facebook, tiktok });
  db.run("DELETE FROM settings WHERE key = 'contactPhone' AND value = ?", JSON.stringify('01X XXXX XXXX'));
}
