import http from 'node:http';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { createRouter, readJson, sendJson, sendFile, redirect, securityHeaders, clientIp, isHttps } from './lib/http.js';
import { createSessions, authorize } from './lib/auth.js';
import { createRateLimiter } from './lib/security.js';
import { HttpError } from './lib/errors.js';
import { seed } from './seed.js';
import { migrate } from './migrate.js';
import { storeRoutes } from './routes/store.js';
import { supportRoutes } from './routes/support.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';
import { founderRoutes } from './routes/founder.js';
import { inventoryRoutes } from './routes/inventory.js';
import { reviewRoutes } from './routes/reviews.js';
import { marketingRoutes } from './routes/marketing.js';
import { customerRoutes } from './routes/customers.js';
import { reportRoutes } from './routes/reports.js';
import { createNotifier } from './lib/notify.js';
import { homeLanding, productLanding, robots, sitemap } from './lib/seo.js';

export function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  const db = openDatabase(config);
  migrate(db, config);
  const founderCredentials = seed(db, config);
  const sessions = createSessions(db, config);
  const limiter = createRateLimiter();
  const limit = (key, max, windowMs, message) => {
    if (limiter.blocked(key, max)) throw new HttpError(429, 'rate_limited', message);
    limiter.hit(key, windowMs);
  };

  const router = createRouter();
  const context = { db, config, sessions, limiter, limit, notify: createNotifier(db, config) };
  for (const register of [storeRoutes, supportRoutes, authRoutes, adminRoutes, inventoryRoutes, reviewRoutes,
    marketingRoutes, customerRoutes, reportRoutes, founderRoutes]) register(router, context);

  /** One ceiling for the whole API. Signed-in staff are counted apart, as the dashboard refreshes itself. */
  function throttle(req, res) {
    const staff = sessions.peek(req);
    const key = staff ? `api-user:${staff}` : `api:${clientIp(config, req)}`;
    if (limiter.blocked(key, staff ? config.staffApiLimit : config.apiLimit)) {
      res.setHeader('Retry-After', limiter.retryAfter(key));
      throw new HttpError(429, 'rate_limited', 'طلبات كثيرة في وقت قصير. انتظر دقيقة ثم حاول مرة أخرى');
    }
    limiter.hit(key, 60_000);
  }

  async function api(req, res, url) {
    throttle(req, res);
    const route = router.match(req.method, url.pathname);
    if (!route) throw new HttpError(404, 'not_found', 'المسار غير موجود');
    const mutating = req.method !== 'GET';
    // Browsers always send Origin on cross-site writes; reject anything from another site.
    if (mutating && req.headers.origin) {
      let host;
      try { host = new URL(req.headers.origin).host; } catch { host = null; }
      if (host !== req.headers.host) throw new HttpError(403, 'origin', 'طلب من مصدر غير مسموح');
    }
    let user = null;
    if (route.options.auth) {
      user = sessions.read(req);
      authorize(user, req, route.options.auth);
    }
    const body = mutating && req.method !== 'DELETE' ? await readJson(req, route.options.bodyLimit ?? 64 * 1024) : {};
    if (route.options.auth) {
      user = sessions.read(req);
      authorize(user, req, route.options.auth);
    }
    const result = await route.handler({ req, res, body, user, ip: clientIp(config, req), params: route.params, query: url.searchParams });
    sendJson(res, 200, result);
  }

  function pages(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'method', 'طريقة غير مسموحة');
    const { pathname } = url;
    const shared = /^\/p\/(\d{1,9})$/.exec(pathname);
    if (shared) return productLanding(req, res, context, shared[1]);
    if (pathname === '/' || pathname === '/index.html') return homeLanding(req, res, context);
    if (pathname === '/robots.txt') return robots(req, res, context);
    if (pathname === '/sitemap.xml') return sitemap(req, res, context);

    // The dashboard lives outside the public folder and is only served to signed-in staff.
    if (pathname === '/admin/login') return sendFile(req, res, config.publicDir, 'login.html');
    if (pathname === '/admin' || pathname === '/admin/') {
      if (!sessions.read(req)) return redirect(res, '/admin/login');
      return sendFile(req, res, config.adminDir, 'index.html', 'no-store');
    }
    if (pathname.startsWith('/admin/assets/')) {
      const user = sessions.read(req);
      const file = pathname.slice('/admin/assets/'.length);
      if (!user) throw new HttpError(401, 'unauthenticated', 'سجّل الدخول أولًا');
      if (file.toLowerCase().includes('founder') && user.role !== 'founder') {
        throw new HttpError(403, 'forbidden', 'هذه الصفحة للمؤسس فقط');
      }
      return sendFile(req, res, config.adminDir, file, 'no-store');
    }
    if (pathname.startsWith('/uploads/')) {
      return sendFile(req, res, config.uploadDir, pathname.slice('/uploads/'.length), 'public, max-age=31536000, immutable');
    }
    return sendFile(req, res, config.publicDir, pathname.slice(1));
  }

  const server = http.createServer(async (req, res) => {
    securityHeaders(res, isHttps(config, req));
    try {
      let url;
      try { url = new URL(req.url, 'http://localhost'); } catch { throw new HttpError(400, 'bad_url', 'رابط غير صالح'); }
      // Keeps the dashboard and the API out of search results without naming them in robots.txt.
      if (/^\/(admin|api)(\/|$)/.test(url.pathname)) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else if (pages(req, res, url) === false) throw new HttpError(404, 'not_found', 'الصفحة غير موجودة');
    } catch (error) {
      const known = error instanceof HttpError;
      if (!known) console.error(error);
      if (res.headersSent) { res.end(); return; }
      sendJson(res, known ? error.status : 500, {
        error: {
          code: known ? error.code : 'server',
          message: known ? error.message : 'حدث خطأ في الخادم، حاول مرة أخرى',
          fields: known ? error.fields : undefined,
        },
      });
    }
  });

  server.on('close', () => db.close());
  return { server, db, config, limiter, founderCredentials };
}
