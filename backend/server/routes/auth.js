import { now } from '../db.js';
import { HttpError, invalid } from '../lib/errors.js';
import { hashPassword, verifyPassword, randomToken, sha256 } from '../lib/security.js';
import { newSecret, otpauthUri, verifyCode } from '../lib/totp.js';
import { westernDigits } from '../lib/validate.js';
import { permissionsOf } from '../lib/auth.js';
import { writeLog } from '../lib/log.js';

const DUMMY_HASH = hashPassword(randomToken());
const WINDOW = 15 * 60_000;

export function checkPassword(value) {
  if (typeof value !== 'string' || value.length < 10 || value.length > 128
      || !/\p{L}/u.test(value) || !/\d/.test(value)) {
    throw invalid('كلمة المرور يجب أن تكون 10 أحرف على الأقل وتحتوي على حروف وأرقام', { password: 'weak' });
  }
  return value;
}

const profile = (user, csrf) => ({
  user: {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    role: user.role,
    // Session users already carry a resolved list; database rows carry JSON text.
    permissions: Array.isArray(user.permissions) ? user.permissions : permissionsOf(user),
    mustChangePassword: !!user.must_change_password,
    twoFactor: !!user.totp_enabled,
  },
  csrfToken: csrf,
});

const cleanCode = (value) => westernDigits(value ?? '').replace(/[\s-]/g, '').toUpperCase().slice(0, 40);

/** Eight single-use codes for when the phone with the authenticator app is not at hand. */
function newRecoveryCodes() {
  const codes = Array.from({ length: 8 }, () => randomToken(12).replace(/[^A-Za-z0-9]/g, '').toUpperCase().padEnd(10, '7').slice(0, 10));
  return { shown: codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`), stored: codes.map(sha256) };
}

export function authRoutes(router, { db, sessions, limiter }) {
  /** Accepts a current app code (once) or an unused recovery code. */
  const secondFactor = (user, input) => {
    const code = cleanCode(input);
    const step = /^\d{6}$/.test(code) ? verifyCode(user.totp_secret, code, user.totp_last_step) : 0;
    if (step) {
      db.run('UPDATE users SET totp_last_step = ? WHERE id = ?', step, user.id);
      return 'app';
    }
    const left = JSON.parse(user.recovery_codes);
    if (!left.includes(sha256(code))) return '';
    db.run('UPDATE users SET recovery_codes = ? WHERE id = ?', JSON.stringify(left.filter((h) => h !== sha256(code))), user.id);
    return 'recovery';
  };
  const requirePassword = (user, password) => {
    if (limiter.blocked(`password:${user.id}`, 5)) throw new HttpError(429, 'rate_limited', 'محاولات كثيرة، حاول لاحقًا');
    if (!verifyPassword(String(password ?? ''), user.password_hash)) {
      limiter.hit(`password:${user.id}`, WINDOW);
      throw invalid('كلمة المرور غير صحيحة', { password: 'wrong' });
    }
  };

  router.post('/api/auth/login', ({ body, req, res, ip }) => {
    const username = String(body.username ?? '').trim().slice(0, 60);
    const password = String(body.password ?? '').slice(0, 128);
    const keys = [[`login:${ip}:${username.toLowerCase()}`, 5], [`login-ip:${ip}`, 20]];
    if (keys.some(([key, max]) => limiter.blocked(key, max))) {
      throw new HttpError(429, 'rate_limited', 'محاولات دخول كثيرة. انتظر 15 دقيقة ثم حاول مرة أخرى');
    }
    const user = db.get('SELECT * FROM users WHERE username = ?', username);
    // Hash even for unknown usernames so response time does not reveal which accounts exist.
    const ok = verifyPassword(password, user?.password_hash ?? DUMMY_HASH) && !!user && !!user.active;
    const reject = (code, message, details = '') => {
      keys.forEach(([key]) => limiter.hit(key, WINDOW));
      writeLog(db, { ip, category: 'security', action: 'auth.failed', target: username, details });
      throw new HttpError(401, code, message);
    };
    if (!ok) reject('bad_credentials', 'اسم المستخدم أو كلمة المرور غير صحيحة');
    if (user.totp_enabled) {
      if (!cleanCode(body.otp)) throw new HttpError(401, 'otp_required', 'اكتب رمز التحقق من تطبيق المصادقة');
      const used = secondFactor(user, body.otp);
      if (!used) reject('bad_otp', 'رمز التحقق غير صحيح أو سبق استخدامه', 'رمز تحقق خاطئ');
      if (used === 'recovery') writeLog(db, { user, ip, category: 'security', action: 'auth.recovery_used' });
    }
    limiter.clear(keys[0][0]);
    sessions.destroy(req, res);
    const csrf = sessions.create(res, user, req, ip);
    db.run('UPDATE users SET last_login_at = ? WHERE id = ?', now(), user.id);
    writeLog(db, { user, ip, category: 'security', action: 'auth.login' });
    return profile(user, csrf);
  });

  const signedIn = { auth: { allowPasswordChange: true } };

  router.get('/api/auth/me', ({ user }) => profile(user, user.csrf_token), signedIn);

  router.post('/api/auth/logout', ({ req, res, user, ip }) => {
    sessions.destroy(req, res);
    writeLog(db, { user, ip, category: 'security', action: 'auth.logout' });
    return { ok: true };
  }, signedIn);

  router.post('/api/auth/password', ({ body, user, req, res, ip }) => {
    if (limiter.blocked(`password:${user.id}`, 5)) throw new HttpError(429, 'rate_limited', 'محاولات كثيرة، حاول لاحقًا');
    if (!verifyPassword(String(body.current ?? ''), user.password_hash)) {
      limiter.hit(`password:${user.id}`, WINDOW);
      throw invalid('كلمة المرور الحالية غير صحيحة', { current: 'wrong' });
    }
    const next = checkPassword(body.next);
    if (next === body.current) throw invalid('اختر كلمة مرور مختلفة عن الحالية', { password: 'same' });
    db.run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', hashPassword(next), user.id);
    // Sign out every other device and rotate this session.
    sessions.destroyForUser(user.id);
    const fresh = db.get('SELECT * FROM users WHERE id = ?', user.id);
    const csrf = sessions.create(res, fresh, req, ip);
    writeLog(db, { user, ip, category: 'security', action: 'auth.password_changed' });
    return profile(fresh, csrf);
  }, signedIn);

  // ───── Two-step sign-in ─────
  router.post('/api/auth/2fa/setup', ({ body, user }) => {
    requirePassword(user, body.password);
    if (user.totp_enabled) throw new HttpError(409, 'enabled', 'التحقق بخطوتين مفعّل بالفعل');
    const secret = newSecret();
    db.run('UPDATE users SET totp_secret = ? WHERE id = ?', secret, user.id);
    return { secret, uri: otpauthUri(secret, user.username) };
  }, { auth: {} });

  router.post('/api/auth/2fa/enable', ({ body, user, ip }) => {
    if (limiter.blocked(`otp:${user.id}`, 8)) throw new HttpError(429, 'rate_limited', 'محاولات كثيرة، حاول لاحقًا');
    if (user.totp_enabled || !user.totp_secret) throw new HttpError(409, 'state', 'ابدأ الإعداد من جديد');
    const step = verifyCode(user.totp_secret, cleanCode(body.code));
    if (!step) {
      limiter.hit(`otp:${user.id}`, WINDOW);
      throw invalid('الرمز غير صحيح. تأكد من ضبط الوقت على الموبايل', { code: 'wrong' });
    }
    const codes = newRecoveryCodes();
    db.run('UPDATE users SET totp_enabled = 1, totp_last_step = ?, recovery_codes = ? WHERE id = ?',
      step, JSON.stringify(codes.stored), user.id);
    sessions.destroyForUser(user.id, user.token_hash);
    writeLog(db, { user, ip, category: 'security', action: 'auth.2fa_enabled' });
    return { recoveryCodes: codes.shown };
  }, { auth: {} });

  router.post('/api/auth/2fa/disable', ({ body, user, ip }) => {
    requirePassword(user, body.password);
    if (!user.totp_enabled) throw new HttpError(409, 'state', 'التحقق بخطوتين غير مفعّل');
    if (!secondFactor(user, body.code)) {
      limiter.hit(`password:${user.id}`, WINDOW);
      throw invalid('رمز التحقق غير صحيح', { code: 'wrong' });
    }
    db.run("UPDATE users SET totp_enabled = 0, totp_secret = '', recovery_codes = '[]' WHERE id = ?", user.id);
    writeLog(db, { user, ip, category: 'security', action: 'auth.2fa_disabled' });
    return { ok: true };
  }, { auth: {} });
}
