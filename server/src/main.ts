import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, getLanUrls } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');

const port = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? '0.0.0.0';
const dataDir = process.env.DATA_DIR ?? path.join(rootDir, 'data');
const backupsDir = process.env.BACKUPS_DIR ?? path.join(rootDir, 'backups');
const dbPath = path.join(dataDir, 'stukoapp.db');
const pidPath = path.join(dataDir, 'stukoapp.pid');
const webDistDir = process.env.WEB_DIST_DIR ?? path.join(rootDir, 'web', 'dist');

function removeOwnPidFile(): void {
  try {
    if (!fs.existsSync(pidPath)) return;
    const content = fs.readFileSync(pidPath, 'utf8').trim();
    if (Number(content) === process.pid) {
      fs.unlinkSync(pidPath);
    }
  } catch {
    // ignore cleanup errors on exit
  }
}

const { app, db } = await createApp({
  dbPath,
  backupsDir,
  webDistDir,
  rootDir,
  port,
  enableMdns: true,
});

try {
  await app.listen({ port, host });
} catch (err) {
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'EADDRINUSE') {
    console.error('');
    console.error('==========================================================');
    console.error(`  StuKoApp läuft bereits auf Port ${port}`);
    console.error(`  (oder ein anderes Programm belegt Port ${port}).`);
    console.error(`  Bitte direkt im Browser öffnen: http://localhost:${port}`);
    console.error('  --------------------------------------------------------');
    console.error(`  StuKoApp is already running on port ${port}`);
    console.error(`  (or another program is using port ${port}).`);
    console.error(`  Please open in your browser:    http://localhost:${port}`);
    console.error('==========================================================');
    console.error('');
    await app.close();
    process.exit(1);
  }
  throw err;
}

fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(pidPath, `${process.pid}\n`, 'utf8');
process.on('exit', removeOwnPidFile);

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\nStuKoApp wird beendet (${signal}) / Shutting down StuKoApp (${signal})...`);
  removeOwnPidFile();
  const forceExit = setTimeout(() => process.exit(0), 1500);
  forceExit.unref();
  try {
    await app.close();
  } catch {
    // ignore close errors during shutdown
  }
  process.exit(0);
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

const alias = db.getSettings().networkAlias;
console.log('');
console.log('==================================================');
console.log('  StuKoApp Server läuft / Server is running');
console.log(`  Lokal / Local : http://localhost:${port}`);
if (alias) {
  console.log(`  Alias (mDNS)  : http://${alias}.local:${port}`);
}
for (const url of getLanUrls(port)) {
  console.log(`  Netzwerk / LAN: ${url}`);
}
console.log(`  Datenbank / DB: ${dbPath}`);
console.log('==================================================');
console.log('');
