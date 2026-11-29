import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../server/config.js';
import { openDatabase } from '../server/db.js';
import { migrate } from '../server/migrate.js';

test('a version 1 database keeps its stock after the upgrade', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uzdix-migrate-'));
  const config = loadConfig({ dataDir });
  const db = openDatabase(config);
  const colors = [{ name: { ar: 'أسود', en: 'Black' }, hex: '#000000' }, { name: { ar: 'أزرق', en: 'Blue' }, hex: '#0000ff' }];
  db.run(`INSERT INTO products (name_ar,name_en,description_ar,description_en,price,sizes,colors,images,stock,created_at,updated_at)
          VALUES ('هودي','Hoodie','وصف','Text',10000,'["M","L","XL"]',?,'[]',17,'2026-01-01','2026-01-01')`, JSON.stringify(colors));
  db.run(`INSERT INTO users (username,display_name,password_hash,role,permissions,created_at)
          VALUES ('old','Old','x','admin','["orders","products"]','2026-01-01')`);

  migrate(db, config);
  migrate(db, config); // running twice changes nothing

  const product = db.get('SELECT * FROM products');
  assert.equal(product.stock, 17);
  assert.ok(JSON.parse(product.colors).every((c) => /^[0-9a-f]{8}$/.test(c.id)));
  assert.deepEqual(db.all('SELECT quantity FROM inventory ORDER BY quantity DESC').map((r) => r.quantity), [3, 3, 3, 3, 3, 2]);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM stock_movements').n, 6);
  assert.deepEqual(JSON.parse(db.get('SELECT permissions FROM users').permissions), ['orders', 'products', 'inventory']);
  assert.equal(fs.readdirSync(dataDir).filter((f) => f.startsWith('store.backup-v1-')).length, 1);
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('a version 2 database gains the new columns and the new brand', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uzdix-migrate-'));
  const config = loadConfig({ dataDir });
  const db = openDatabase(config);
  // openDatabase alone gives the version 2 tables; the newer columns come from migrate().
  db.run(`INSERT INTO users (username,display_name,password_hash,role,permissions,created_at)
          VALUES ('founder','F','x','founder','[]','2026-01-01')`);
  db.run(`INSERT INTO orders (code,request_id,receipt_key_hash,customer_name,phone,address,subtotal,delivery_fee,total,status,created_at,updated_at)
          VALUES ('YM-OLD12345','r','k','عميل','+20 100 000 0000','عنوان',100,0,100,'received','2026-01-01','2026-01-01')`);
  db.run(`INSERT INTO ads (title,description,label,placement,active,created_at,updated_at)
          VALUES ('جديد Y&M','وصف','','top',1,'2026-01-01','2026-01-01')`);
  db.run("INSERT INTO settings (key,value) VALUES ('contactPhone',?)", JSON.stringify('01X XXXX XXXX'));
  db.exec('PRAGMA user_version = 2');

  migrate(db, config);

  const order = db.get('SELECT * FROM orders');
  assert.equal(order.code, 'YM-OLD12345', 'order ids customers already hold stay the same');
  assert.equal(order.phone_key, '01000000000');
  assert.equal(order.discount, 0);
  assert.equal(db.get('SELECT totp_enabled FROM users').totp_enabled, 0);
  assert.equal(db.get('SELECT title FROM ads').title, 'جديد Uzdix');
  assert.equal(db.get("SELECT value FROM settings WHERE key = 'contactEmail'").value, JSON.stringify('uzdix.official@gmail.com'));
  assert.equal(db.get("SELECT 1 FROM settings WHERE key = 'contactPhone'"), undefined);
  assert.equal(fs.readdirSync(dataDir).filter((f) => f.startsWith('store.backup-v2-')).length, 1);
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});
