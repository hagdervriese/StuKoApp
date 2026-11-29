import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type AutostartMode = 'windows-startup' | 'linux-systemd-user' | 'macos-launchagent' | 'docker' | 'unsupported';

export interface AutostartStatus {
  supported: boolean;
  enabled: boolean;
  platform: string;
  mode: AutostartMode;
  targetPath: string | null;
}

export interface AutostartOptions {
  rootDir: string;
  port: number;
  platform?: NodeJS.Platform;
  homeDir?: string;
  appDataDir?: string;
  execPath?: string;
  isDocker?: boolean;
  runSystemctl?: boolean;
}

function escapeVbsString(value: string): string {
  return value.replace(/"/g, '""');
}

export class AutostartManager {
  private readonly rootDir: string;
  private readonly port: number;
  private readonly platform: NodeJS.Platform;
  private readonly homeDir: string;
  private readonly appDataDir: string;
  private readonly execPath: string;
  private readonly isDocker: boolean;
  private readonly runSystemctl: boolean;

  constructor(options: AutostartOptions) {
    this.rootDir = options.rootDir;
    this.port = options.port;
    this.platform = options.platform ?? process.platform;
    this.homeDir = options.homeDir ?? os.homedir();
    this.appDataDir =
      options.appDataDir ?? process.env.APPDATA ?? path.join(this.homeDir, 'AppData', 'Roaming');
    this.execPath = options.execPath ?? process.execPath;
    this.isDocker = options.isDocker ?? fs.existsSync('/.dockerenv');
    this.runSystemctl = options.runSystemctl ?? true;
  }

  private getWindowsVbsPath(): string {
    return path.join(
      this.appDataDir,
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Startup',
      'StuKoApp.vbs',
    );
  }

  private getLinuxServicePaths(): { unitFile: string; wantsLink: string } {
    const base = path.join(this.homeDir, '.config', 'systemd', 'user');
    return {
      unitFile: path.join(base, 'stukoapp.service'),
      wantsLink: path.join(base, 'default.target.wants', 'stukoapp.service'),
    };
  }

  private getMacPlistPath(): string {
    return path.join(this.homeDir, 'Library', 'LaunchAgents', 'org.stukoapp.server.plist');
  }

  private resolveNodeExecutable(): string {
    if (this.platform === 'win32') {
      const bundled = path.join(this.rootDir, 'runtime', 'node.exe');
      if (fs.existsSync(bundled)) return bundled;
    } else {
      const bundled = path.join(this.rootDir, 'runtime', 'node');
      if (fs.existsSync(bundled)) return bundled;
    }
    return this.execPath;
  }

  private resolveServerEntry(): string {
    return path.join(this.rootDir, 'server', 'dist', 'main.js');
  }

  getStatus(): AutostartStatus {
    if (this.isDocker) {
      return {
        supported: false,
        enabled: true,
        platform: this.platform,
        mode: 'docker',
        targetPath: null,
      };
    }

    if (this.platform === 'win32') {
      const target = this.getWindowsVbsPath();
      return {
        supported: true,
        enabled: fs.existsSync(target),
        platform: this.platform,
        mode: 'windows-startup',
        targetPath: target,
      };
    }

    if (this.platform === 'linux') {
      const { unitFile, wantsLink } = this.getLinuxServicePaths();
      return {
        supported: true,
        enabled: fs.existsSync(unitFile) && fs.existsSync(wantsLink),
        platform: this.platform,
        mode: 'linux-systemd-user',
        targetPath: unitFile,
      };
    }

    if (this.platform === 'darwin') {
      const plist = this.getMacPlistPath();
      return {
        supported: true,
        enabled: fs.existsSync(plist),
        platform: this.platform,
        mode: 'macos-launchagent',
        targetPath: plist,
      };
    }

    return {
      supported: false,
      enabled: false,
      platform: this.platform,
      mode: 'unsupported',
      targetPath: null,
    };
  }

  setEnabled(enabled: boolean): AutostartStatus {
    if (this.isDocker) {
      return this.getStatus();
    }

    if (this.platform === 'win32') {
      const target = this.getWindowsVbsPath();
      if (enabled) {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const nodeBin = this.resolveNodeExecutable();
        const entry = this.resolveServerEntry();
        const vbs = [
          'Set WshShell = CreateObject("WScript.Shell")',
          `WshShell.CurrentDirectory = "${escapeVbsString(this.rootDir)}"`,
          `WshShell.Environment("PROCESS")("PORT") = "${this.port}"`,
          `WshShell.Run """${escapeVbsString(nodeBin)}"" ""${escapeVbsString(entry)}""", 0, False`,
          '',
        ].join('\r\n');
        fs.writeFileSync(target, vbs, 'utf8');
      } else if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
      return this.getStatus();
    }

    if (this.platform === 'linux') {
      const { unitFile, wantsLink } = this.getLinuxServicePaths();
      if (enabled) {
        fs.mkdirSync(path.dirname(unitFile), { recursive: true });
        fs.mkdirSync(path.dirname(wantsLink), { recursive: true });
        const nodeBin = this.resolveNodeExecutable();
        const entry = this.resolveServerEntry();
        const unit = [
          '[Unit]',
          'Description=StuKoApp Working-Time Server',
          'After=network-online.target',
          '',
          '[Service]',
          'Type=simple',
          `WorkingDirectory=${this.rootDir}`,
          `Environment=PORT=${this.port}`,
          `ExecStart="${nodeBin}" "${entry}"`,
          'Restart=on-failure',
          'RestartSec=5',
          '',
          '[Install]',
          'WantedBy=default.target',
          '',
        ].join('\n');
        fs.writeFileSync(unitFile, unit, 'utf8');

        let enabledViaSystemctl = false;
        if (this.runSystemctl) {
          try {
            execFileSync('systemctl', ['--user', 'daemon-reload'], { stdio: 'ignore' });
            execFileSync('systemctl', ['--user', 'enable', 'stukoapp.service'], {
              stdio: 'ignore',
            });
            enabledViaSystemctl = true;
          } catch {
            enabledViaSystemctl = false;
          }
          // Best-effort: enable lingering so the user service starts at boot even before login
          try {
            execFileSync('loginctl', ['enable-linger'], { stdio: 'ignore' });
          } catch {
            // ignore if polkit requires sudo
          }
        }
        if (!enabledViaSystemctl && !fs.existsSync(wantsLink)) {
          fs.symlinkSync(unitFile, wantsLink);
        }
      } else {
        if (this.runSystemctl) {
          try {
            execFileSync('systemctl', ['--user', 'disable', 'stukoapp.service'], {
              stdio: 'ignore',
            });
          } catch {
            // ignore if user systemd bus is unavailable
          }
        }
        if (fs.existsSync(wantsLink)) fs.unlinkSync(wantsLink);
        if (fs.existsSync(unitFile)) fs.unlinkSync(unitFile);
        if (this.runSystemctl) {
          try {
            execFileSync('systemctl', ['--user', 'daemon-reload'], { stdio: 'ignore' });
          } catch {
            // ignore
          }
        }
      }
      return this.getStatus();
    }

    if (this.platform === 'darwin') {
      const plist = this.getMacPlistPath();
      if (enabled) {
        fs.mkdirSync(path.dirname(plist), { recursive: true });
        const nodeBin = this.resolveNodeExecutable();
        const entry = this.resolveServerEntry();
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>org.stukoapp.server</string>
  <key>WorkingDirectory</key><string>${this.rootDir}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${nodeBin}</string>
    <string>${entry}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict><key>PORT</key><string>${this.port}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
`;
        fs.writeFileSync(plist, xml, 'utf8');
      } else if (fs.existsSync(plist)) {
        fs.unlinkSync(plist);
      }
      return this.getStatus();
    }

    return this.getStatus();
  }
}
