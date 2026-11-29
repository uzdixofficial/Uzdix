import { PERMISSIONS } from '../config.js';
import { HttpError } from './errors.js';
import { parseCookies, isHttps } from './http.js';
import { randomToken, sha256, safeEqual } from './security.js';

export const COOKIE = 'uzdix_session';

export function permissionsOf(user) {
  if (user.role === 'founder') return [...PERMISSIONS, 'founder'];
  return JSON.parse(user.permissions).filter((p) => PERMISSIONS.includes(p));
}

export function createSessions(db, config) {
  const cookie = (req, value, maxAge) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(config, req) ? '; Secure' : ''}`;

  return {
    create(res, user, req, ip) {
      const token = randomToken();
      const csrf = randomToken(24);
      const time = Date.now();
      db.run('DELETE FROM sessions WHERE created_at < ? OR last_activity < ?',
        time - config.sessionMaxMs, time - config.sessionIdleMs);
      db.run(`INSERT INTO sessions (token_hash,user_id,csrf_token,created_at,last_activity,last_seen,ip,user_agent)
              VALUES (?,?,?,?,?,?,?,?)`,
      sha256(token), user.id, csrf, time, time, time, ip, String(req.headers['user-agent'] ?? '').slice(0, 200));
      res.setHeader('Set-Cookie', cookie(req, token, Math.floor(config.sessionMaxMs / 1000)));
      return csrf;
    },

    /** The id of the signed-in user, without counting this request as activity. */
    peek(req) {
      const token = parseCookies(req.headers.cookie)[COOKIE];
      if (!token) return null;
      const time = Date.now();
      return db.get(`SELECT s.user_id FROM sessions s JOIN users u ON u.id = s.user_id
                     WHERE s.token_hash = ? AND u.active = 1 AND s.created_at >= ? AND s.last_activity >= ?`,
      sha256(token), time - config.sessionMaxMs, time - config.sessionIdleMs)?.user_id ?? null;
    },

    /** Returns the signed-in user for this request, or null. Expired sessions are removed. */
    read(req) {
      const token = parseCookies(req.headers.cookie)[COOKIE];
      if (!token) return null;
      const hash = sha256(token);
      const row = db.get(`SELECT s.token_hash, s.csrf_token, s.created_at AS session_created, s.last_activity,
                                 u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`, hash);
      if (!row) return null;
      const time = Date.now();
      if (!row.active || time - row.session_created > config.sessionMaxMs || time - row.last_activity > config.sessionIdleMs) {
        db.run('DELETE FROM sessions WHERE token_hash = ?', hash);
        return null;
      }
      // Background polling marks the user as online but does not keep an idle session alive.
      const background = req.headers['x-background'] === '1';
      db.run('UPDATE sessions SET last_seen = ?, last_activity = ? WHERE token_hash = ?',
        time, background ? row.last_activity : time, hash);
      return { ...row, permissions: permissionsOf(row) };
    },

    destroy(req, res) {
      const token = parseCookies(req.headers.cookie)[COOKIE];
      if (token) db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
      res.setHeader('Set-Cookie', cookie(req, '', 0));
    },

    destroyForUser(userId, exceptHash = '') {
      db.run('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', userId, exceptHash);
    },
  };
}

/** Enforces authentication, CSRF, forced password change and role/permission for one route. */
export function authorize(user, req, rule) {
  if (!user) throw new HttpError(401, 'unauthenticated', 'انتهت الجلسة، سجّل الدخول من جديد');
  if (req.method !== 'GET' && !safeEqual(req.headers['x-csrf-token'] ?? '', user.csrf_token)) {
    throw new HttpError(403, 'csrf', 'تعذّر التحقق من الطلب، حدّث الصفحة وحاول مرة أخرى');
  }
  if (rule.allowPasswordChange) return;
  if (user.must_change_password) {
    throw new HttpError(403, 'password_change_required', 'يجب تغيير كلمة المرور أولًا');
  }
  if (rule.permission && !user.permissions.includes(rule.permission)) {
    throw new HttpError(403, 'forbidden', 'ليست لديك صلاحية لتنفيذ هذا الإجراء');
  }
}
