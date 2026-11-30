import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { StuKoDatabase } from './db.js';

export const GITHUB_REPO = 'hagdervriese/StuKoApp';

export type InstallKind = 'portable' | 'git' | 'docker';

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  latestTag: string | null;
  releaseUrl: string | null;
  releaseNotes: string | null;
  assetName: string | null;
  assetDownloadUrl: string | null;
  assetSizeBytes: number | null;
  updateAvailable: boolean;
  installKind: InstallKind;
  canAutoUpdate: boolean;
}

export interface UpdateApplyResult {
  ok: true;
  updatedFrom: string;
  updatedTo: string;
  preUpdateBackup: string | null;
  filesUpdated: boolean;
}

/**
 * Reads the installed application version from root package.json.
 */
export function readAppVersion(rootDir?: string): string {
  if (!rootDir) return '0.1.0';
  try {
    const pkgPath = path.join(rootDir, 'package.json');
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    return parsed.version?.trim() || '0.1.0';
  } catch {
    return '0.1.0';
  }
}

/**
 * Compares two semver strings (e.g. "0.2.0" vs "0.1.3").
 * Returns >0 if a > b, <0 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]!
      .split('.')
      .map((n) => Number(n) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return da - db;
  }
  return 0;
}

export function detectInstallKind(rootDir?: string): InstallKind {
  if (fs.existsSync('/.dockerenv')) return 'docker';
  if (rootDir && fs.existsSync(path.join(rootDir, '.git'))) return 'git';
  return 'portable';
}

export function expectedAssetNameForPlatform(platform: NodeJS.Platform = process.platform): string | null {
  if (platform === 'win32') return 'StuKoApp-Windows-x64.zip';
  if (platform === 'linux') return 'StuKoApp-Linux-x64.tar.gz';
  return null;
}

interface GitHubReleaseApi {
  tag_name?: string;
  html_url?: string;
  body?: string;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
    size?: number;
  }>;
}

export async function checkForGitHubUpdate(options: {
  rootDir?: string;
  currentVersion: string;
  platform?: NodeJS.Platform;
  fetchImpl?: typeof fetch;
}): Promise<UpdateCheckResult> {
  const fetchFn = options.fetchImpl ?? fetch;
  const platform = options.platform ?? process.platform;
  const installKind = detectInstallKind(options.rootDir);
  const wantedAsset = expectedAssetNameForPlatform(platform);

  const res = await fetchFn(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': `StuKoApp/${options.currentVersion}`,
    },
  });

  if (!res.ok) {
    throw new Error(`GITHUB_API_HTTP_${res.status}`);
  }

  const data = (await res.json()) as GitHubReleaseApi;
  const latestTag = data.tag_name ?? null;
  const latestVersion = latestTag ? latestTag.replace(/^v/i, '') : null;
  const updateAvailable = latestVersion
    ? compareSemver(latestVersion, options.currentVersion) > 0
    : false;

  const asset = wantedAsset
    ? (data.assets ?? []).find((a) => a.name === wantedAsset)
    : undefined;

  return {
    currentVersion: options.currentVersion,
    latestVersion,
    latestTag,
    releaseUrl: data.html_url ?? null,
    releaseNotes: data.body ?? null,
    assetName: asset?.name ?? null,
    assetDownloadUrl: asset?.browser_download_url ?? null,
    assetSizeBytes: asset?.size ?? null,
    updateAvailable,
    installKind,
    canAutoUpdate: installKind === 'portable' && Boolean(asset?.browser_download_url),
  };
}

function isTrustedGitHubUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'github.com' ||
        parsed.hostname.endsWith('.githubusercontent.com'))
    );
  } catch {
    return false;
  }
}

function copyDirectoryOverwrite(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirectoryOverwrite(srcPath, destPath);
    } else if (entry.isSymbolicLink()) {
      try {
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
        fs.symlinkSync(fs.readlinkSync(srcPath), destPath);
      } catch {
        // ignore symlink copy failure on Windows without privilege
      }
    } else {
      try {
        fs.copyFileSync(srcPath, destPath);
      } catch (err) {
        // On Windows, a currently executing runtime\node.exe may be locked (EBUSY/EPERM)
        const code = (err as NodeJS.ErrnoException).code;
        if (
          (code === 'EBUSY' || code === 'EPERM' || code === 'ETXTBSY') &&
          (entry.name === 'node.exe' || entry.name === 'node')
        ) {
          continue;
        }
        throw err;
      }
    }
  }
}

/**
 * Downloads the latest portable GitHub release bundle, verifies its structure,
 * creates a pre-update database backup, and updates all application files on disk
 * while leaving `data/` and `backups/` completely untouched.
 */
export async function applyGitHubUpdate(options: {
  rootDir: string;
  backupsDir?: string;
  db: StuKoDatabase;
  currentVersion: string;
  platform?: NodeJS.Platform;
  fetchImpl?: typeof fetch;
}): Promise<UpdateApplyResult> {
  const platform = options.platform ?? process.platform;
  const check = await checkForGitHubUpdate({
    rootDir: options.rootDir,
    currentVersion: options.currentVersion,
    platform,
    fetchImpl: options.fetchImpl,
  });

  if (check.installKind !== 'portable') {
    throw new Error(`AUTO_UPDATE_DISABLED_FOR_${check.installKind.toUpperCase()}`);
  }
  if (!check.latestVersion || !check.assetDownloadUrl || !check.assetName) {
    throw new Error('NO_RELEASE_ASSET_FOUND');
  }
  if (!isTrustedGitHubUrl(check.assetDownloadUrl)) {
    throw new Error('UNTRUSTED_DOWNLOAD_URL');
  }

  // 1) Safety backup of live SQLite database before touching any files
  let preUpdateBackup: string | null = null;
  if (options.backupsDir && options.db.dbPath !== ':memory:') {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const backupName = `stukoapp-before-update-${check.latestTag ?? 'latest'}-${stamp}.db`;
    options.db.createBackupSnapshot(path.join(options.backupsDir, backupName));
    preUpdateBackup = backupName;
  }

  // 2) Download archive to temp directory
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stukoapp-update-'));
  try {
    const archivePath = path.join(tmpDir, check.assetName);
    const extractDir = path.join(tmpDir, 'extracted');
    fs.mkdirSync(extractDir, { recursive: true });

    const fetchFn = options.fetchImpl ?? fetch;
    const dl = await fetchFn(check.assetDownloadUrl, {
      headers: { 'User-Agent': `StuKoApp/${options.currentVersion}` },
      redirect: 'follow',
    });
    if (!dl.ok) {
      throw new Error(`DOWNLOAD_HTTP_${dl.status}`);
    }
    const arrayBuf = await dl.arrayBuffer();
    fs.writeFileSync(archivePath, Buffer.from(arrayBuf));

    // 3) Extract archive cleanly
    if (check.assetName.endsWith('.tar.gz')) {
      execFileSync('tar', ['-xzf', archivePath, '-C', extractDir], { stdio: 'ignore' });
    } else if (check.assetName.endsWith('.zip')) {
      if (platform === 'win32') {
        execFileSync(
          'powershell',
          [
            '-NoProfile',
            '-Command',
            `Expand-Archive -Path '${archivePath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
          ],
          { stdio: 'ignore' },
        );
      } else {
        execFileSync('unzip', ['-qo', archivePath, '-d', extractDir], { stdio: 'ignore' });
      }
    } else {
      throw new Error('UNSUPPORTED_ARCHIVE_FORMAT');
    }

    // Locate extracted StuKoApp root
    const candidateRoot = fs.existsSync(path.join(extractDir, 'StuKoApp', 'package.json'))
      ? path.join(extractDir, 'StuKoApp')
      : extractDir;

    // 4) Verify extracted bundle integrity before overwriting anything on disk
    const requiredPaths = [
      path.join(candidateRoot, 'package.json'),
      path.join(candidateRoot, 'server', 'dist', 'main.js'),
      path.join(candidateRoot, 'web', 'dist', 'index.html'),
    ];
    for (const reqPath of requiredPaths) {
      if (!fs.existsSync(reqPath)) {
        throw new Error('INVALID_UPDATE_BUNDLE');
      }
    }

    // 5) Overwrite ONLY application directories/files — NEVER touch data/ or backups/
    const dirsToUpdate = ['packages', 'server', 'web', 'node_modules', 'runtime'];
    for (const dir of dirsToUpdate) {
      const src = path.join(candidateRoot, dir);
      if (fs.existsSync(src)) {
        copyDirectoryOverwrite(src, path.join(options.rootDir, dir));
      }
    }

    const filesToUpdate = [
      'package.json',
      'LICENSE',
      'ANLEITUNG.md',
      'StuKoApp-starten.bat',
      'StuKoApp-starten.sh',
      'StuKoApp-stoppen.bat',
      'StuKoApp-stoppen.sh',
      'StuKoApp.ico',
      'stukoapp.png',
    ];
    for (const file of filesToUpdate) {
      const src = path.join(candidateRoot, file);
      if (fs.existsSync(src)) {
        const dest = path.join(options.rootDir, file);
        fs.copyFileSync(src, dest);
        if (file.endsWith('.sh') && platform !== 'win32') {
          fs.chmodSync(dest, 0o755);
        }
      }
    }

    return {
      ok: true,
      updatedFrom: options.currentVersion,
      updatedTo: check.latestVersion,
      preUpdateBackup,
      filesUpdated: true,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
