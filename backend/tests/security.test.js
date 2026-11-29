import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

const running = [];

async function start(overrides = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uzdix-security-'));
  const app = createApp({ dataDir, trustProxy: false, onRailway: false, cookieSecure: false, siteUrl: '', ...overrides });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  running.push({ app, dataDir });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (url, { method = 'GET', body, headers = {} } = {}) => {
    const response = await fetch(base + url, {
      method, redirect: 'manual',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, text: await response.text(), headers: response.headers };
  };
  const login = (password, headers) => call('/api/auth/login', { method: 'POST', body: { username: 'founder', password }, headers });
  return { app, call, login };
}

let plain;
before(async () => { plain = await start(); });
after(() => {
  for (const { app, dataDir } of running) {
    app.server.closeAllConnections();
    app.server.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('the API allows 120 requests a minute from one address', async () => {
  const { call } = await start();
  for (let i = 0; i < 120; i++) assert.equal((await call('/api/products')).status, 200, `request ${i + 1}`);
  const blocked = await call('/api/products');
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  assert.equal((await call('/')).status, 200, 'pages and files are not counted');
});

test('signed-in staff are counted apart from visitors', async () => {
  const { app, call, login } = await start({ apiLimit: 5 });
  const signed = await login(app.founderCredentials.password);
  const cookie = signed.headers.get('set-cookie').split(';')[0];
  for (let i = 0; i < 8; i++) await call('/api/products');
  assert.equal((await call('/api/products')).status, 429);
  for (let i = 0; i < 20; i++) assert.equal((await call('/api/auth/me', { headers: { Cookie: cookie } })).status, 200);
  assert.equal((await call('/api/products', { headers: { Cookie: 'uzdix_session=made-up' } })).status, 429, 'a fake cookie does not help');
});

test('five wrong passwords lock sign-in for that address, even with the right one', async () => {
  const { app, login } = await start();
  for (let i = 0; i < 5; i++) assert.equal((await login(`wrong-password-${i}`)).status, 401);
  const next = await login(app.founderCredentials.password);
  assert.equal(next.status, 429);
});

test('HSTS, the Secure cookie and https links appear only for HTTPS visitors', async () => {
  const https = { 'x-forwarded-proto': 'https' };
  assert.equal((await plain.call('/', { headers: https })).headers.get('strict-transport-security'), null, 'no proxy configured');

  const { app, call, login } = await start({ trustProxy: true, siteUrl: 'http://shop.example' });
  const page = await call('/', { headers: https });
  assert.equal(page.headers.get('strict-transport-security'), 'max-age=31536000');
  assert.equal((await call('/')).headers.get('strict-transport-security'), null);

  const cookie = (await login(app.founderCredentials.password, https)).headers.get('set-cookie');
  for (const flag of [/HttpOnly/, /Secure/, /SameSite=Strict/]) assert.match(cookie, flag);

  const sitemap = (await call('/sitemap.xml', { headers: https })).text;
  const links = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.ok(links.length > 1 && links.every((link) => link.startsWith('https://shop.example/')), links[0]);
  assert.match((await call('/robots.txt', { headers: https })).text, /Sitemap: https:\/\/shop\.example\/sitemap\.xml/);
});

test('robots.txt names no private paths; they carry noindex instead', async () => {
  const robots = (await plain.call('/robots.txt')).text;
  assert.doesNotMatch(robots, /admin|api/i);
  for (const url of ['/admin', '/admin/login', '/api/products']) {
    assert.match((await plain.call(url)).headers.get('x-robots-tag') ?? '', /noindex/, url);
  }
  assert.equal((await plain.call('/')).headers.get('x-robots-tag'), null);
});

test('on Railway each visitor is limited by their own address', async () => {
  const { call } = await start({ onRailway: true, apiLimit: 3 });
  const from = (ip) => call('/api/products', { headers: { 'x-real-ip': ip, 'x-forwarded-for': `${ip}, 10.0.0.1` } });
  for (let i = 0; i < 3; i++) assert.equal((await from('203.0.113.5')).status, 200);
  assert.equal((await from('203.0.113.5')).status, 429);
  assert.equal((await from('203.0.113.9')).status, 200);
});
