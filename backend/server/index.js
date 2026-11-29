import path from 'node:path';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Uzdix Store needs Node.js 22.13 or newer (found ${process.versions.node}). Download it from https://nodejs.org`);
  process.exit(1);
}

// Imported after the version check so older Node versions get the message above.
const { createApp } = await import('./app.js');
const { scheduleBackups } = await import('./lib/backup.js');
const { server, db, config, founderCredentials } = createApp();

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${config.port} is busy. Start with another one, e.g. PORT=4000`
    : error);
  process.exit(1);
});

server.listen(config.port, config.host, () => {
  scheduleBackups(db, config);
  // On Railway, anything outside a volume is erased by the next deployment.
  const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH;
  if (config.onRailway && (!volume || path.relative(volume, path.resolve(config.dataDir)).startsWith('..'))) {
    console.warn(`\n  WARNING: data is stored in ${config.dataDir}, which is not on a Railway volume.`
      + '\n  It will be lost on the next deployment. Add a volume and point DATA_DIR at it.\n');
  }
  const address = `http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`;
  console.log(`\n  Uzdix Store   ${address}\n  Dashboard   ${address}/admin/login\n`);
  if (founderCredentials) {
    console.log('  ┌─ Founder account created (shown only once) ─────────');
    console.log(`  │ username: ${founderCredentials.username}`);
    console.log(`  │ password: ${founderCredentials.password}`);
    console.log('  └─ You will be asked to change it on first login ─────\n');
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { server.closeAllConnections(); server.close(() => process.exit(0)); });
}
