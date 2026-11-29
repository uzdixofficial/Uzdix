/** Copies of the database and uploaded images, kept in backend/data/backups. */
import fs from 'node:fs';
import path from 'node:path';

const KEEP = { auto: 14, manual: 20, 'before-reset': 5 };
export const BACKUP_NAME = /^(auto|manual|before-restore|before-reset)-\d{8}-\d{9}$/;
export const backupDir = (config) => path.join(config.dataDir, 'backups');

const stamp = (date = new Date()) => date.toISOString().replace(/[-:.Z]/g, '').replace('T', '-');

const sizeOf = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
  const full = path.join(dir, entry.name);
  return sum + (entry.isDirectory() ? sizeOf(full) : fs.statSync(full).size);
}, 0);

export function listBackups(config) {
  const dir = backupDir(config);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => BACKUP_NAME.test(name) && fs.existsSync(path.join(dir, name, 'store.db')))
    .map((name) => {
      const full = path.join(dir, name);
      return { name, kind: name.replace(/-\d{8}-\d{9}$/, ''), createdAt: fs.statSync(path.join(full, 'store.db')).mtime.toISOString(), size: sizeOf(full) };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name));
}

export function createBackup(db, config, kind = 'manual') {
  const name = `${kind}-${stamp()}`;
  const target = path.join(backupDir(config), name);
  fs.mkdirSync(target, { recursive: true });
  db.exec(`VACUUM INTO '${path.join(target, 'store.db').replaceAll("'", "''")}'`);
  fs.cpSync(config.uploadDir, path.join(target, 'uploads'), { recursive: true });
  const same = listBackups(config).filter((b) => b.kind === kind);
  for (const old of same.slice(KEEP[kind] ?? KEEP.manual)) {
    fs.rmSync(path.join(backupDir(config), old.name), { recursive: true, force: true });
  }
  return name;
}

/** One automatic copy a day while the server runs (checked at start and then hourly). */
export function scheduleBackups(db, config) {
  const run = () => {
    try {
      const latest = listBackups(config).find((b) => b.kind === 'auto');
      if (!latest || Date.now() - Date.parse(latest.createdAt) > 23.5 * 60 * 60_000) createBackup(db, config, 'auto');
    } catch (error) {
      console.error('Automatic backup failed:', error.message);
    }
  };
  run();
  const timer = setInterval(run, 60 * 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
