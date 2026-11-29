// Restores a backup. Stop the server first.
//   npm run restore               lists the available copies
//   npm run restore -- <name>     restores one of them
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../server/config.js';
import { openDatabase } from '../server/db.js';
import { backupDir, createBackup, listBackups } from '../server/lib/backup.js';

const config = loadConfig();
const wanted = process.argv[2];
const backups = listBackups(config);

if (!wanted || !backups.some((b) => b.name === wanted)) {
  if (wanted) console.error(`No backup named "${wanted}".`);
  console.log(backups.length ? backups.map((b) => b.name).join('\n') : 'There are no backups yet.');
  process.exit(wanted ? 1 : 0);
}

// Keep a copy of the current state, so a restore can itself be undone.
const db = openDatabase(config);
const safety = createBackup(db, config, 'before-restore');
db.close();

const source = path.join(backupDir(config), wanted);
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(path.join(config.dataDir, `store.db${suffix}`), { force: true });
fs.copyFileSync(path.join(source, 'store.db'), path.join(config.dataDir, 'store.db'));
fs.cpSync(path.join(source, 'uploads'), config.uploadDir, { recursive: true });
console.log(`Restored "${wanted}". The previous state was saved as "${safety}".`);
