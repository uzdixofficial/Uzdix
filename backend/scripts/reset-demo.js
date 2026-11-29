// Clears the demo and trial data before opening the store to customers.
//   node reset-demo.js
// A backup is taken first, and nothing is removed until you type the confirmation word.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { loadConfig } from '../server/config.js';
import { openDatabase } from '../server/db.js';
import { migrate } from '../server/migrate.js';
import { backupDir, createBackup } from '../server/lib/backup.js';
import { writeSettings } from '../server/lib/settings.js';
import { writeLog } from '../server/lib/log.js';

const WORD = 'امسح';
// Listed so that rows pointing at other rows are removed first.
const TABLES = [
  ['reviews', 'التقييمات (reviews)'],
  ['order_events', null],
  ['order_items', null],
  ['orders', 'الطلبات (orders)'],
  ['messages', null],
  ['conversations', 'محادثات العملاء (chats)'],
  ['stock_requests', 'طلبات «بلّغني» (stock requests)'],
  ['stock_movements', 'حركة المخزون (stock history)'],
  ['inventory', null],
  ['products', 'المنتجات ومخزونها (products)'],
  ['ads', 'الإعلانات (ads)'],
  ['coupons', 'أكواد الخصم (coupons)'],
  ['blocked_phones', 'الأرقام المحظورة (blocked phones)'],
];

const config = loadConfig();
const file = path.join(config.dataDir, 'store.db');
if (!fs.existsSync(file)) {
  console.error(`No database at ${file}\nمفيش قاعدة بيانات في المسار ده. شغّل الأمر على نفس السيرفر، وبنفس قيمة DATA_DIR.`);
  process.exit(1);
}
const db = openDatabase(config);
migrate(db, config);

console.log(`\n  Database / قاعدة البيانات: ${file}\n\n  هيتمسح (will be deleted):`);
for (const [table, label] of TABLES) {
  if (label) console.log(`    - ${label}: ${db.get(`SELECT COUNT(*) AS n FROM ${table}`).n}`);
}
console.log('    - الصور المرفوعة (uploaded images)');
console.log('\n  هيفضل (kept): حسابات الإدارة، إعدادات الموقع وصفحاته، وسجل النشاط.\n');

const answer = await new Promise((resolve) => {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  prompt.on('close', () => resolve(''));
  prompt.question(`  للتأكيد اكتب "${WORD}" واضغط Enter: `, (value) => { resolve(value); prompt.close(); });
});
// Some terminals add invisible direction marks around Arabic text.
if (answer.replace(/[‎‏‪-‮⁦-⁩]/g, '').trim() !== WORD) {
  console.log('\n  اتلغى، ومفيش حاجة اتمسحت. (Cancelled, nothing was changed.)\n');
  db.close();
  process.exit(1);
}

const backup = createBackup(db, config, 'before-reset');
db.transaction(() => {
  for (const [table] of TABLES) db.run(`DELETE FROM ${table}`);
  // Stops the demo catalogue from being created again on the next start.
  writeSettings(db, { seeded: true });
  writeLog(db, { category: 'admin', action: 'system.demo_reset', details: `نسخة احتياطية: ${backup}` });
});
for (const name of fs.readdirSync(config.uploadDir)) fs.rmSync(path.join(config.uploadDir, name), { recursive: true, force: true });
db.close();

console.log(`\n  تم المسح. المتجر دلوقتي فاضي وجاهز لمنتجاتك. (Done.)
  النسخة الاحتياطية: ${path.join(backupDir(config), backup)}
  للتراجع: npm run restore -- ${backup}   وبعدها أعد تشغيل السيرفر.\n`);
