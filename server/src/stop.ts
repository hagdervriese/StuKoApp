import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface StopOptions {
  rootDir?: string;
  dataDir?: string;
  platform?: NodeJS.Platform;
  checkSystemd?: boolean;
  allowProcessScanFallback?: boolean;
}

export interface StopResult {
  stopped: boolean;
  method: 'systemd' | 'pidfile' | 'process-scan' | 'none';
  stoppedPids: number[];
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    return code === 'EPERM';
  }
}

async function waitUntilDead(pid: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return !isProcessAlive(pid);
}

async function terminatePid(pid: number): Promise<boolean> {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  if (!isProcessAlive(pid)) return false;

  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    return false;
  }

  const dead = await waitUntilDead(pid, 3000);
  if (!dead) {
    try {
      process.kill(pid, 'SIGKILL');
      await waitUntilDead(pid, 1000);
    } catch {
      // ignore if already gone
    }
  }
  return true;
}

function stopLinuxSystemdUserService(): boolean {
  try {
    execFileSync('systemctl', ['--user', 'is-active', '--quiet', 'stukoapp.service'], {
      stdio: 'ignore',
    });
  } catch {
    return false;
  }

  try {
    execFileSync('systemctl', ['--user', 'stop', 'stukoapp.service'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function stopByProcessScan(platform: NodeJS.Platform): Promise<number[]> {
  const killed: number[] = [];
  if (platform === 'win32') {
    try {
      const psScript = [
        "$procs = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*server*dist*main.js*' -and $_.ProcessId -ne $PID }",
        'foreach ($p in $procs) { Write-Output $p.ProcessId; Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }',
      ].join('; ');
      const out = execFileSync('powershell', ['-NoProfile', '-Command', psScript], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      for (const line of out.split(/\r?\n/)) {
        const pid = Number(line.trim());
        if (Number.isInteger(pid) && pid > 0) killed.push(pid);
      }
    } catch {
      // ignore if powershell unavailable
    }
    return killed;
  }

  try {
    const out = execFileSync('pgrep', ['-f', 'server/dist/main.js'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    for (const line of out.split(/\r?\n/)) {
      const pid = Number(line.trim());
      if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) {
        if (await terminatePid(pid)) {
          killed.push(pid);
        }
      }
    }
  } catch {
    // pgrep exits with code 1 when no process matches
  }
  return killed;
}

export async function stopStuKoApp(options: StopOptions = {}): Promise<StopResult> {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = options.rootDir ?? path.resolve(__dirname, '..', '..');
  const dataDir = options.dataDir ?? process.env.DATA_DIR ?? path.join(rootDir, 'data');
  const pidPath = path.join(dataDir, 'stukoapp.pid');
  const platform = options.platform ?? process.platform;
  const checkSystemd = options.checkSystemd ?? true;
  const allowScan = options.allowProcessScanFallback ?? true;

  // 1) If Linux systemd user service is active, stop it cleanly via systemctl so it won't auto-restart
  if (platform === 'linux' && checkSystemd && stopLinuxSystemdUserService()) {
    try {
      if (fs.existsSync(pidPath)) fs.unlinkSync(pidPath);
    } catch {
      // ignore
    }
    return { stopped: true, method: 'systemd', stoppedPids: [] };
  }

  // 2) Check PID file written by server/dist/main.js
  if (fs.existsSync(pidPath)) {
    const raw = fs.readFileSync(pidPath, 'utf8').trim();
    const pid = Number(raw);
    const stopped = await terminatePid(pid);
    try {
      if (fs.existsSync(pidPath)) fs.unlinkSync(pidPath);
    } catch {
      // ignore
    }
    if (stopped) {
      return { stopped: true, method: 'pidfile', stoppedPids: [pid] };
    }
  }

  // 3) Fallback: scan for running server/dist/main.js processes (covers older versions without PID file)
  if (allowScan) {
    const killed = await stopByProcessScan(platform);
    if (killed.length > 0) {
      return { stopped: true, method: 'process-scan', stoppedPids: killed };
    }
  }

  return { stopped: false, method: 'none', stoppedPids: [] };
}

const invokedAsMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (invokedAsMain) {
  const result = await stopStuKoApp();
  if (result.stopped) {
    console.log('');
    console.log('==================================================');
    console.log('  StuKoApp wurde gestoppt / StuKoApp stopped.');
    if (result.method === 'systemd') {
      console.log('  (systemd-Dienst stukoapp.service beendet)');
    } else if (result.stoppedPids.length > 0) {
      console.log(`  (PID: ${result.stoppedPids.join(', ')})`);
    }
    console.log('==================================================');
    console.log('');
  } else {
    console.log('');
    console.log('StuKoApp läuft aktuell nicht / StuKoApp is not running.');
    console.log('');
  }
}
