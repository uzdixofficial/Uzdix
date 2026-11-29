import { now } from '../db.js';

/** Records who did what. `category` "security" entries are visible to the founder only. */
export function writeLog(db, { user, ip = '', category = 'admin', action, target = '', details = '' }) {
  db.run(`INSERT INTO logs (created_at,actor_id,actor_name,actor_role,category,action,target,details,ip)
          VALUES (?,?,?,?,?,?,?,?,?)`,
  now(), user?.id ?? null, user?.display_name ?? 'غير مسجّل', user?.role ?? 'guest',
  category, action, String(target), String(details).slice(0, 1000), ip);
}
