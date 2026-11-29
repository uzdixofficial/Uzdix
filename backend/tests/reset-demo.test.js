import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { listBackups } from '../server/lib/backup.js';
import { openDatabase } from '../server/db.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uzdix-reset-'));
after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

const run = (input, dir = dataDir) => spawnSync(process.execPath, ['reset-demo.js'],
  { cwd: root, input, encoding: 'utf8', env: { ...process.env, DATA_DIR: dir }, timeout: 20_000 });
const count = (db, table) => db.get(`SELECT COUNT(*) AS n FROM ${table}`).n;
const open = async () => {
  const app = createApp({ dataDir });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  return app;
};
const close = (app) => new Promise((resolve) => app.server.close(resolve));

test('reset-demo removes nothing without the confirmation word', async () => {
  const app = await open();
  const products = count(app.db, 'products');
  await close(app);
  assert.ok(products > 0);
  for (const input of ['', '\n', 'yes\n', 'امسحه\n']) {
    const result = run(input);
    assert.equal(result.status, 1, `${JSON.stringify(input)} ${result.stderr}`);
  }
  const db = openDatabase({ dataDir, uploadDir: path.join(dataDir, 'uploads') });
  assert.equal(count(db, 'products'), products);
  db.close();
  assert.equal(listBackups({ dataDir }).length, 0);
});

test('reset-demo backs up, empties the store and keeps accounts and settings', async () => {
  fs.writeFileSync(path.join(dataDir, 'uploads', 'trial.png'), 'x');
  const result = run('امسح\n');
  assert.equal(result.status, 0, result.stderr);
  const [backup] = listBackups({ dataDir });
  assert.equal(backup.kind, 'before-reset');
  assert.ok(fs.existsSync(path.join(dataDir, 'backups', backup.name, 'uploads', 'trial.png')));
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'uploads')), []);

  // Starting the server again must not bring the demo data back.
  const app = await open();
  for (const table of ['products', 'inventory', 'orders', 'ads', 'coupons', 'conversations', 'reviews']) {
    assert.equal(count(app.db, table), 0, table);
  }
  assert.equal(count(app.db, 'users'), 1);
  assert.equal(app.founderCredentials, null);
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const catalog = await (await fetch(`${base}/api/products`)).json();
  assert.deepEqual(catalog.products, []);
  assert.equal((await fetch(`${base}/api/settings`)).status, 200);
  await close(app);
});

test('reset-demo refuses a folder that has no database', () => {
  const empty = path.join(dataDir, 'nowhere');
  const result = run('امسح\n', empty);
  assert.equal(result.status, 1);
  assert.ok(!fs.existsSync(empty));
});
