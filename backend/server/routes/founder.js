import { ACTIVE_STATUSES, PERMISSIONS } from '../config.js';
import { restockOrder, uncountSales } from '../lib/orders.js';
import { releaseCoupon } from '../lib/coupons.js';
import { GOVERNORATES, shippingTable } from '../lib/governorates.js';
import { createBackup, listBackups } from '../lib/backup.js';
import { sendTelegram } from '../lib/notify.js';
import { now } from '../db.js';
import { HttpError, invalid, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { hashPassword } from '../lib/security.js';
import { readSettings, writeSettings } from '../lib/settings.js';
import { writeLog } from '../lib/log.js';
import { checkPassword } from './auth.js';

/** Everything here requires the founder permission, which only the founder account holds. */
export function founderRoutes(router, { db, sessions, config }) {
  const only = { auth: { permission: 'founder' } };
  const cleanPermissions = (list) => PERMISSIONS.filter((p) => Array.isArray(list) && list.includes(p));
  const adminView = (u) => ({
    id: u.id, username: u.username, displayName: u.display_name, role: u.role, active: !!u.active,
    permissions: u.role === 'founder' ? PERMISSIONS : JSON.parse(u.permissions),
    mustChangePassword: !!u.must_change_password, twoFactor: !!u.totp_enabled, createdAt: u.created_at, lastLoginAt: u.last_login_at,
  });
  // The founder account itself can never be edited or removed through these routes.
  const findAdmin = (id) => {
    const row = db.get("SELECT * FROM users WHERE id = ? AND role = 'admin'", Number(id));
    if (!row) throw notFound('المشرف غير موجود');
    return row;
  };

  router.get('/api/founder/admins', () => ({
    admins: db.all("SELECT * FROM users ORDER BY role = 'founder' DESC, id").map(adminView),
  }), only);

  router.post('/api/founder/admins', ({ body, user, ip }) => {
    const username = v.text(body.username, { field: 'username', label: 'اسم المستخدم', min: 3, max: 30 });
    if (!/^[A-Za-z0-9_.-]+$/.test(username)) {
      throw invalid('اسم المستخدم: حروف إنجليزية وأرقام و _ . - فقط', { username: 'format' });
    }
    if (db.get('SELECT 1 FROM users WHERE username = ?', username)) {
      throw invalid('اسم المستخدم مستخدم بالفعل', { username: 'taken' });
    }
    const displayName = v.text(body.displayName, { field: 'displayName', label: 'الاسم الداخلي', min: 2, max: 60 });
    const password = checkPassword(body.password);
    const permissions = cleanPermissions(body.permissions);
    const { lastInsertRowid } = db.run(
      `INSERT INTO users (username,display_name,password_hash,role,permissions,created_at) VALUES (?,?,?,'admin',?,?)`,
      username, displayName, hashPassword(password), JSON.stringify(permissions), now());
    writeLog(db, { user, ip, category: 'security', action: 'admin.create', target: username, details: permissions.join(', ') });
    return { admin: adminView(findAdmin(lastInsertRowid)) };
  }, only);

  router.patch('/api/founder/admins/:id', ({ params, body, user, ip }) => {
    const admin = findAdmin(params.id);
    const changes = [];
    if (body.displayName !== undefined) {
      const name = v.text(body.displayName, { field: 'displayName', label: 'الاسم الداخلي', min: 2, max: 60 });
      if (name !== admin.display_name) { db.run('UPDATE users SET display_name = ? WHERE id = ?', name, admin.id); changes.push('الاسم'); }
    }
    if (body.password) {
      db.run('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', hashPassword(checkPassword(body.password)), admin.id);
      sessions.destroyForUser(admin.id);
      changes.push('إعادة تعيين كلمة المرور');
    }
    if (body.permissions !== undefined) {
      const next = JSON.stringify(cleanPermissions(body.permissions));
      if (next !== admin.permissions) {
        db.run('UPDATE users SET permissions = ? WHERE id = ?', next, admin.id);
        changes.push(`الصلاحيات: ${JSON.parse(next).join(', ') || 'لا شيء'}`);
      }
    }
    if (typeof body.active === 'boolean' && body.active !== !!admin.active) {
      db.run('UPDATE users SET active = ? WHERE id = ?', body.active ? 1 : 0, admin.id);
      if (!body.active) sessions.destroyForUser(admin.id);
      changes.push(body.active ? 'تفعيل الحساب' : 'إيقاف الحساب');
    }
    if (body.disableTwoFactor === true && admin.totp_enabled) {
      db.run("UPDATE users SET totp_enabled = 0, totp_secret = '', recovery_codes = '[]' WHERE id = ?", admin.id);
      sessions.destroyForUser(admin.id);
      changes.push('إيقاف التحقق بخطوتين');
    }
    if (changes.length) writeLog(db, { user, ip, category: 'security', action: 'admin.update', target: admin.username, details: changes.join('، ') });
    return { admin: adminView(findAdmin(admin.id)) };
  }, only);

  router.delete('/api/founder/admins/:id', ({ params, user, ip }) => {
    const admin = findAdmin(params.id);
    db.run('DELETE FROM users WHERE id = ?', admin.id);
    writeLog(db, { user, ip, category: 'security', action: 'admin.delete', target: admin.username });
    return { ok: true };
  }, only);

  router.delete('/api/founder/orders/:code', ({ params, user, ip }) => db.transaction(() => {
    const row = db.get('SELECT * FROM orders WHERE code = ?', String(params.code).toUpperCase());
    if (!row) throw notFound('الطلب غير موجود');
    // An order still on its way gives its pieces back. Delivered and closed orders already settled theirs.
    if (ACTIVE_STATUSES.includes(row.status) && row.status !== 'delivered') {
      restockOrder(db, row, user, 'order_return');
      uncountSales(db, row);
      releaseCoupon(db, row.coupon_code);
    }
    db.run('DELETE FROM orders WHERE id = ?', row.id);
    writeLog(db, { user, ip, action: 'order.delete', target: row.code, details: `${row.customer_name} — ${row.total / 100}` });
    return { ok: true };
  }), only);

  // The bot token is write-only: the dashboard learns whether one is saved, never its value.
  const founderSettings = () => {
    const { telegramToken, seeded, ...settings } = readSettings(db);
    return { settings: { ...settings, telegramTokenSet: !!telegramToken }, governorates: shippingTable(settings) };
  };
  const save = (user, ip, next, what) => {
    const before = readSettings(db);
    writeSettings(db, next);
    const changed = Object.keys(next).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(next[k]));
    writeLog(db, { user, ip, category: 'security', action: 'settings.update', target: what, details: changed.join(', ') || 'بدون تغييرات' });
    return founderSettings();
  };

  router.get('/api/founder/settings', founderSettings, only);

  router.put('/api/founder/settings', ({ body, user, ip }) => {
    const text = (key, label, max) => v.text(body[key], { field: key, label, max });
    const social = (key, label) => {
      const value = v.link(body[key], { field: key, label });
      if (value.startsWith('#')) throw invalid(`${label} يجب أن يبدأ بـ https://`, { [key]: 'format' });
      return value;
    };
    const current = readSettings(db);
    const whatsapp = v.westernDigits(body.whatsapp ?? current.whatsapp).replace(/[\s\-()+]/g, '');
    if (whatsapp && !/^\d{10,15}$/.test(whatsapp)) {
      throw invalid('رقم واتساب غير صحيح، اكتبه بكود الدولة مثل 201012345678', { whatsapp: 'format' });
    }
    const next = {
      whatsapp,
      requireConfirmation: body.requireConfirmation === undefined ? current.requireConfirmation
        : [true, 'true', 'on'].includes(body.requireConfirmation),
      deliveryFee: v.money(body.deliveryFee, { field: 'deliveryFee', label: 'رسوم التوصيل', max: 10000 }) / 100,
      freeDeliveryFrom: v.money(body.freeDeliveryFrom, { field: 'freeDeliveryFrom', label: 'حد التوصيل المجاني' }) / 100,
      contactPhone: text('contactPhone', 'الهاتف', 30),
      contactEmail: text('contactEmail', 'البريد', 80),
      contactAddress: text('contactAddress', 'العنوان', 120),
      instagram: social('instagram', 'رابط إنستجرام'),
      facebook: social('facebook', 'رابط فيسبوك'),
      tiktok: social('tiktok', 'رابط تيك توك'),
      announcement: text('announcement', 'شريط الإعلان', 140),
      lowStockThreshold: v.integer(body.lowStockThreshold, { field: 'lowStockThreshold', label: 'حد المخزون المنخفض', min: 1, max: 1000 }),
    };
    return save(user, ip, next, 'الإعدادات العامة');
  }, only);

  router.put('/api/founder/shipping', ({ body, user, ip }) => {
    const shipping = {};
    for (const { code, ar } of GOVERNORATES) {
      const row = body.areas?.[code];
      if (!row) continue;
      const fee = row.fee === '' || row.fee === null || row.fee === undefined ? null
        : v.money(row.fee, { field: code, label: `رسوم ${ar}`, max: 10000 }) / 100;
      const enabled = row.enabled !== false;
      if (fee !== null || !enabled) shipping[code] = { fee, enabled };
    }
    if (GOVERNORATES.every((g) => shipping[g.code]?.enabled === false)) throw invalid('فعّل محافظة واحدة على الأقل');
    return save(user, ip, { shipping }, 'الشحن');
  }, only);

  router.put('/api/founder/content', ({ body, user, ip }) => {
    const current = readSettings(db);
    const pages = Object.fromEntries(Object.keys(current.pages).map((key) => [key, Object.fromEntries(['ar', 'en'].map((language) => [
      language, v.text(body.pages?.[key]?.[language], { field: `${key}_${language}`, label: 'نص الصفحة', max: 6000, multiline: true }),
    ]))]));
    const guide = body.sizeGuide ?? {};
    if (!Array.isArray(guide.rows) || guide.rows.length > 12) throw invalid('جدول المقاسات حتى 12 صفًا');
    const rows = guide.rows.map((row) => Object.fromEntries(['size', 'chest', 'length', 'sleeve'].map((key) => [
      key, v.text(row?.[key], { field: 'sizeGuide', label: 'خانة جدول المقاسات', max: 20 }),
    ]))).filter((row) => row.size);
    if (guide.enabled && !rows.length) throw invalid('أضف مقاسًا واحدًا على الأقل قبل إظهار الجدول');
    const note = Object.fromEntries(['ar', 'en'].map((language) => [
      language, v.text(guide.note?.[language], { field: 'sizeGuide', label: 'ملاحظة الجدول', max: 200 }),
    ]));
    return save(user, ip, { pages, sizeGuide: { enabled: !!guide.enabled, rows, note } }, 'الصفحات وجدول المقاسات');
  }, { ...only, bodyLimit: 200 * 1024 });

  const telegramInput = (body) => {
    const current = readSettings(db);
    const token = String(body.token ?? '').trim() || current.telegramToken;
    const chatId = String(body.chatId ?? current.telegramChatId).trim();
    if (token && !/^\d{5,15}:[\w-]{30,60}$/.test(token)) throw invalid('رمز البوت غير صحيح، انسخه كما أرسله BotFather', { token: 'format' });
    if (chatId && !/^(-?\d{5,20}|@\w{5,32})$/.test(chatId)) throw invalid('رقم المحادثة (Chat ID) غير صحيح', { chatId: 'format' });
    return { token, chatId };
  };

  router.put('/api/founder/notifications', ({ body, user, ip }) => {
    const { token, chatId } = body.clear ? { token: '', chatId: '' } : telegramInput(body);
    const enabled = !body.clear && !!body.enabled;
    if (enabled && (!token || !chatId)) throw invalid('أدخل رمز البوت ورقم المحادثة قبل التفعيل');
    return save(user, ip, { telegramEnabled: enabled, telegramToken: token, telegramChatId: chatId }, 'الإشعارات');
  }, only);

  router.post('/api/founder/notifications/test', async ({ body }) => {
    const { token, chatId } = telegramInput(body);
    if (!token || !chatId) throw invalid('أدخل رمز البوت ورقم المحادثة أولًا');
    try {
      await sendTelegram(config, token, chatId, '✅ إشعارات Uzdix شغالة');
    } catch (error) {
      throw new HttpError(502, 'telegram', error.message);
    }
    return { ok: true };
  }, only);

  router.get('/api/founder/backups', () => ({ backups: listBackups(config) }), only);

  router.post('/api/founder/backups', ({ user, ip }) => {
    const name = createBackup(db, config, 'manual');
    writeLog(db, { user, ip, category: 'security', action: 'backup.create', target: name });
    return { backups: listBackups(config) };
  }, only);

  router.get('/api/founder/activity', () => {
    const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    const count = (sql, ...args) => db.get(sql, ...args).n;
    return {
      last24h: {
        actions: count("SELECT COUNT(*) AS n FROM logs WHERE created_at > ? AND category = 'admin'", since),
        logins: count("SELECT COUNT(*) AS n FROM logs WHERE created_at > ? AND action = 'auth.login'", since),
        failed: count("SELECT COUNT(*) AS n FROM logs WHERE created_at > ? AND action = 'auth.failed'", since),
        orders: count('SELECT COUNT(*) AS n FROM orders WHERE created_at > ?', since),
      },
      byActor: db.all(`SELECT actor_name AS actor, COUNT(*) AS actions, MAX(created_at) AS lastAt FROM logs
                       WHERE actor_id IS NOT NULL GROUP BY actor_id ORDER BY lastAt DESC`),
      sessions: db.all(`SELECT u.id AS userId, u.display_name AS name, u.role, s.ip, s.user_agent AS agent, s.last_seen AS lastSeen
                        FROM sessions s JOIN users u ON u.id = s.user_id ORDER BY s.last_seen DESC`),
    };
  }, only);

  router.delete('/api/founder/sessions/:userId', ({ params, user, ip }) => {
    if (Number(params.userId) === user.id) throw new HttpError(409, 'self', 'استخدم زر تسجيل الخروج لإنهاء جلستك');
    const admin = findAdmin(params.userId);
    sessions.destroyForUser(admin.id);
    writeLog(db, { user, ip, category: 'security', action: 'admin.signout', target: admin.username });
    return { ok: true };
  }, only);
}
