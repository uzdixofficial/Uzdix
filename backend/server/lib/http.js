import fs from 'node:fs';
import path from 'node:path';
import { HttpError } from './errors.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};

/** The address of the visitor, read from the proxy's headers only when there is a proxy to set them. */
export function clientIp(config, req) {
  if (config.onRailway && req.headers['x-real-ip']) return String(req.headers['x-real-ip']).trim();
  if (config.trustProxy && req.headers['x-forwarded-for']) return String(req.headers['x-forwarded-for']).split(',').pop().trim();
  return req.socket.remoteAddress ?? '';
}

/** True when the visitor reached the site over HTTPS (directly configured, or reported by the proxy). */
export const isHttps = (config, req) => config.cookieSecure || ((config.trustProxy || config.onRailway)
  && String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https');

export function securityHeaders(res, https = false) {
  // Browsers that have seen this once keep using HTTPS for a year.
  if (https) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

export function createRouter() {
  const routes = [];
  const add = (method) => (pattern, handler, options = {}) => {
    const keys = [];
    const regex = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, key) => { keys.push(key); return '([^/]+)'; })}$`);
    routes.push({ method, regex, keys, handler, options });
  };
  return {
    get: add('GET'), post: add('POST'), put: add('PUT'), patch: add('PATCH'), delete: add('DELETE'),
    match(method, pathname) {
      for (const route of routes) {
        if (route.method !== method) continue;
        const found = route.regex.exec(pathname);
        if (!found) continue;
        const params = Object.fromEntries(route.keys.map((key, i) => [key, found[i + 1]]));
        return { ...route, params };
      }
      return null;
    },
  };
}

export function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
      req.resume();
      reject(new HttpError(415, 'content_type', 'نوع الطلب غير مدعوم'));
      return;
    }
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) tooBig = true;
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooBig) return reject(new HttpError(413, 'too_large', 'حجم البيانات أكبر من المسموح'));
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
        resolve(body);
      } catch {
        reject(new HttpError(400, 'bad_json', 'بيانات غير صالحة'));
      }
    });
    req.on('error', reject);
  });
}

export function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

export function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

/** Streams a file from inside `baseDir`; returns false if it does not exist or escapes the folder. */
export function sendFile(req, res, baseDir, relative, cache = 'no-cache') {
  const file = path.resolve(baseDir, `.${path.posix.normalize(`/${relative}`)}`);
  if (!file.startsWith(path.resolve(baseDir) + path.sep)) return false;
  let stat;
  try { stat = fs.statSync(file); } catch { return false; }
  const type = TYPES[path.extname(file)];
  if (!stat.isFile() || !type) return false;
  const etag = `"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`;
  const headers = { 'Content-Type': type, 'Cache-Control': cache, ETag: etag };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(file).pipe(res);
  return true;
}

export function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((part) => {
    const index = part.indexOf('=');
    return index < 0 ? ['', ''] : [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }));
}
