import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uzdix-test-'));
let app;
let base;
let founder;
let admin;

before(async () => {
  app = createApp({ dataDir, apiLimit: 100_000 });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(() => {
  app.server.closeAllConnections();
  app.server.close();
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
    body: typeof body === 'string' ? body : body && JSON.stringify(body),
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, data, headers: response.headers };
}

async function login(username, password) {
  const r = await call('/api/auth/login', { method: 'POST', body: { username, password } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { cookie: r.headers.get('set-cookie').split(';')[0], csrf: r.data.csrfToken, user: r.data.user, raw: r.headers.get('set-cookie') };
}

async function changePassword(session, current, next) {
  const r = await call('/api/auth/password', { method: 'POST', as: session, body: { current, next } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { cookie: r.headers.get('set-cookie').split(';')[0], csrf: r.data.csrfToken, user: r.data.user };
}

const products = async () => (await call('/api/products')).data.products;
const orderBody = (items, extra = {}) => ({
  requestId: `req-${Math.random().toString(36).slice(2)}-abcdefgh`,
  customer: { name: 'منى أحمد', phone: '٠١٠١٢٣٤٥٦٧٨', governorate: 'cairo', address: '١٢ شارع التحرير، الدقي، الجيزة', notes: 'اتصل قبلها' },
  items,
  ...extra,
});
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('admin pages and APIs are closed to visitors', async () => {
  const page = await call('/admin');
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), '/admin/login');
  for (const url of ['/admin/assets/admin.js', '/admin/assets/founder.js', '/api/admin/orders', '/api/admin/logs', '/api/admin/alerts', '/admin/assets/alerts.js', '/api/founder/admins']) {
    assert.equal((await call(url)).status, 401, url);
  }
  for (const url of ['/admin/index.html', '/private/admin/admin.js', '/frontend/admin/admin.js', '/..%2fadmin/admin.js', '/%2e%2e/admin/index.html', '/..%2f..%2fbackend/server/config.js', '/..%2fserver/app.js', '/%2e%2e/%2e%2e/package.json', '/data/store.db']) {
    assert.equal((await call(url)).status, 404, url);
  }
});

test('founder must replace the temporary password before using the dashboard', async () => {
  const temp = app.founderCredentials.password;
  let session = await login('founder', temp);
  assert.match(session.raw, /HttpOnly/);
  assert.match(session.raw, /SameSite=Strict/);
  assert.equal((await call('/api/admin/orders', { as: session })).data.error.code, 'password_change_required');
  assert.equal((await call('/api/auth/password', { method: 'POST', as: session, body: { current: temp, next: 'short' } })).status, 422);
  const old = session;
  session = await changePassword(session, temp, 'Founder-pass-2026');
  assert.equal((await call('/api/auth/me', { as: old })).status, 401, 'old session is revoked');
  assert.equal((await call('/api/admin/orders', { as: session })).status, 200);
  founder = session;
});

test('stored passwords are hashed', () => {
  const row = app.db.get("SELECT password_hash FROM users WHERE role = 'founder'");
  assert.match(row.password_hash, /^scrypt\$/);
  assert.ok(!row.password_hash.includes('Founder-pass'));
});

test('writes need a CSRF token and a same-site origin', async () => {
  const noToken = await call('/api/admin/ads', { method: 'POST', body: { title: 'x' }, headers: { Cookie: founder.cookie } });
  assert.equal(noToken.data.error.code, 'csrf');
  const foreign = await call('/api/admin/ads', { method: 'POST', as: founder, body: { title: 'x' }, headers: { Origin: 'https://evil.example' } });
  assert.equal(foreign.data.error.code, 'origin');
});

test('founder creates an admin whose permissions are enforced by the server', async () => {
  const created = await call('/api/founder/admins', {
    method: 'POST', as: founder,
    body: { username: 'sara', displayName: 'سارة محمود', password: 'Temp-pass-1234', permissions: ['orders', 'support', 'logs', 'founder'] },
  });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  assert.deepEqual(created.data.admin.permissions, ['orders', 'support', 'logs'], 'cannot grant founder rights');
  let session = await login('sara', 'Temp-pass-1234');
  admin = await changePassword(session, 'Temp-pass-1234', 'Sara-pass-2026');
  assert.equal((await call('/api/admin/orders', { as: admin })).status, 200);
  assert.equal((await call('/api/admin/products', { as: admin })).status, 403);
  assert.equal((await call('/api/admin/ads', { as: admin })).status, 403);
  assert.equal((await call('/api/founder/admins', { as: admin })).status, 403);
  assert.equal((await call('/admin/assets/founder.js', { as: admin })).status, 403);
  assert.equal((await call('/admin/assets/admin.js', { as: admin })).status, 200);
  assert.equal((await call('/admin/assets/founder.js', { as: founder })).status, 200);
});

let placed;
test('checkout prices orders on the server and reduces stock', async () => {
  const product = (await products()).find((p) => p.salePrice && p.stock > 5);
  const items = [{ productId: product.id, size: 'M', color: product.colors[0].name.en, quantity: 2, unitPrice: 1 }];
  const body = orderBody(items);
  const r = await call('/api/orders', { method: 'POST', body });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  placed = r.data;
  const { order } = r.data;
  assert.match(order.code, /^UZ-[2-9A-Z]{8}$/);
  assert.equal(order.items[0].unitPrice, product.salePrice);
  assert.equal(order.subtotal, product.salePrice * 2);
  assert.equal(order.deliveryFee, order.subtotal >= 2000 ? 0 : 70);
  assert.equal(order.total, order.subtotal + order.deliveryFee);
  assert.equal(order.paymentMethod, 'cod');
  assert.equal(order.customer.phone, '01012345678');
  const after = (await products()).find((p) => p.id === product.id);
  assert.equal(after.stock, product.stock - 2);

  const again = await call('/api/orders', { method: 'POST', body });
  assert.equal(again.data.order.code, order.code, 'double submit returns the same order');
  placed.receiptKey = again.data.receiptKey;
  assert.equal((await products()).find((p) => p.id === product.id).stock, product.stock - 2);
});

test('checkout rejects bad input and overselling', async () => {
  const list = await products();
  const p = list.find((x) => x.stock > 0);
  const item = { productId: p.id, size: 'M', color: p.colors[0].name.en, quantity: 1 };
  const bad = async (body) => (await call('/api/orders', { method: 'POST', body })).status;
  assert.equal(await bad(orderBody([])), 422);
  assert.equal(await bad(orderBody([item], { customer: { name: 'م', phone: '1', address: '' } })), 422);
  assert.equal(await bad(orderBody([{ ...item, quantity: -1 }])), 422);
  assert.equal(await bad(orderBody([{ ...item, size: 'XXXXL' }])), 422);
  const out = list.find((x) => x.stock === 0);
  assert.ok(out.variants.every((x) => x.quantity === 0));
  assert.equal(await bad(orderBody([{ productId: out.id, size: 'M', color: out.colors[0].name.en, quantity: 1 }])), 409);
});

test('tracking hides private details unless the receipt key is supplied', async () => {
  const { code } = placed.order;
  const open = (await call(`/api/orders/${code.toLowerCase()}`)).data.order;
  assert.equal(open.masked, true);
  assert.equal(open.customer.address, '');
  assert.ok(!open.customer.phone.includes('0101234'));
  assert.ok(!('by' in open.history[0]));
  const own = (await call(`/api/orders/${code}`, { headers: { 'X-Receipt-Key': placed.receiptKey } })).data.order;
  assert.equal(own.customer.phone, '01012345678');
  assert.equal((await call('/api/orders/UZ-AAAAAAAA')).status, 404);
});

test('status changes and labels reach the tracking page without staff names', async () => {
  const { code } = placed.order;
  for (const status of ['preparing', 'ready', 'out_for_delivery']) {
    const r = await call(`/api/admin/orders/${code}`, { method: 'PATCH', as: admin, body: { status, note: `تحديث ${status}`, labels: ['عاجل'] } });
    assert.equal(r.status, 200);
    assert.equal(r.data.order.history.at(-1).by, 'سارة محمود');
  }
  const tracked = await call(`/api/orders/${code}`);
  assert.equal(tracked.data.order.status, 'out_for_delivery');
  assert.deepEqual(tracked.data.order.labels, ['عاجل']);
  assert.ok(!JSON.stringify(tracked.data).includes('سارة'));
  assert.equal((await call(`/api/admin/orders/${code}`, { method: 'PATCH', as: admin, body: { status: 'lost' } })).status, 422);
  const search = await call(`/api/admin/orders?q=${encodeURIComponent('منى')}&status=out_for_delivery`, { as: admin });
  assert.equal(search.data.total, 1);
});

test('chat shows only public identities to customers', async () => {
  const start = await call('/api/chat/conversations', { method: 'POST', body: { name: 'كريم', body: '<img src=x onerror=alert(1)> مرحبا' } });
  assert.equal(start.status, 200);
  const chat = { 'X-Chat-Token': start.data.token };
  const list = await call('/api/admin/conversations?filter=unread', { as: admin });
  const { id, unread } = list.data.conversations[0];
  assert.equal(unread, 1);
  await call(`/api/admin/conversations/${id}`, { method: 'PATCH', as: admin, body: { read: true } });
  assert.equal((await call('/api/admin/conversations?filter=unread', { as: admin })).data.conversations.length, 0);
  // A client cannot choose which identity it replies as.
  await call(`/api/admin/conversations/${id}/messages`, { method: 'POST', as: admin, body: { body: 'أهلًا', sender: 'founder' } });
  await call(`/api/admin/conversations/${id}/messages`, { method: 'POST', as: founder, body: { body: 'منورنا' } });
  const seen = await call('/api/chat/messages', { headers: chat });
  assert.deepEqual(seen.data.messages.map((m) => m.sender), ['customer', 'support', 'founder']);
  for (const message of seen.data.messages) assert.deepEqual(Object.keys(message).sort(), ['body', 'createdAt', 'id', 'sender']);
  assert.ok(!/سارة|sara|founder@|staff/i.test(JSON.stringify(seen.data.messages.map((m) => m.body))));
  assert.ok(!JSON.stringify(seen.data).includes('سارة'));
  assert.equal(seen.data.online, true);
  const follow = await call('/api/chat/messages', { method: 'POST', headers: chat, body: { body: 'شكرًا' } });
  assert.equal(follow.status, 200);
  assert.equal((await call('/api/chat/messages', { headers: { 'X-Chat-Token': 'guess' } })).status, 404);
});

let productId;
test('products can be added, edited and deleted with uploaded images', async () => {
  const bad = await call('/api/admin/uploads', { method: 'POST', as: founder, body: { dataUrl: `data:image/png;base64,${Buffer.from('<svg onload=alert(1)></svg>').toString('base64')}` } });
  assert.equal(bad.status, 422, 'content is checked, not the declared type');
  const upload = await call('/api/admin/uploads', { method: 'POST', as: founder, body: { dataUrl: PNG } });
  assert.equal(upload.status, 200);
  const image = await call(upload.data.url);
  assert.equal(image.headers.get('content-type'), 'image/png');

  const body = {
    name: { ar: 'هودي تجريبي', en: 'Test Hoodie' }, description: { ar: 'وصف للتجربة', en: 'A test description' },
    price: 500, salePrice: 400, initialStock: 3, sizes: ['L'], colors: [{ name: { ar: 'أسود', en: 'Black' }, hex: '#000000', image: '' }],
    images: [upload.data.url], offerLabel: 'جديد', featured: true, visible: true,
  };
  assert.equal((await call('/api/admin/products', { method: 'POST', as: founder, body: { ...body, salePrice: 600 } })).status, 422);
  assert.equal((await call('/api/admin/products', { method: 'POST', as: founder, body: { ...body, images: ['javascript:alert(1)'] } })).status, 422);
  const created = await call('/api/admin/products', { method: 'POST', as: founder, body });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  productId = created.data.product.id;
  assert.equal(created.data.product.discount, 20);
  assert.equal(created.data.product.stock, 3);
  const { colors } = created.data.product;
  const edited = await call(`/api/admin/products/${productId}`, { method: 'PUT', as: founder, body: { ...body, colors, price: 550, sizes: ['M', 'L'] } });
  assert.equal(edited.data.product.price, 550);
  assert.equal(edited.data.product.stock, 3, 'editing keeps quantities of colours and sizes that stay');
  assert.equal(edited.data.product.colors[0].id, colors[0].id);
  const dropped = await call(`/api/admin/products/${productId}`, { method: 'PUT', as: founder, body: { ...body, colors, sizes: ['M'] } });
  assert.equal(dropped.data.product.stock, 0, 'removing a size removes its stock');
  const log = (await call(`/api/admin/inventory/movements?productId=${productId}&type=variant_removed`, { as: founder })).data;
  assert.equal(log.movements[0].change, -3);
  assert.equal((await call(`/api/admin/products/${productId}`, { method: 'DELETE', as: founder })).status, 200);
  assert.ok(!(await products()).some((p) => p.id === productId));
});

const inventory = async (as) => (await call('/api/admin/inventory', { as })).data;
const adjust = (as, body) => call('/api/admin/inventory/adjust', { method: 'POST', as, body });

test('inventory: add, remove and count per colour and size, with history', async () => {
  const before = (await inventory(founder)).products.find((p) => p.total > 20);
  const { colorId, size, quantity } = before.variants[0];
  const item = (q, extra = {}) => ({ productId: before.id, items: [{ colorId, size, quantity: q, ...extra }] });
  const read = async () => (await inventory(founder)).products.find((p) => p.id === before.id);
  const qty = async () => (await read()).variants.find((x) => x.colorId === colorId && x.size === size).quantity;

  assert.equal((await adjust(founder, { ...item(5), operation: 'add' })).status, 200);
  assert.equal(await qty(), quantity + 5);
  assert.equal((await read()).total, before.total + 5);
  assert.equal((await products()).find((p) => p.id === before.id).stock, before.total + 5);

  assert.equal((await adjust(founder, { ...item(2), operation: 'remove' })).status, 422, 'a reason is required');
  assert.equal((await adjust(founder, { ...item(9999), operation: 'remove', note: 'تالف' })).status, 409, 'never negative');
  assert.equal((await adjust(founder, { ...item(2), operation: 'remove', note: 'قطع تالفة' })).status, 200);
  assert.equal(await qty(), quantity + 3);

  assert.equal((await adjust(founder, { ...item(1, { expected: 999 }), operation: 'set', note: 'جرد' })).status, 409, 'stale count');
  assert.equal((await adjust(founder, { ...item(1, { expected: quantity + 3 }), operation: 'set', note: 'جرد شهري' })).status, 200);
  assert.equal(await qty(), 1);

  for (const bad of [0, -4, 1.5, 'abc', 100001]) {
    assert.equal((await adjust(founder, { ...item(bad), operation: 'add' })).status, 422, String(bad));
  }
  // A shipment is all-or-nothing.
  const mixed = await adjust(founder, { productId: before.id, operation: 'add', items: [{ colorId, size, quantity: 4 }, { colorId: 'nope0000', size, quantity: 4 }] });
  assert.equal(mixed.status, 422);
  assert.equal(await qty(), 1);

  const history = (await call(`/api/admin/inventory/movements?productId=${before.id}&colorId=${colorId}&size=${size}`, { as: founder })).data;
  assert.deepEqual(history.movements.slice(0, 3).map((m) => [m.type, m.balance]), [['correction', 1], ['remove', quantity + 3], ['restock', quantity + 5]]);
  assert.equal(history.movements[0].actor, 'المؤسس');
  const logs = (await call('/api/admin/logs?type=inventory', { as: founder })).data.logs;
  assert.equal(logs.length, 3);
});

test('inventory: orders use the exact variant, show as reserved, and return on deletion', async () => {
  const product = (await inventory(founder)).products.find((p) => p.total > 20);
  const target = product.variants.find((x) => x.quantity >= 3);
  const color = product.colors.find((c) => c.id === target.colorId).name.en;
  const read = async () => (await inventory(founder)).products.find((p) => p.id === product.id)
    .variants.find((x) => x.colorId === target.colorId && x.size === target.size);
  const tooMany = await call('/api/orders', {
    method: 'POST',
    body: orderBody([1, 2].map(() => ({ productId: product.id, size: target.size, color, quantity: Math.min(10, Math.floor(target.quantity / 2) + 1) }))),
  });
  assert.equal(tooMany.status, 409, 'two lines cannot exceed one variant');
  const { data } = await call('/api/orders', { method: 'POST', body: orderBody([{ productId: product.id, size: target.size, color, quantity: 3 }]) });
  assert.equal((await read()).quantity, target.quantity - 3);
  assert.equal((await read()).reserved, target.reserved + 3);
  const moves = (await call('/api/admin/inventory/movements?type=order', { as: founder })).data.movements;
  assert.equal(moves[0].orderCode, data.order.code);
  await call(`/api/admin/orders/${data.order.code}`, { method: 'PATCH', as: founder, body: { status: 'delivered' } });
  assert.equal((await read()).delivered, target.delivered + 3);
  await call(`/api/admin/orders/${data.order.code}`, { method: 'PATCH', as: founder, body: { status: 'received' } });
  await call(`/api/founder/orders/${data.order.code}`, { method: 'DELETE', as: founder });
  assert.equal((await read()).quantity, target.quantity);
  // Public quantities are capped.
  assert.ok((await products()).every((p) => p.variants.every((x) => x.quantity <= 10)));
});

test('inventory: admins need the inventory permission', async () => {
  const make = async (username, permissions) => {
    await call('/api/founder/admins', { method: 'POST', as: founder, body: { username, displayName: username, password: 'Temp-pass-1234', permissions } });
    return changePassword(await login(username, 'Temp-pass-1234'), 'Temp-pass-1234', 'Real-pass-2026');
  };
  const keeper = await make('keeper', ['inventory']);
  const editor = await make('editor', ['products']);
  const product = (await inventory(keeper)).products[0];
  const body = { productId: product.id, operation: 'add', items: [{ colorId: product.colors[0].id, size: product.sizes[0], quantity: 2 }] };
  assert.equal((await adjust(keeper, body)).status, 200);
  assert.equal((await adjust(editor, body)).status, 403);
  assert.equal((await call('/api/admin/inventory', { as: editor })).status, 403);
  assert.equal((await call('/api/admin/inventory/movements', { as: editor })).status, 403);
  assert.equal((await call('/api/admin/inventory')).status, 401);
  assert.equal((await call('/api/admin/products', { as: keeper })).status, 403);
  const sneaky = await call('/api/admin/products', {
    method: 'POST', as: editor,
    body: { name: { ar: 'هودي', en: 'Hoodie' }, description: { ar: 'وصف قصير', en: 'Short text' }, price: 100, initialStock: 5, sizes: ['M'],
      colors: [{ name: { ar: 'أسود', en: 'Black' }, hex: '#000000' }], images: ['/assets/images/products/zip-black.svg'] },
  });
  assert.equal(sneaky.status, 403);
});

test('advertisements can be managed and only active ones are public', async () => {
  const body = { title: 'إعلان تجربة', description: '', label: 'جديد', link: '#/offers', image: '', placement: 'floating', active: true };
  assert.equal((await call('/api/admin/ads', { method: 'POST', as: founder, body: { ...body, link: 'javascript:alert(1)' } })).status, 422);
  const { data } = await call('/api/admin/ads', { method: 'POST', as: founder, body });
  const publicIds = async () => (await call('/api/ads')).data.ads.map((a) => a.id);
  assert.ok((await publicIds()).includes(data.ad.id));
  await call(`/api/admin/ads/${data.ad.id}`, { method: 'PATCH', as: founder, body: { active: false } });
  assert.ok(!(await publicIds()).includes(data.ad.id));
  assert.equal((await call(`/api/admin/ads/${data.ad.id}`, { method: 'PUT', as: founder, body: { ...body, title: 'معدل' } })).data.ad.title, 'معدل');
  assert.equal((await call(`/api/admin/ads/${data.ad.id}`, { method: 'DELETE', as: founder })).status, 200);
});

test('settings change the delivery fee, and only the founder may edit them', async () => {
  const { settings } = (await call('/api/founder/settings', { as: founder })).data;
  assert.equal((await call('/api/founder/settings', { method: 'PUT', as: admin, body: settings })).status, 403);
  const saved = await call('/api/founder/settings', { method: 'PUT', as: founder, body: { ...settings, deliveryFee: '85' } });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal((await call('/api/settings')).data.deliveryFee, 85);
});

test('logs record actions; security entries are for the founder only', async () => {
  const first = (await call('/api/admin/logs', { as: founder })).data;
  const all = [...first.logs];
  for (let page = 2; page <= first.pages; page++) all.push(...(await call(`/api/admin/logs?page=${page}`, { as: founder })).data.logs);
  for (const action of ['order.status', 'order.labels', 'product.create', 'product.update', 'product.delete', 'ad.create', 'ad.deactivate', 'ad.delete', 'support.reply', 'admin.create', 'settings.update']) {
    assert.ok(all.some((l) => l.action === action), action);
  }
  assert.ok(all.some((l) => l.action === 'order.status' && l.actor === 'سارة محمود'));
  const limited = (await call('/api/admin/logs', { as: admin })).data.logs;
  assert.ok(!limited.some((l) => /^(auth|admin|settings)\./.test(l.action)));
  assert.ok(!limited.some((l) => 'ip' in l));
});

test('founder can delete an order and stock returns', async () => {
  const item = placed.order.items[0];
  const stock = (await products()).find((p) => p.id === item.productId).stock;
  assert.equal((await call(`/api/founder/orders/${placed.order.code}`, { method: 'DELETE', as: admin })).status, 403);
  assert.equal((await call(`/api/founder/orders/${placed.order.code}`, { method: 'DELETE', as: founder })).status, 200);
  assert.equal((await products()).find((p) => p.id === item.productId).stock, stock + 2);
});

test('disabling an admin ends the session, and the founder account is protected', async () => {
  const id = admin.user.id;
  await call(`/api/founder/admins/${id}`, { method: 'PATCH', as: founder, body: { active: false } });
  assert.equal((await call('/api/admin/orders', { as: admin })).status, 401);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { username: 'sara', password: 'Sara-pass-2026' } })).status, 401);
  assert.equal((await call(`/api/founder/admins/${founder.user.id}`, { method: 'DELETE', as: founder })).status, 404);
  assert.equal((await call(`/api/founder/admins/${id}`, { method: 'DELETE', as: founder })).status, 200);
});

test('logout ends the session', async () => {
  assert.equal((await call('/api/auth/logout', { method: 'POST', as: founder, body: {} })).status, 200);
  assert.equal((await call('/api/auth/me', { as: founder })).status, 401);
  assert.equal((await call('/admin', { headers: { Cookie: founder.cookie } })).status, 302);
});

test('repeated wrong passwords are blocked', async () => {
  let last;
  for (let i = 0; i < 7; i++) last = await call('/api/auth/login', { method: 'POST', body: { username: 'founder', password: 'wrong-password-1' } });
  assert.equal(last.status, 429);
});

test('malformed requests get clean errors', async () => {
  assert.equal((await call('/api/orders', { method: 'POST', body: '{oops', headers: { 'Content-Type': 'application/json' } })).status, 400);
  assert.equal((await call('/api/orders', { method: 'POST', body: 'a=1', headers: { 'Content-Type': 'text/plain' } })).status, 415);
  assert.equal((await call('/api/orders', { method: 'POST', body: { x: 'a'.repeat(100_000) } })).status, 413);
  assert.equal((await call('/api/orders/%E0%A4%A')).status, 404);
  assert.equal((await call('/nothing-here')).status, 404);
});
