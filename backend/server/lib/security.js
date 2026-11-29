import crypto from 'node:crypto';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, SCRYPT.keylen, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  const [, salt, key] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(salt, 'base64'), expected.length, SCRYPT);
  return crypto.timingSafeEqual(actual, expected);
}

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Alphabet without look-alike characters (0/O, 1/I/L) so customers can retype codes.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function orderCode() {
  let out = '';
  for (let i = 0; i < 8; i++) out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return `UZ-${out}`;
}

/** Fixed-window in-memory rate limiter. */
export function createRateLimiter() {
  const buckets = new Map();
  const current = (key) => {
    const bucket = buckets.get(key);
    if (bucket && bucket.reset > Date.now()) return bucket;
    buckets.delete(key);
    return null;
  };
  const timer = setInterval(() => { for (const key of buckets.keys()) current(key); }, 60_000);
  timer.unref();
  return {
    blocked: (key, limit) => (current(key)?.count ?? 0) >= limit,
    hit(key, windowMs) {
      const bucket = current(key) ?? { count: 0, reset: Date.now() + windowMs };
      bucket.count += 1;
      buckets.set(key, bucket);
    },
    clear: (key) => buckets.delete(key),
    /** Seconds until the current window for this key ends. */
    retryAfter: (key) => Math.max(1, Math.ceil(((current(key)?.reset ?? Date.now()) - Date.now()) / 1000)),
  };
}
