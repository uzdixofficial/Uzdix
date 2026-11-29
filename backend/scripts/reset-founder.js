// Creates a new temporary password for the founder (run on the server machine only).
import { loadConfig } from '../server/config.js';
import { openDatabase } from '../server/db.js';
import { hashPassword, randomToken } from '../server/lib/security.js';
import { writeLog } from '../server/lib/log.js';
import { seed } from '../server/seed.js';
import { migrate } from '../server/migrate.js';

const config = loadConfig();
const db = openDatabase(config);
migrate(db, config);
let credentials = seed(db, config);
if (!credentials) {
  const founder = db.get("SELECT * FROM users WHERE role = 'founder'");
  credentials = { username: founder.username, password: `Uz-${randomToken(9)}7` };
  db.run(`UPDATE users SET password_hash = ?, must_change_password = 1, active = 1,
          totp_enabled = 0, totp_secret = '', recovery_codes = '[]' WHERE id = ?`,
    hashPassword(credentials.password), founder.id);
  db.run('DELETE FROM sessions WHERE user_id = ?', founder.id);
  writeLog(db, { category: 'security', action: 'auth.founder_reset', target: founder.username });
}
console.log(`\nusername: ${credentials.username}\npassword: ${credentials.password}\n`);
db.close();
