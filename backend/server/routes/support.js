import { now } from '../db.js';
import { HttpError, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { publicMessage } from '../lib/serialize.js';
import { randomToken, sha256 } from '../lib/security.js';
import { writeLog } from '../lib/log.js';

const ONLINE_WINDOW_MS = 40_000;
const messageBody = (value) => v.text(value, { field: 'body', label: 'الرسالة', min: 1, max: 1500, multiline: true });

export function supportRoutes(router, { db, limit, notify }) {
  const supportOnline = () => !!db.get(
    `SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.last_seen > ? AND u.active = 1 AND (u.role = 'founder' OR u.permissions LIKE '%"support"%') LIMIT 1`,
    Date.now() - ONLINE_WINDOW_MS);

  // The customer's secret chat token is the only way into their conversation.
  const ownConversation = (req) => {
    const token = req.headers['x-chat-token'];
    const row = token && db.get('SELECT * FROM conversations WHERE token_hash = ?', sha256(String(token)));
    if (!row) throw new HttpError(404, 'no_conversation', 'المحادثة غير موجودة');
    return row;
  };

  const addMessage = (conversationId, sender, body, staffId = null) => {
    const time = now();
    const { lastInsertRowid } = db.run(
      'INSERT INTO messages (conversation_id,sender,staff_id,body,created_at) VALUES (?,?,?,?,?)',
      conversationId, sender, staffId, body, time);
    db.run(`UPDATE conversations SET last_message_at = ?,
              staff_unread = CASE WHEN ? = 'customer' THEN staff_unread + 1 ELSE 0 END,
              status = CASE WHEN ? = 'customer' THEN 'open' ELSE status END
            WHERE id = ?`, time, sender, sender, conversationId);
    return db.get('SELECT * FROM messages WHERE id = ?', lastInsertRowid);
  };

  router.get('/api/chat/status', () => ({ online: supportOnline() }));

  router.post('/api/chat/conversations', ({ body, ip }) => {
    limit(`chat-new:${ip}`, 6, 60 * 60_000, 'تم فتح محادثات كثيرة، حاول لاحقًا');
    const name = v.text(body.name, { field: 'name', label: 'الاسم', min: 2, max: 60 });
    const message = messageBody(body.body);
    const token = randomToken();
    const result = db.transaction(() => {
      const time = now();
      const { lastInsertRowid } = db.run(
        'INSERT INTO conversations (token_hash,customer_name,created_at,last_message_at) VALUES (?,?,?,?)',
        sha256(token), name, time, time);
      const row = addMessage(lastInsertRowid, 'customer', message);
      return { token, messages: [publicMessage(row)] };
    });
    notify(`💬 محادثة جديدة في خدمة العملاء من ${name}`);
    return result;
  });

  router.get('/api/chat/messages', ({ req, query }) => {
    const conversation = ownConversation(req);
    const after = Number(query.get('after')) || 0;
    return {
      online: supportOnline(),
      name: conversation.customer_name,
      status: conversation.status,
      messages: db.all('SELECT * FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id LIMIT 500',
        conversation.id, after).map(publicMessage),
    };
  });

  router.post('/api/chat/messages', ({ req, body, ip }) => {
    limit(`chat:${ip}`, 25, 60_000, 'أنت ترسل بسرعة كبيرة، انتظر قليلًا');
    const conversation = ownConversation(req);
    return { message: publicMessage(addMessage(conversation.id, 'customer', messageBody(body.body))) };
  });

  // ───── Staff side ─────
  const perm = { auth: { permission: 'support' } };
  const find = (id) => {
    const row = db.get('SELECT * FROM conversations WHERE id = ?', Number(id));
    if (!row) throw notFound('المحادثة غير موجودة');
    return row;
  };
  const summary = (c) => ({
    id: c.id, customerName: c.customer_name, status: c.status, unread: c.staff_unread,
    createdAt: c.created_at, lastMessageAt: c.last_message_at,
  });

  router.get('/api/admin/conversations', ({ query }) => {
    const filter = query.get('filter') ?? 'all';
    const search = (query.get('q') ?? '').trim().toLowerCase();
    const rows = db.all(`SELECT c.*, (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY id DESC LIMIT 1) AS preview
                         FROM conversations c ORDER BY c.last_message_at DESC LIMIT 500`);
    return {
      conversations: rows
        .filter((c) => (filter === 'unread' ? c.staff_unread > 0 : filter === 'all' || c.status === filter))
        .filter((c) => !search || c.customer_name.toLowerCase().includes(search) || c.preview?.toLowerCase().includes(search))
        .map((c) => ({ ...summary(c), preview: c.preview ?? '' })),
    };
  }, perm);

  router.get('/api/admin/conversations/:id', ({ params }) => {
    const conversation = find(params.id);
    const messages = db.all(`SELECT m.*, u.display_name FROM messages m LEFT JOIN users u ON u.id = m.staff_id
                             WHERE conversation_id = ? ORDER BY m.id`, conversation.id)
      .map((m) => ({ ...publicMessage(m), internalAuthor: m.display_name ?? null }));
    return { conversation: summary(conversation), messages };
  }, perm);

  router.post('/api/admin/conversations/:id/messages', ({ params, body, user, ip }) => {
    const conversation = find(params.id);
    // The public identity is decided here from the account role; the client cannot choose it.
    const sender = user.role === 'founder' ? 'founder' : 'support';
    const row = addMessage(conversation.id, sender, messageBody(body.body), user.id);
    writeLog(db, { user, ip, action: 'support.reply', target: `محادثة #${conversation.id}`, details: conversation.customer_name });
    return { message: { ...publicMessage(row), internalAuthor: user.display_name } };
  }, perm);

  router.patch('/api/admin/conversations/:id', ({ params, body, user, ip }) => {
    const conversation = find(params.id);
    if (typeof body.read === 'boolean') {
      db.run('UPDATE conversations SET staff_unread = ? WHERE id = ?',
        body.read ? 0 : Math.max(conversation.staff_unread, 1), conversation.id);
    }
    if (body.status !== undefined) {
      if (!['open', 'closed'].includes(body.status)) throw notFound('حالة غير معروفة');
      db.run('UPDATE conversations SET status = ? WHERE id = ?', body.status, conversation.id);
      writeLog(db, { user, ip, action: `support.${body.status === 'closed' ? 'close' : 'reopen'}`, target: `محادثة #${conversation.id}`, details: conversation.customer_name });
    }
    return { conversation: summary(find(params.id)) };
  }, perm);
}
