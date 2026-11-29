import { fileURLToPath } from 'node:url';
import path from 'node:path';

/** The backend folder: server code, scripts and the data it creates. */
export const BACKEND_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** The frontend folder next to it: the public store and the staff dashboard. */
export const FRONTEND_DIR = path.resolve(BACKEND_DIR, '..', 'frontend');

export function loadConfig(overrides = {}) {
  const dataDir = overrides.dataDir ?? process.env.DATA_DIR ?? path.join(BACKEND_DIR, 'data');
  return {
    port: Number(process.env.PORT ?? 3000),
    host: process.env.HOST ?? '127.0.0.1',
    dataDir,
    uploadDir: path.join(dataDir, 'uploads'),
    publicDir: path.join(FRONTEND_DIR, 'public'),
    // Never served as plain files: the server checks the staff session first.
    adminDir: path.join(FRONTEND_DIR, 'admin'),
    // Set COOKIE_SECURE=1 when the site is served over HTTPS.
    cookieSecure: process.env.COOKIE_SECURE === '1',
    // Set TRUST_PROXY=1 only behind a reverse proxy that sets X-Forwarded-For.
    trustProxy: process.env.TRUST_PROXY === '1',
    // Railway sets these itself. Its edge overwrites X-Real-IP and X-Forwarded-Proto, so both can be trusted there.
    onRailway: Boolean(process.env.RAILWAY_ENVIRONMENT_ID || process.env.RAILWAY_PROJECT_ID),
    // API requests allowed per minute from one visitor address, and per signed-in staff member.
    apiLimit: Number(process.env.API_RATE_LIMIT) || 120,
    staffApiLimit: 600,
    sessionIdleMs: 2 * 60 * 60 * 1000,
    sessionMaxMs: 12 * 60 * 60 * 1000,
    // Public address used in shared product links, e.g. https://uzdix.com
    siteUrl: (process.env.SITE_URL ?? '').replace(/\/+$/, ''),
    telegramApi: 'https://api.telegram.org',
    ...overrides,
  };
}

export const ACTIVE_STATUSES = ['received', 'preparing', 'ready', 'out_for_delivery', 'delivered'];
/** Closed orders are final: their stock has already been dealt with. */
export const CLOSED_STATUSES = ['cancelled', 'returned'];
export const ORDER_STATUSES = [...ACTIVE_STATUSES, ...CLOSED_STATUSES];
export const PERMISSIONS = ['orders', 'products', 'inventory', 'ads', 'coupons', 'reviews', 'support', 'reports', 'logs'];
export const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
