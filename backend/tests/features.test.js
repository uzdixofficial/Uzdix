import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { codeAt, base32Encode, stepAt } from '../server/lib/totp.js';
import { listBackups } from '../server/lib/backup.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uzdix-features-'));
const sent = [];
let app; let base; let telegram; let founder; let staff;

before(async () => {
  // Stands in for Telegram so nothing leaves the machine.
  telegram = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const bad = req.url.includes('999999');
      if (!bad) sent.push({ url: req.url, ...JSON.parse(body) });
      res.writeHead(bad ? 401 : 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(bad ? { ok: false, description: 'Unauthorized' } : { ok: true }));
    });
  });
  await new Promise((resolve) => telegram.listen(0, '127.0.0.1', resolve));
  app = createApp({ dataDir, apiLimit: 100_000, telegramApi: `http://127.0.0.1:${telegram.address().port}` });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${app.server.address().port}`;

  founder = await signIn('founder', app.founderCredentials.password);
  founder = await newPassword(founder, app.founderCredentials.password, 'Founder-pass-2026');
  await ok('/api/founder/admins', { method: 'POST', as: founder, body: { username: 'omar', displayName: 'عمر', password: 'Temp-pass-1234', permissions: ['orders'] } });
  staff = await newPassword(await signIn('omar', 'Temp-pass-1234'), 'Temp-pass-1234', 'Omar-pass-2026');
});
after(() => {
  for (const server of [app.server, telegram]) { server.closeAllConnections(); server.close(); }
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function call(url, { method = 'GET', body, headers = {}, as } = {}) {
  const response = await fetch(base + url, {
    method,
    redirect: 'manual',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(as ? { Cookie: as.cookie, 'X-CSRF-Token': as.csrf } : {}),
      ...headers,
    },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, data, headers: response.headers };
}
async function ok(url, options) {
  const r = await call(url, options);
  assert.equal(r.status, 200, `${url} → ${JSON.stringify(r.data)}`);
  return r.data;
}
const session = (r) => ({ cookie: r.headers.get('set-cookie').split(';')[0], csrf: r.data.csrfToken });
async function signIn(username, password, otp) {
  const r = await call('/api/auth/login', { method: 'POST', body: { username, password, otp } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return session(r);
}
async function newPassword(as, current, next) {
  const r = await call('/api/auth/password', { method: 'POST', as, body: { current, next } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return session(r);
}

const products = async () => (await ok('/api/products')).products;
const pick = async (min = 6) => {
  for (const product of await products()) {
    const variant = product.variants.find((x) => x.quantity >= min);
    if (variant) return { product, variant };
  }
  throw new Error('no stocked product');
};
const stockOf = (id) => app.db.get('SELECT stock FROM products WHERE id = ?', id).stock;
const soldOf = (id) => app.db.get('SELECT sold FROM products WHERE id = ?', id).sold;
let counter = 0;
async function order({ product, variant }, { phone = '01011112222', governorate = 'cairo', quantity = 1, coupon, status = 200 } = {}) {
  counter += 1;
  const r = await call('/api/orders', { method: 'POST', body: {
    requestId: `feature-request-${counter}-abcdefgh`, coupon,
    customer: { name: 'هدى سامي', phone, governorate, address: '5 شارع النيل، العجوزة، الجيزة' },
    items: [{ productId: product.id, size: variant.size, color: variant.color, quantity }],
  } });
  assert.equal(r.status, status, JSON.stringify(r.data));
  // The order limiter is per address; the tests place more orders than one shopper would.
  app.limiter.clear('order:127.0.0.1');
  return status === 200 ? { ...r.data.order, receiptKey: r.data.receiptKey } : r.data.error;
}
const move = (code, status, extra = {}, as = founder) => call(`/api/admin/orders/${code}`, { method: 'PATCH', as, body: { status, ...extra } });

test('public settings never carry secrets or internal values', async () => {
  await ok('/api/founder/notifications', { method: 'PUT', as: founder, body: { enabled: true, token: `123456789:${'a'.repeat(35)}`, chatId: '555666777' } });
  const open = await ok('/api/settings');
  for (const key of ['telegramToken', 'telegramChatId', 'telegramEnabled', 'lowStockThreshold', 'requireConfirmation', 'shipping', 'seeded']) {
    assert.ok(!(key in open), key);
  }
  assert.equal(open.sizeGuide, null, 'sample measurements stay hidden');
  assert.equal(open.governorates.length, 27);
  assert.equal(open.instagram, 'https://www.instagram.com/uzdix.official/');
  assert.equal(open.contactEmail, 'uzdix.official@gmail.com');
  const mine = await ok('/api/founder/settings', { as: founder });
  assert.equal(mine.settings.telegramTokenSet, true);
  assert.ok(!JSON.stringify(mine).includes('a'.repeat(35)), 'the token is never sent back');
  assert.ok(!JSON.stringify(app.db.all('SELECT * FROM logs')).includes('a'.repeat(35)), 'nor logged');
});

test('new orders and chats alert Telegram without private details', async () => {
  sent.length = 0;
  const placed = await order(await pick());
  await ok('/api/chat/conversations', { method: 'POST', body: { name: 'ليلى', body: 'عندي سؤال' } });
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(sent.length, 2);
  assert.ok(sent[0].text.includes(placed.code));
  assert.ok(!sent[0].text.includes('01011112222') && !sent[0].text.includes('النيل'));
  assert.equal(sent[0].chat_id, '555666777');
  await ok('/api/founder/notifications/test', { method: 'POST', as: founder, body: {} });
  const wrong = await call('/api/founder/notifications/test', { method: 'POST', as: founder, body: { token: `999999:${'b'.repeat(35)}` } });
  assert.equal(wrong.status, 502);
  assert.equal((await call('/api/founder/notifications/test', { method: 'POST', as: staff, body: {} })).status, 403);
  await ok('/api/founder/notifications', { method: 'PUT', as: founder, body: { clear: true } });
});

test('delivery fee follows the governorate, and closed areas are refused', async () => {
  await ok('/api/founder/shipping', { method: 'PUT', as: founder, body: { areas: { aswan: { fee: '140' }, matrouh: { enabled: false } } } });
  const item = await pick();
  assert.equal((await order(item, { governorate: 'aswan' })).deliveryFee, 140);
  assert.equal((await order(item, { governorate: 'cairo' })).deliveryFee, 70);
  await order(item, { governorate: 'matrouh', status: 422 });
  await order(item, { governorate: 'atlantis', status: 422 });
  const open = (await ok('/api/settings')).governorates;
  assert.ok(!open.some((g) => g.code === 'matrouh'));
});

test('cancelling restocks once, needs a reason, and is final', async () => {
  const item = await pick();
  const before = stockOf(item.product.id);
  const sold = soldOf(item.product.id);
  const placed = await order(item, { quantity: 2 });
  assert.equal(stockOf(item.product.id), before - 2);
  assert.equal((await move(placed.code, 'cancelled')).status, 422);
  assert.equal((await move(placed.code, 'cancelled', { note: 'العميل طلب الإلغاء' })).status, 200);
  assert.equal(stockOf(item.product.id), before);
  assert.equal(soldOf(item.product.id), sold);
  assert.equal((await move(placed.code, 'preparing')).status, 409);
  const tracked = (await ok(`/api/orders/${placed.code}`)).order;
  assert.equal(tracked.status, 'cancelled');
  assert.equal(tracked.history.at(-1).note, 'العميل طلب الإلغاء');
  await ok(`/api/founder/orders/${placed.code}`, { method: 'DELETE', as: founder, body: {} });
  assert.equal(stockOf(item.product.id), before, 'deleting a cancelled order does not restock again');
});

test('returns apply after dispatch, with optional restocking', async () => {
  const item = await pick();
  const before = stockOf(item.product.id);
  const first = await order(item);
  assert.equal((await move(first.code, 'returned', { note: 'لم يخرج بعد' })).status, 409);
  await move(first.code, 'delivered');
  assert.equal((await move(first.code, 'cancelled', { note: 'متأخر' })).status, 409);
  assert.equal((await move(first.code, 'returned', { note: 'المقاس غير مناسب' })).status, 200);
  assert.equal(stockOf(item.product.id), before);
  const second = await order(item);
  await move(second.code, 'out_for_delivery');
  await move(second.code, 'returned', { note: 'وصلت تالفة', restock: false });
  assert.equal(stockOf(item.product.id), before - 1);
});

test('confirmation can be required before preparing', async () => {
  const { settings } = await ok('/api/founder/settings', { as: founder });
  await ok('/api/founder/settings', { method: 'PUT', as: founder, body: { ...settings, requireConfirmation: true } });
  const placed = await order(await pick());
  const blocked = await move(placed.code, 'preparing', {}, staff);
  assert.equal(blocked.data.error.code, 'unconfirmed');
  const list = await ok('/api/admin/orders?status=unconfirmed', { as: staff });
  assert.ok(list.orders.some((o) => o.code === placed.code));
  const confirmed = await ok(`/api/admin/orders/${placed.code}/confirm`, { method: 'POST', as: staff, body: {} });
  assert.equal(confirmed.order.confirmedBy, 'عمر');
  assert.equal((await move(placed.code, 'preparing', {}, staff)).status, 200);
  assert.ok(!JSON.stringify(await ok(`/api/orders/${placed.code}`)).includes('عمر'));
  await ok('/api/founder/settings', { method: 'PUT', as: founder, body: { ...settings, requireConfirmation: false } });
});

test('blocked phone numbers cannot order, however they are typed', async () => {
  await ok('/api/admin/customers/block', { method: 'POST', as: staff, body: { phone: '+20 105 555 4444', reason: 'رفض استلام متكرر' } });
  const item = await pick();
  const refused = await order(item, { phone: '01055554444', status: 403 });
  assert.ok(!refused.message.includes('رفض'), 'the internal reason stays private');
  await order(item, { phone: '٠٠٢٠١٠٥٥٥٥٤٤٤٤', status: 403 });
  const list = await ok('/api/admin/customers?filter=blocked', { as: staff });
  assert.equal(list.customers[0].blocked.reason, 'رفض استلام متكرر');
  await ok('/api/admin/customers/unblock', { method: 'POST', as: staff, body: { phone: '01055554444' } });
  await order(item, { phone: '01055554444' });
});

test('discount codes are priced by the server and respect their limits', async () => {
  assert.equal((await call('/api/admin/coupons', { as: staff })).status, 403);
  const { coupon } = await ok('/api/admin/coupons', { method: 'POST', as: founder, body: { code: 'welcome10', type: 'percent', value: 10, maxUses: 2, onePerPhone: true } });
  assert.equal(coupon.code, 'WELCOME10');
  assert.equal((await call('/api/admin/coupons', { method: 'POST', as: founder, body: { code: 'WELCOME10', type: 'fixed', value: 50 } })).status, 409);
  const item = await pick();
  const cart = [{ productId: item.product.id, size: item.variant.size, color: item.variant.color, quantity: 1 }];
  const check = await ok('/api/coupons/check', { method: 'POST', body: { code: ' welcome10 ', items: cart } });
  assert.equal(check.discount, Math.round(item.product.finalPrice * 10) / 100);
  const first = await order(item, { phone: '01022223333', coupon: 'WELCOME10' });
  assert.equal(first.discount, check.discount);
  assert.equal(first.total, first.subtotal - first.discount + first.deliveryFee);
  assert.equal((await order(item, { phone: '+201022223333', coupon: 'WELCOME10', status: 422 })).code, 'coupon_used');
  await order(item, { phone: '01033334444', coupon: 'WELCOME10' });
  assert.equal((await order(item, { phone: '01044445555', coupon: 'WELCOME10', status: 422 })).code, 'coupon_invalid');
  await move(first.code, 'cancelled', { note: 'إلغاء تجريبي' });
  await order(item, { phone: '01022223333', coupon: 'WELCOME10' });
  assert.equal((await call(`/api/admin/coupons/${coupon.id}`, { method: 'PUT', as: founder, body: { code: 'OTHER', type: 'percent', value: 10 } })).status, 409);
  await ok('/api/admin/coupons', { method: 'POST', as: founder, body: { code: 'OLD', type: 'fixed', value: 9999, endsAt: '2020-01-01' } });
  assert.equal((await call('/api/coupons/check', { method: 'POST', body: { code: 'OLD', items: cart } })).status, 422);
});

test('only the buyer of a delivered order can review, and the team approves it', async () => {
  const item = await pick();
  const placed = await order(item, { phone: '01077778888' });
  const review = (extra) => call('/api/reviews', { method: 'POST', body: { code: placed.code, productId: item.product.id, rating: 5, body: 'خامة ممتازة', ...extra } });
  assert.equal((await review({ phone: '01077778888' })).status, 409, 'not delivered yet');
  await move(placed.code, 'delivered');
  assert.equal((await review({ phone: '01000000000' })).status, 403);
  assert.equal((await review({ receiptKey: 'wrong' })).status, 403);
  assert.equal((await review({ receiptKey: placed.receiptKey })).status, 200);
  assert.equal((await review({ phone: '01077778888' })).status, 409);
  assert.equal((await ok(`/api/products/${item.product.id}/reviews`)).reviews.length, 0);
  const queue = await ok('/api/admin/reviews?status=pending', { as: founder });
  const [pending] = queue.reviews;
  await ok(`/api/admin/reviews/${pending.id}`, { method: 'PATCH', as: founder, body: { status: 'approved', reply: 'شكرًا ليكي', body: 'نص مزور', rating: 1 } });
  const [shown] = (await ok(`/api/products/${item.product.id}/reviews`)).reviews;
  assert.deepEqual([shown.rating, shown.body, shown.author, shown.reply], [5, 'خامة ممتازة', 'هدى س.', 'شكرًا ليكي']);
  assert.deepEqual((await products()).find((p) => p.id === item.product.id).rating, { average: 5, count: 1 });
  assert.equal((await call('/api/admin/reviews', { as: staff })).status, 403);
});

test('shoppers can ask to be told when a sold-out size is back', async () => {
  const list = await products();
  const out = list.find((p) => p.stock === 0);
  const [variant] = out.variants;
  const ask = (body) => call('/api/stock-requests', { method: 'POST', body: { productId: out.id, color: variant.color, size: variant.size, phone: '01012121212', ...body } });
  assert.equal((await ask()).status, 200);
  assert.equal((await ask()).status, 200);
  const item = await pick();
  assert.equal((await ask({ productId: item.product.id, color: item.variant.color, size: item.variant.size })).status, 409);
  const { requests } = await ok('/api/admin/stock-requests', { as: founder });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].available, 0);
  await ok(`/api/admin/stock-requests/${requests[0].id}`, { method: 'PATCH', as: founder, body: { contacted: true } });
  assert.ok((await ok('/api/admin/stock-requests', { as: founder })).requests[0].contactedAt);
  assert.equal((await call('/api/admin/stock-requests', { as: staff })).status, 403);
});

test('reports add up and exclude cancelled and returned orders', async () => {
  const today = new Date().toLocaleDateString('en-CA');
  const report = await ok(`/api/admin/reports?from=${today}&to=${today}`, { as: founder });
  const rows = app.db.all('SELECT * FROM orders');
  const live = rows.filter((o) => !['cancelled', 'returned'].includes(o.status));
  const sum = (list, key) => list.reduce((n, o) => n + o[key], 0) / 100;
  assert.equal(report.totals.orders, rows.length);
  assert.equal(report.totals.validOrders, live.length);
  assert.equal(report.totals.sales, sum(live, 'total'));
  assert.equal(report.totals.collected, sum(live.filter((o) => o.status === 'delivered'), 'total'));
  assert.equal(report.totals.discounts, sum(live, 'discount'));
  assert.equal(report.series.length, 1);
  assert.equal(report.series[0].sales, report.totals.sales);
  assert.ok(report.products.length && report.colors.length && report.sizes.length && report.governorates.length);
  const year = await ok('/api/admin/reports?from=2026-01-01&to=2026-12-31', { as: founder });
  assert.equal(year.monthly, true);
  assert.equal(year.series.length, 12);
  assert.equal((await call('/api/admin/reports?from=2026-02-02&to=2026-01-01', { as: founder })).status, 422);
  assert.equal((await call('/api/admin/reports', { as: staff })).status, 403);
});

test('pages and size guide are edited by the founder only', async () => {
  const { settings } = await ok('/api/founder/settings', { as: founder });
  const body = { pages: { ...settings.pages, about: { ar: 'نبذة جديدة', en: 'New about' } }, sizeGuide: { ...settings.sizeGuide, enabled: true } };
  assert.equal((await call('/api/founder/content', { method: 'PUT', as: staff, body })).status, 403);
  await ok('/api/founder/content', { method: 'PUT', as: founder, body });
  const open = await ok('/api/settings');
  assert.equal(open.pages.about.ar, 'نبذة جديدة');
  assert.equal(open.sizeGuide.rows.length, 5);
});

test('product links carry a preview, and search engines get a map', async () => {
  const [product] = await products();
  const page = await call(`/p/${product.id}`);
  assert.equal(page.status, 200);
  assert.ok(page.data.includes(`<meta property="og:title" content="${product.name.ar} — Uzdix">`));
  assert.ok(page.data.includes(`<link rel="canonical" href="${base}/p/${product.id}">`));
  assert.equal((await call('/p/999999')).status, 404);
  const map = await call('/sitemap.xml');
  assert.match(map.headers.get('content-type'), /xml/);
  assert.ok(map.data.includes(`${base}/p/${product.id}`));
  assert.match((await call('/robots.txt')).data, /Sitemap: .*\/sitemap\.xml/);
  const hidden = await call('/robots.txt', { headers: { 'X-Forwarded-Host': 'evil.example' } });
  assert.ok(!hidden.data.includes('evil'));
});

test('authenticator codes match the published test vectors', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  assert.equal(codeAt(secret, stepAt(59_000)), '287082');
  assert.equal(codeAt(secret, stepAt(1_111_111_109_000)), '081804');
  assert.equal(codeAt(secret, stepAt(2_000_000_000_000)), '279037');
});

test('two-step sign-in guards the account', async () => {
  assert.equal((await call('/api/auth/2fa/setup', { method: 'POST', as: staff, body: { password: 'wrong' } })).status, 422);
  const { secret, uri } = await ok('/api/auth/2fa/setup', { method: 'POST', as: staff, body: { password: 'Omar-pass-2026' } });
  assert.ok(uri.startsWith('otpauth://totp/Uzdix:omar?'));
  assert.equal((await call('/api/auth/2fa/enable', { method: 'POST', as: staff, body: { code: '000000' } })).status, 422);
  const step = stepAt();
  const { recoveryCodes } = await ok('/api/auth/2fa/enable', { method: 'POST', as: staff, body: { code: codeAt(secret, step - 1) } });
  assert.equal(recoveryCodes.length, 8);
  assert.ok(!app.db.get("SELECT recovery_codes FROM users WHERE username = 'omar'").recovery_codes.includes(recoveryCodes[0].replace('-', '')));

  const attempt = (otp, password = 'Omar-pass-2026') => call('/api/auth/login', { method: 'POST', body: { username: 'omar', password, otp } });
  assert.equal((await attempt()).data.error.code, 'otp_required');
  assert.equal((await attempt(undefined, 'wrong')).data.error.code, 'bad_credentials', 'a wrong password reveals nothing');
  assert.equal((await attempt(codeAt(secret, step - 1))).data.error.code, 'bad_otp', 'a used code is refused');
  assert.equal((await attempt(codeAt(secret, step))).status, 200);
  assert.equal((await attempt(codeAt(secret, step))).status, 401);
  assert.equal((await attempt(recoveryCodes[0].toLowerCase())).status, 200);
  assert.equal((await attempt(recoveryCodes[0])).status, 401, 'recovery codes work once');

  const id = app.db.get("SELECT id FROM users WHERE username = 'omar'").id;
  await ok(`/api/founder/admins/${id}`, { method: 'PATCH', as: founder, body: { disableTwoFactor: true } });
  staff = await signIn('omar', 'Omar-pass-2026');
});

test('the founder can disable their own second step with password and code', async () => {
  const { secret } = await ok('/api/auth/2fa/setup', { method: 'POST', as: founder, body: { password: 'Founder-pass-2026' } });
  const step = stepAt();
  await ok('/api/auth/2fa/enable', { method: 'POST', as: founder, body: { code: codeAt(secret, step - 1) } });
  assert.equal((await call('/api/auth/2fa/disable', { method: 'POST', as: founder, body: { password: 'Founder-pass-2026', code: '123' } })).status, 422);
  await ok('/api/auth/2fa/disable', { method: 'POST', as: founder, body: { password: 'Founder-pass-2026', code: codeAt(secret, step) } });
  await signIn('founder', 'Founder-pass-2026');
});

test('backups can be taken and restored', async () => {
  assert.equal((await call('/api/founder/backups', { method: 'POST', as: staff, body: {} })).status, 403);
  fs.writeFileSync(path.join(dataDir, 'uploads', 'keep.txt'), 'image');
  const { backups } = await ok('/api/founder/backups', { method: 'POST', as: founder, body: {} });
  const { name } = backups[0];
  assert.match(name, /^manual-/);
  const count = app.db.get('SELECT COUNT(*) AS n FROM orders').n;
  assert.ok(count > 0);

  // Restore into a copy, the way the script is used: with the server stopped.
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'uzdix-restore-'));
  fs.cpSync(path.join(dataDir, 'backups'), path.join(copy, 'backups'), { recursive: true });
  const run = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(root, 'scripts/restore-backup.js'), name],
    { env: { ...process.env, DATA_DIR: copy }, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const restored = createApp({ dataDir: copy });
  assert.equal(restored.db.get('SELECT COUNT(*) AS n FROM orders').n, count);
  assert.equal(restored.founderCredentials, null);
  restored.db.close();
  assert.equal(fs.readFileSync(path.join(copy, 'uploads', 'keep.txt'), 'utf8'), 'image');
  assert.ok(listBackups({ dataDir: copy }).some((b) => b.kind === 'before-restore'));
  fs.rmSync(copy, { recursive: true, force: true });
});
