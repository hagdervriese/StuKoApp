import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import {
  calculateMonth,
  type CompanySettings,
  type DailyEntryInput,
  type Locale,
  type MonthlyContractTerms,
  type YearOpeningBalances,
} from '@stukoapp/core';
import { generateSessionToken, hashPassword, sessionExpiryIso, verifyPassword } from './auth.js';
import { AutostartManager } from './autostart.js';
import { StuKoDatabase, type UserRecord, type UserRole } from './db.js';
import { buildPayrollCsv, buildPayrollExcelBuffer } from './export.js';
import { MdnsAliasAdvertiser, sanitizeNetworkAlias } from './mdns.js';
import { parseStuKoOds } from './odsImport.js';
import { StuKoService, resolveContractForMonth } from './service.js';
import { applyGitHubUpdate, checkForGitHubUpdate, readAppVersion } from './updater.js';

const SESSION_COOKIE = 'stukoapp_session';

export interface CreateAppOptions {
  dbPath: string;
  backupsDir?: string;
  webDistDir?: string;
  rootDir?: string;
  port?: number;
  enableMdns?: boolean;
  autostartManager?: AutostartManager;
}

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: UserRecord | null;
  }
}

export function getLanUrls(port: number): string[] {
  const urls: string[] = [];
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const addr of entries) {
      if (addr.family === 'IPv4' && !addr.internal) {
        urls.push(`http://${addr.address}:${port}`);
      }
    }
  }
  return urls;
}

export interface StuKoAppContext {
  app: FastifyInstance;
  db: StuKoDatabase;
  service: StuKoService;
}

export async function createApp(options: CreateAppOptions): Promise<StuKoAppContext> {
  const db = new StuKoDatabase(options.dbPath);
  const service = new StuKoService(db);
  const port = options.port ?? 8080;
  const appVersion = readAppVersion(options.rootDir);
  const mdns = new MdnsAliasAdvertiser();
  const autostart =
    options.autostartManager ??
    (options.rootDir ? new AutostartManager({ rootDir: options.rootDir, port }) : null);

  const syncMdns = () => {
    if (!options.enableMdns) return;
    const s = db.getSettings();
    mdns.updateAlias(s.networkAlias ?? '');
  };
  syncMdns();

  if (options.backupsDir && options.dbPath !== ':memory:') {
    try {
      const retentionDays = db.getSettings().backupRetentionDays ?? 28;
      db.runDailyAutoBackup(options.backupsDir, retentionDays);
    } catch {
      // non-fatal startup backup failure
    }
  }

  const app = Fastify({ logger: false, bodyLimit: 64 * 1024 * 1024 });
  await app.register(cookie);

  app.decorateRequest('currentUser', null);

  app.addHook('onRequest', async (req) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) {
      req.currentUser = db.getUserBySessionToken(token);
    }
  });

  app.addHook('onClose', async () => {
    mdns.stop();
    db.close();
  });

  const requireAuth = (req: FastifyRequest, reply: FastifyReply): UserRecord | null => {
    if (!req.currentUser) {
      void reply.code(401).send({ error: 'UNAUTHORIZED' });
      return null;
    }
    return req.currentUser;
  };

  const requireAdmin = (req: FastifyRequest, reply: FastifyReply): UserRecord | null => {
    const user = requireAuth(req, reply);
    if (!user) return null;
    if (user.role !== 'admin') {
      void reply.code(403).send({ error: 'FORBIDDEN' });
      return null;
    }
    return user;
  };

  // --- Status & Setup ---

  app.get('/api/status', async (req) => {
    const settings = db.getSettings();
    const alias = sanitizeNetworkAlias(settings.networkAlias ?? '');
    const portSuffix = port === 80 ? '' : `:${port}`;
    return {
      version: appVersion,
      needsSetup: db.countUsers() === 0,
      user: req.currentUser,
      companyName: settings.companyName,
      defaultLocale: settings.defaultLocale,
      headerBgColor: settings.headerBgColor || '#182334',
      headerBannerDataUrl: settings.headerBannerDataUrl ?? '',
      networkAlias: alias,
      aliasUrl: alias ? `http://${alias}.local${portSuffix}` : '',
      mdnsActive: mdns.active,
      lanUrls: req.currentUser ? getLanUrls(port) : [],
    };
  });

  app.post('/api/setup', async (req, reply) => {
    if (db.countUsers() > 0) {
      return reply.code(409).send({ error: 'ALREADY_INITIALIZED' });
    }
    const body = req.body as {
      companyName?: string;
      defaultLocale?: Locale;
      federalState?: CompanySettings['federalState'];
      username?: string;
      displayName?: string;
      password?: string;
      seedDemo?: boolean;
      demoYear?: number;
    };

    const username = (body.username ?? '').trim();
    const password = body.password ?? '';
    if (username.length < 2 || password.length < 6) {
      return reply.code(400).send({ error: 'INVALID_CREDENTIALS' });
    }

    const currentSettings = db.getSettings();
    db.updateSettings({
      ...currentSettings,
      companyName: (body.companyName ?? '').trim() || 'Muster GmbH',
      defaultLocale: body.defaultLocale === 'en' ? 'en' : 'de',
      federalState: body.federalState ?? currentSettings.federalState,
    });

    const user = db.createUser(
      username,
      (body.displayName ?? '').trim() || username,
      'admin',
      hashPassword(password),
    );

    if (body.seedDemo) {
      service.seedDemoData(body.demoYear ?? new Date().getFullYear());
    }

    const token = generateSessionToken();
    db.createSession(token, user.id, sessionExpiryIso());
    reply.setCookie(SESSION_COOKIE, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60,
    });

    return reply.code(201).send({ user, settings: db.getSettings() });
  });

  // --- Auth & Users ---

  app.post('/api/auth/login', async (req, reply) => {
    const body = req.body as { username?: string; password?: string };
    const found = db.getUserWithHashByUsername(body.username ?? '');
    if (!found || !verifyPassword(body.password ?? '', found.passwordHash)) {
      return reply.code(401).send({ error: 'INVALID_LOGIN' });
    }
    const token = generateSessionToken();
    db.createSession(token, found.id, sessionExpiryIso());
    reply.setCookie(SESSION_COOKIE, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60,
    });
    const { passwordHash: _ignored, ...user } = found;
    return { user };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) {
      db.deleteSession(token);
    }
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.put('/api/auth/password', async (req, reply) => {
    const user = requireAuth(req, reply);
    if (!user) return;
    const body = req.body as { currentPassword?: string; newPassword?: string };
    const currentPassword = body.currentPassword ?? '';
    const newPassword = body.newPassword ?? '';
    if (newPassword.length < 6) {
      return reply.code(400).send({ error: 'PASSWORD_TOO_SHORT' });
    }
    const withHash = db.getUserWithHashByUsername(user.username);
    if (!withHash || !verifyPassword(currentPassword, withHash.passwordHash)) {
      return reply.code(401).send({ error: 'INVALID_CURRENT_PASSWORD' });
    }
    db.updateUser(user.id, { passwordHash: hashPassword(newPassword) });
    db.deleteOtherSessionsForUser(user.id, req.cookies[SESSION_COOKIE]);
    return { ok: true };
  });

  app.get('/api/users', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    return { users: db.listUsers() };
  });

  app.post('/api/users', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const body = req.body as {
      username?: string;
      displayName?: string;
      role?: UserRole;
      password?: string;
    };
    const username = (body.username ?? '').trim();
    const password = body.password ?? '';
    const role: UserRole = body.role === 'viewer' ? 'viewer' : 'admin';
    if (username.length < 2 || password.length < 6) {
      return reply.code(400).send({ error: 'INVALID_USER_DATA' });
    }
    try {
      const user = db.createUser(
        username,
        (body.displayName ?? '').trim() || username,
        role,
        hashPassword(password),
      );
      return reply.code(201).send({ user });
    } catch {
      return reply.code(409).send({ error: 'USERNAME_EXISTS' });
    }
  });

  app.put('/api/users/:id', async (req, reply) => {
    const admin = requireAdmin(req, reply);
    if (!admin) return;
    const id = Number((req.params as { id: string }).id);
    const target = db.getUserById(id);
    if (!target) return reply.code(404).send({ error: 'NOT_FOUND' });

    const body = req.body as {
      displayName?: string;
      role?: UserRole;
      password?: string;
    };

    const nextRole: UserRole =
      body.role === 'viewer' ? 'viewer' : body.role === 'admin' ? 'admin' : target.role;

    if (target.role === 'admin' && nextRole !== 'admin' && db.countAdmins() <= 1) {
      return reply.code(400).send({ error: 'CANNOT_DEMOTE_LAST_ADMIN' });
    }

    let passwordHash: string | undefined;
    if (body.password !== undefined && body.password.length > 0) {
      if (body.password.length < 6) {
        return reply.code(400).send({ error: 'PASSWORD_TOO_SHORT' });
      }
      passwordHash = hashPassword(body.password);
    }

    const updated = db.updateUser(id, {
      displayName: body.displayName?.trim() ? body.displayName.trim() : target.displayName,
      role: nextRole,
      passwordHash,
    });

    if (passwordHash) {
      db.deleteOtherSessionsForUser(
        id,
        id === admin.id ? req.cookies[SESSION_COOKIE] : undefined,
      );
    }

    return { user: updated };
  });

  app.delete('/api/users/:id', async (req, reply) => {
    const admin = requireAdmin(req, reply);
    if (!admin) return;
    const id = Number((req.params as { id: string }).id);
    if (id === admin.id) {
      return reply.code(400).send({ error: 'CANNOT_DELETE_SELF' });
    }
    const target = db.getUserById(id);
    if (!target) return reply.code(404).send({ error: 'NOT_FOUND' });
    if (target.role === 'admin' && db.countAdmins() <= 1) {
      return reply.code(400).send({ error: 'CANNOT_DELETE_LAST_ADMIN' });
    }
    db.deleteUser(id);
    return { ok: true };
  });

  // --- Settings ---

  app.get('/api/settings', async (req, reply) => {
    if (!requireAuth(req, reply)) return;
    return { settings: db.getSettings() };
  });

  app.put('/api/settings', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const body = req.body as Partial<CompanySettings>;
    const current = db.getSettings();

    let headerBannerDataUrl = current.headerBannerDataUrl ?? '';
    if (typeof body.headerBannerDataUrl === 'string') {
      const trimmed = body.headerBannerDataUrl.trim();
      if (trimmed === '') {
        headerBannerDataUrl = '';
      } else if (
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed) &&
        trimmed.length <= 3 * 1024 * 1024
      ) {
        headerBannerDataUrl = trimmed;
      } else {
        return reply.code(400).send({ error: 'INVALID_BANNER_IMAGE' });
      }
    }

    let headerBgColor = current.headerBgColor || '#182334';
    if (typeof body.headerBgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.headerBgColor)) {
      headerBgColor = body.headerBgColor;
    }

    const networkAlias =
      typeof body.networkAlias === 'string'
        ? sanitizeNetworkAlias(body.networkAlias)
        : (current.networkAlias ?? '');

    const backupRetentionDays = Math.min(
      3650,
      Math.max(
        1,
        Math.round(Number(body.backupRetentionDays ?? current.backupRetentionDays ?? 28) || 28),
      ),
    );

    const updated = db.updateSettings({
      ...current,
      ...body,
      defaultLocale: body.defaultLocale === 'en' ? 'en' : body.defaultLocale === 'de' ? 'de' : current.defaultLocale,
      nightBonusPercent: Number(body.nightBonusPercent ?? current.nightBonusPercent),
      nightWindowStartMinutes: Number(body.nightWindowStartMinutes ?? current.nightWindowStartMinutes),
      nightWindowEndMinutes: Number(body.nightWindowEndMinutes ?? current.nightWindowEndMinutes),
      holidayBonusPercent: Number(body.holidayBonusPercent ?? current.holidayBonusPercent),
      aprilVacationRolloverEnabled:
        body.aprilVacationRolloverEnabled ?? current.aprilVacationRolloverEnabled,
      overtimeWageAdjustmentEnabled:
        body.overtimeWageAdjustmentEnabled ?? current.overtimeWageAdjustmentEnabled,
      customHolidays: Array.isArray(body.customHolidays)
        ? body.customHolidays
        : current.customHolidays,
      headerBgColor,
      headerBannerDataUrl,
      networkAlias,
      backupRetentionDays,
    });
    if (options.backupsDir && options.dbPath !== ':memory:') {
      try {
        db.pruneAutoBackups(options.backupsDir, updated.backupRetentionDays ?? 28);
      } catch {
        // non-fatal prune error
      }
    }
    syncMdns();
    const portSuffix = port === 80 ? '' : `:${port}`;
    return {
      settings: updated,
      aliasUrl: networkAlias ? `http://${networkAlias}.local${portSuffix}` : '',
      mdnsActive: mdns.active,
    };
  });

  // --- Windows Desktop Shortcut (.url) for easy LAN access ---

  app.get('/api/network/shortcut.url', async (req, reply) => {
    if (!requireAuth(req, reply)) return;
    const settings = db.getSettings();
    const query = req.query as { target?: string };
    const alias = sanitizeNetworkAlias(settings.networkAlias ?? '');
    const portSuffix = port === 80 ? '' : `:${port}`;
    const lanUrls = getLanUrls(port);

    const url =
      query.target === 'ip' && lanUrls[0]
        ? lanUrls[0]
        : alias
          ? `http://${alias}.local${portSuffix}`
          : lanUrls[0] ?? `http://localhost${portSuffix}`;

    const fileLabel = alias
      ? alias.charAt(0).toUpperCase() + alias.slice(1)
      : 'StuKoApp';

    // Windows Explorer only displays IconFile in .url files reliably when pointing to a local .ico file.
    // When accessed locally on a Windows machine, embed the exact local path to StuKoApp.ico.
    const isLocalReq =
      req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1';
    let iconFile = `${url}/favicon.ico`;
    if (process.platform === 'win32' && isLocalReq && options.rootDir) {
      const directIco = path.join(options.rootDir, 'StuKoApp.ico');
      const assetIco = path.join(options.rootDir, 'assets', 'stukoapp.ico');
      if (fs.existsSync(directIco)) {
        iconFile = directIco;
      } else if (fs.existsSync(assetIco)) {
        iconFile = assetIco;
      }
    }

    const content = [
      '[InternetShortcut]',
      `URL=${url}`,
      `IconFile=${iconFile}`,
      'IconIndex=0',
      '',
    ].join('\r\n');
    return reply
      .header('Content-Type', 'application/octet-stream')
      .header('Content-Disposition', `attachment; filename="${fileLabel}.url"`)
      .send(content);
  });

  // --- OS Autostart with Server / PC Boot ---

  app.get('/api/system/autostart', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    if (!autostart) {
      return {
        supported: false,
        enabled: false,
        platform: process.platform,
        mode: 'unsupported',
        targetPath: null,
      };
    }
    return autostart.getStatus();
  });

  app.put('/api/system/autostart', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    if (!autostart) {
      return reply.code(400).send({ error: 'AUTOSTART_NOT_SUPPORTED' });
    }
    const body = req.body as { enabled?: boolean };
    try {
      return autostart.setEnabled(Boolean(body.enabled));
    } catch (err) {
      return reply
        .code(500)
        .send({ error: err instanceof Error ? err.message : 'AUTOSTART_FAILED' });
    }
  });

  // --- GitHub Software Update Check & 1-Click Install ---

  app.get('/api/system/update-check', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    try {
      return await checkForGitHubUpdate({
        rootDir: options.rootDir,
        currentVersion: appVersion,
      });
    } catch (err) {
      return reply
        .code(502)
        .send({ error: err instanceof Error ? err.message : 'UPDATE_CHECK_FAILED' });
    }
  });

  app.post('/api/system/update-apply', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    if (!options.rootDir) {
      return reply.code(400).send({ error: 'AUTO_UPDATE_NOT_CONFIGURED' });
    }
    try {
      return await applyGitHubUpdate({
        rootDir: options.rootDir,
        backupsDir: options.backupsDir,
        db,
        currentVersion: appVersion,
      });
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : 'UPDATE_APPLY_FAILED' });
    }
  });

  // --- Wage Groups (Lohngruppen) ---

  app.get('/api/wage-groups', async (req, reply) => {
    if (!requireAuth(req, reply)) return;
    return { wageGroups: db.listWageGroups() };
  });

  app.post('/api/wage-groups', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const body = req.body as {
      name?: string;
      rates?: Array<{ effectiveFrom: string; hourlyWage: number }>;
    };
    const name = (body.name ?? '').trim();
    const rates = Array.isArray(body.rates) ? body.rates : [];
    if (name.length < 2 || rates.length === 0) {
      return reply.code(400).send({ error: 'INVALID_WAGE_GROUP' });
    }
    for (const r of rates) {
      if (!/^\d{4}-\d{2}$/.test(r.effectiveFrom) || Number(r.hourlyWage) < 0) {
        return reply.code(400).send({ error: 'INVALID_WAGE_GROUP_RATE' });
      }
    }
    try {
      const group = db.createWageGroup(
        name,
        rates.map((r) => ({ effectiveFrom: r.effectiveFrom, hourlyWage: Number(r.hourlyWage) })),
      );
      return reply.code(201).send({ wageGroup: group });
    } catch {
      return reply.code(409).send({ error: 'WAGE_GROUP_NAME_EXISTS' });
    }
  });

  app.put('/api/wage-groups/:id', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = Number((req.params as { id: string }).id);
    if (!db.getWageGroup(id)) return reply.code(404).send({ error: 'NOT_FOUND' });

    const body = req.body as {
      name?: string;
      rates?: Array<{ effectiveFrom: string; hourlyWage: number }>;
      confirmRetroactive?: boolean;
    };
    const name = (body.name ?? '').trim();
    const rates = Array.isArray(body.rates) ? body.rates : [];
    if (name.length < 2 || rates.length === 0) {
      return reply.code(400).send({ error: 'INVALID_WAGE_GROUP' });
    }
    for (const r of rates) {
      if (!/^\d{4}-\d{2}$/.test(r.effectiveFrom) || Number(r.hourlyWage) < 0) {
        return reply.code(400).send({ error: 'INVALID_WAGE_GROUP_RATE' });
      }
    }

    const cleanRates = rates.map((r) => ({
      effectiveFrom: r.effectiveFrom,
      hourlyWage: Number(r.hourlyWage),
    }));

    if (!body.confirmRetroactive) {
      const affectedCount = service.countAffectedLockedMonthsForWageGroup(id, cleanRates);
      if (affectedCount > 0) {
        return reply.code(409).send({
          error: 'LOCKED_MONTHS_AFFECTED',
          affectedCount,
        });
      }
    }

    try {
      const updated = db.updateWageGroup(id, name, cleanRates);
      return { wageGroup: updated };
    } catch {
      return reply.code(409).send({ error: 'WAGE_GROUP_NAME_EXISTS' });
    }
  });

  app.delete('/api/wage-groups/:id', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = Number((req.params as { id: string }).id);
    const res = db.deleteWageGroup(id);
    if (res.inUse) {
      return reply.code(409).send({ error: 'WAGE_GROUP_IN_USE' });
    }
    if (!res.deleted) {
      return reply.code(404).send({ error: 'NOT_FOUND' });
    }
    return { ok: true };
  });

  // --- Employees ---

  app.get('/api/employees', async (req, reply) => {
    if (!requireAuth(req, reply)) return;
    const employees = db.listEmployees(true).map((emp) => ({
      ...emp,
      contracts: db.listContracts(emp.id),
    }));
    return { employees };
  });

  app.post('/api/employees', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const body = req.body as {
      personnelNumber?: string;
      lastName?: string;
      firstName?: string;
      active?: boolean;
      entryDate?: string | null;
      exitDate?: string | null;
      initialContract?: MonthlyContractTerms & {
        effectiveFrom?: string;
        wageGroupId?: number | null;
      };
      openingBalances?: { year: number } & YearOpeningBalances;
    };

    if (!body.personnelNumber?.trim() || !body.lastName?.trim() || !body.firstName?.trim()) {
      return reply.code(400).send({ error: 'INVALID_EMPLOYEE_DATA' });
    }

    try {
      const emp = db.createEmployee({
        personnelNumber: body.personnelNumber,
        lastName: body.lastName,
        firstName: body.firstName,
        active: body.active ?? true,
        entryDate: body.entryDate ?? null,
        exitDate: body.exitDate ?? null,
      });

      const currentYear = new Date().getFullYear();
      const contract = body.initialContract ?? {
        effectiveFrom: `${currentYear}-01`,
        targetHours: 160,
        workdaysPerMonth: 20,
        dailyHours: 8,
        annualVacationDays: 20,
        hourlyWage: 13.5,
        standardPayoutHours: 160,
        wageGroupId: null,
      };
      db.replaceContracts(emp.id, [
        {
          effectiveFrom: contract.effectiveFrom ?? `${currentYear}-01`,
          targetHours: Number(contract.targetHours),
          workdaysPerMonth: Number(contract.workdaysPerMonth),
          dailyHours:
            contract.dailyHours !== undefined ? Number(contract.dailyHours) : undefined,
          annualVacationDays:
            contract.annualVacationDays !== undefined
              ? Number(contract.annualVacationDays)
              : undefined,
          hourlyWage: Number(contract.hourlyWage),
          standardPayoutHours: Number(contract.standardPayoutHours),
          wageGroupId: contract.wageGroupId ?? null,
        },
      ]);

      if (body.openingBalances) {
        db.upsertOpeningBalances(emp.id, Number(body.openingBalances.year), {
          vacationHours: Number(body.openingBalances.vacationHours),
          overtimeHours: Number(body.openingBalances.overtimeHours),
          previousHourlyWage: Number(body.openingBalances.previousHourlyWage),
        });
      }

      return reply.code(201).send({
        employee: { ...emp, contracts: db.listContracts(emp.id) },
      });
    } catch {
      return reply.code(409).send({ error: 'PERSONNEL_NUMBER_EXISTS' });
    }
  });

  app.put('/api/employees/:id', async (req, reply) => {
    const admin = requireAdmin(req, reply);
    if (!admin) return;
    const id = Number((req.params as { id: string }).id);
    const body = req.body as {
      personnelNumber?: string;
      lastName?: string;
      firstName?: string;
      active?: boolean;
      entryDate?: string | null;
      exitDate?: string | null;
      confirmNegativeBalanceExit?: boolean;
      adminPassword?: string;
    };
    if (!body.personnelNumber?.trim() || !body.lastName?.trim() || !body.firstName?.trim()) {
      return reply.code(400).send({ error: 'INVALID_EMPLOYEE_DATA' });
    }

    const existing = db.getEmployee(id);
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND' });

    const nextActive = body.active ?? true;
    // When marking an active employee as inactive/exited, check remaining hour balance:
    // - Positive balance (> 0): hard block (must be paid out in final settlement first)
    // - Negative balance (< 0): warn & recommend Bonus/Ausgleich, allow override only with admin password
    if (existing.active && !nextActive) {
      const exitYearMatch =
        typeof body.exitDate === 'string' ? /^(\d{4})-\d{2}-\d{2}$/.exec(body.exitDate.trim()) : null;
      const checkYear = exitYearMatch
        ? Number(exitYearMatch[1])
        : (db.getLatestYearWithData(id) ?? new Date().getFullYear());
      const yr = service.computeEmployeeYear(id, checkYear);
      if (yr) {
        const vac = Math.round(yr.calculation.closingVacationHours * 100) / 100;
        const ot = Math.round(yr.calculation.closingOvertimeHours * 100) / 100;
        const total = Math.round(yr.calculation.closingTotalHours * 100) / 100;
        const totalValue = yr.calculation.closingTotalValue;

        if (total > 0.01) {
          return reply.code(409).send({
            error: 'OPEN_POSITIVE_BALANCE_ON_EXIT',
            year: checkYear,
            vacationHours: vac,
            overtimeHours: ot,
            totalHours: total,
            totalValue,
          });
        }
        if (total < -0.01) {
          if (body.confirmNegativeBalanceExit) {
            const adminPassword = typeof body.adminPassword === 'string' ? body.adminPassword : '';
            const foundAdmin = db.getUserWithHashByUsername(admin.username);
            if (!foundAdmin || !adminPassword || !verifyPassword(adminPassword, foundAdmin.passwordHash)) {
              return reply.code(403).send({ error: 'INVALID_ADMIN_PASSWORD' });
            }
          } else {
            return reply.code(409).send({
              error: 'NEGATIVE_BALANCE_ON_EXIT',
              year: checkYear,
              vacationHours: vac,
              overtimeHours: ot,
              totalHours: total,
              totalValue,
            });
          }
        }
      }
    }

    try {
      const updated = db.updateEmployee(id, {
        personnelNumber: body.personnelNumber,
        lastName: body.lastName,
        firstName: body.firstName,
        active: nextActive,
        entryDate: body.entryDate ?? null,
        exitDate: body.exitDate ?? null,
      });
      if (!updated) return reply.code(404).send({ error: 'NOT_FOUND' });
      return { employee: { ...updated, contracts: db.listContracts(id) } };
    } catch {
      return reply.code(409).send({ error: 'PERSONNEL_NUMBER_EXISTS' });
    }
  });

  app.delete('/api/employees/:id', async (req, reply) => {
    const admin = requireAdmin(req, reply);
    if (!admin) return;
    const id = Number((req.params as { id: string }).id);
    const body = (req.body ?? {}) as { adminPassword?: string };
    const adminPassword = typeof body.adminPassword === 'string' ? body.adminPassword : '';

    const foundAdmin = db.getUserWithHashByUsername(admin.username);
    if (!foundAdmin || !adminPassword || !verifyPassword(adminPassword, foundAdmin.passwordHash)) {
      return reply.code(403).send({ error: 'INVALID_ADMIN_PASSWORD' });
    }

    if (!db.getEmployee(id)) {
      return reply.code(404).send({ error: 'NOT_FOUND' });
    }
    db.deleteEmployee(id);
    return { ok: true };
  });

  app.put('/api/employees/:id/contracts', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = Number((req.params as { id: string }).id);
    if (!db.getEmployee(id)) return reply.code(404).send({ error: 'NOT_FOUND' });

    const body = req.body as {
      contracts?: Array<
        MonthlyContractTerms & { effectiveFrom: string; wageGroupId?: number | null }
      >;
    };
    if (!Array.isArray(body.contracts) || body.contracts.length === 0) {
      return reply.code(400).send({ error: 'CONTRACTS_REQUIRED' });
    }
    for (const c of body.contracts) {
      if (
        !/^\d{4}-\d{2}$/.test(c.effectiveFrom) ||
        c.targetHours < 0 ||
        c.workdaysPerMonth <= 0 ||
        (c.dailyHours !== undefined && c.dailyHours <= 0) ||
        (c.annualVacationDays !== undefined && c.annualVacationDays < 0) ||
        c.hourlyWage < 0
      ) {
        return reply.code(400).send({ error: 'INVALID_CONTRACT_TERMS' });
      }
    }
    const saved = db.replaceContracts(id, body.contracts);
    return { contracts: saved };
  });

  app.put('/api/employees/:id/years/:year/opening', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const params = req.params as { id: string; year: string };
    const id = Number(params.id);
    const year = Number(params.year);
    if (!db.getEmployee(id)) return reply.code(404).send({ error: 'NOT_FOUND' });

    // Audit integrity: once a prior year exists in StuKoApp, opening balances may not be
    // manually overwritten or zeroed out — they must carry over from the prior year.
    if (db.getLatestYearWithDataBefore(id, year) !== null) {
      return reply.code(409).send({ error: 'PRIOR_YEAR_EXISTS' });
    }

    const body = req.body as YearOpeningBalances;
    const opening = db.upsertOpeningBalances(id, year, {
      vacationHours: Number(body.vacationHours ?? 0),
      overtimeHours: Number(body.overtimeHours ?? 0),
      previousHourlyWage: Number(body.previousHourlyWage ?? 0),
    });
    return { opening };
  });

  app.delete('/api/employees/:id/years/:year/opening', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const params = req.params as { id: string; year: string };
    const id = Number(params.id);
    const year = Number(params.year);
    if (!db.getEmployee(id)) return reply.code(404).send({ error: 'NOT_FOUND' });
    db.deleteOpeningBalances(id, year);
    return { ok: true };
  });

  // --- Employee Year & Month Calculation / Saving ---

  app.get('/api/employees/:id/years/:year', async (req, reply) => {
    if (!requireAuth(req, reply)) return;
    const params = req.params as { id: string; year: string };
    const data = service.computeEmployeeYear(Number(params.id), Number(params.year));
    if (!data) return reply.code(404).send({ error: 'NOT_FOUND' });
    return data;
  });

  app.put('/api/employees/:id/months/:year/:month', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const params = req.params as { id: string; year: string; month: string };
    const employeeId = Number(params.id);
    const year = Number(params.year);
    const month = Number(params.month);

    if (!db.getEmployee(employeeId)) return reply.code(404).send({ error: 'NOT_FOUND' });
    if (month < 1 || month > 12) return reply.code(400).send({ error: 'INVALID_MONTH' });

    const body = req.body as {
      payoutTargetHours?: number;
      kugHours?: number;
      bonusHours?: number;
      isLocked?: boolean;
      isFinalSettlement?: boolean;
      unlockOnly?: boolean;
      days?: DailyEntryInput[];
    };

    const existingMeta = db.getMonthRecord(employeeId, year, month);
    if (existingMeta?.isLocked && body.isLocked !== false) {
      return reply.code(409).send({ error: 'MONTH_LOCKED' });
    }

    if (body.unlockOnly && existingMeta) {
      const existingDays = db
        .listDailyEntriesForYear(employeeId, year)
        .filter((d) => Number(d.date.slice(5, 7)) === month);
      db.saveMonthData(employeeId, year, month, {
        payoutTargetHours: existingMeta.payoutTargetHours,
        kugHours: existingMeta.kugHours,
        bonusHours: existingMeta.bonusHours,
        isLocked: false,
        isFinalSettlement: existingMeta.isFinalSettlement,
        days: existingDays,
      });
      return service.computeEmployeeYear(employeeId, year);
    }

    const days: DailyEntryInput[] = Array.isArray(body.days)
      ? body.days.map((d) => ({
          date: String(d.date),
          shiftStartMinutes:
            d.shiftStartMinutes === null || d.shiftStartMinutes === undefined
              ? null
              : Number(d.shiftStartMinutes),
          shiftEndMinutes:
            d.shiftEndMinutes === null || d.shiftEndMinutes === undefined
              ? null
              : Number(d.shiftEndMinutes),
          workMinutes: Number(d.workMinutes ?? 0),
          isVacation: Boolean(d.isVacation),
          isSick: Boolean(d.isSick),
          holidayMinutes: Number(d.holidayMinutes ?? 0),
          note: d.note ? String(d.note) : undefined,
        }))
      : [];

    const payoutTargetHours = Number(body.payoutTargetHours ?? 0);
    const kugHours = Number(body.kugHours ?? 0);
    const bonusHours = Number(body.bonusHours ?? 0);
    const isLocked = Boolean(body.isLocked);
    const isFinalSettlement = Boolean(body.isFinalSettlement);

    if (isLocked && !(payoutTargetHours > 0)) {
      return reply.code(400).send({ error: 'LOCK_REQUIRES_PAYOUT' });
    }

    // Validate before saving — hard errors (e.g. NEGATIVE_PAUSE) are rejected!
    const settings = db.getSettings();
    const contracts = db.listContracts(employeeId);
    const { wageGroupName: _ignoredGroup, ...contract } = resolveContractForMonth(
      contracts,
      year,
      month,
      service.getWageGroupMap(),
    );
    const validationCheck = calculateMonth(
      { year, month, contract, payoutTargetHours, kugHours, bonusHours, isFinalSettlement, days },
      {
        previousVacationHours: 0,
        previousOvertimeHours: 0,
        previousHourlyWage: contract.hourlyWage,
        janFebVacationAccrual: 0,
      },
      settings,
    );

    const errors = validationCheck.issues.filter((i) => i.severity === 'error');
    if (errors.length > 0) {
      return reply.code(400).send({ error: 'VALIDATION_FAILED', issues: errors });
    }

    db.saveMonthData(employeeId, year, month, {
      payoutTargetHours,
      kugHours,
      bonusHours,
      isLocked,
      isFinalSettlement,
      days,
    });

    return service.computeEmployeeYear(employeeId, year);
  });

  // --- Payroll Summary ("Green Header" across all employees) & Exports ---

  app.get('/api/payroll/:year/:month', async (req, reply) => {
    if (!requireAuth(req, reply)) return;
    const params = req.params as { year: string; month: string };
    return service.computePayrollMonth(Number(params.year), Number(params.month));
  });

  const checkAllPayrollLocked = (year: number, month: number) => {
    const data = service.computePayrollMonth(year, month);
    const unlocked = data.rows
      .filter((r) => !r.isLocked)
      .map((r) => ({
        employeeId: r.employeeId,
        personnelNumber: r.personnelNumber,
        lastName: r.lastName,
        firstName: r.firstName,
      }));
    return { data, unlocked };
  };

  app.get('/api/payroll/:year/:month/batch', async (req, reply) => {
    if (!requireAuth(req, reply)) return;
    const params = req.params as { year: string; month: string };
    const year = Number(params.year);
    const month = Number(params.month);
    const { data, unlocked } = checkAllPayrollLocked(year, month);
    if (unlocked.length > 0) {
      return reply.code(409).send({
        error: 'UNLOCKED_EMPLOYEES_EXIST',
        unlockedEmployees: unlocked,
      });
    }
    const settings = db.getSettings();
    const statements = data.rows
      .map((row) => {
        const yr = service.computeEmployeeYear(row.employeeId, year);
        if (!yr) return null;
        return {
          employee: yr.employee,
          monthResult: yr.calculation.months[month - 1],
          holidays: yr.holidays,
          reconciliationOk: yr.calculation.reconciliation.isBalanced,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return { year, month, settings, statements };
  });

  app.get('/api/payroll/:year/:month/export.csv', async (req, reply) => {
    if (!requireAuth(req, reply)) return;
    const params = req.params as { year: string; month: string };
    const query = req.query as { locale?: string };
    const year = Number(params.year);
    const month = Number(params.month);
    const { data, unlocked } = checkAllPayrollLocked(year, month);
    if (unlocked.length > 0) {
      return reply.code(409).send({
        error: 'UNLOCKED_EMPLOYEES_EXIST',
        unlockedEmployees: unlocked,
      });
    }
    const settings = db.getSettings();
    const locale: Locale =
      query.locale === 'en' ? 'en' : query.locale === 'de' ? 'de' : settings.defaultLocale;
    const csv = buildPayrollCsv(data, locale);
    const fname = `Lohnliste-${params.year}-${String(params.month).padStart(2, '0')}.csv`;
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${fname}"`)
      .send(csv);
  });

  app.get('/api/payroll/:year/:month/export.xlsx', async (req, reply) => {
    if (!requireAuth(req, reply)) return;
    const params = req.params as { year: string; month: string };
    const query = req.query as { locale?: string };
    const year = Number(params.year);
    const month = Number(params.month);
    const { data, unlocked } = checkAllPayrollLocked(year, month);
    if (unlocked.length > 0) {
      return reply.code(409).send({
        error: 'UNLOCKED_EMPLOYEES_EXIST',
        unlockedEmployees: unlocked,
      });
    }
    const settings = db.getSettings();
    const locale: Locale =
      query.locale === 'en' ? 'en' : query.locale === 'de' ? 'de' : settings.defaultLocale;
    const buf = await buildPayrollExcelBuffer(data, locale);
    const fname = `Lohnliste-${params.year}-${String(params.month).padStart(2, '0')}.xlsx`;
    return reply
      .header(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
      .header('Content-Disposition', `attachment; filename="${fname}"`)
      .send(buf);
  });

  // --- Single-Employee Calc (.ods) Import ---

  const nextYearMonthStr = (year: number, month: number): string => {
    if (month >= 12) return `${String(year + 1).padStart(4, '0')}-01`;
    return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}`;
  };

  const computeFirstOpenImportMonth = (
    parsed: Awaited<ReturnType<typeof parseStuKoOds>>,
    mode: 'full_year' | 'opening_next_year',
    existingEmployeeId?: number | null,
  ): string => {
    const now = new Date();
    const currentYm = `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const candidates: string[] = [currentYm];

    if (mode === 'opening_next_year') {
      candidates.push(`${String(parsed.year + 1).padStart(4, '0')}-01`);
    } else {
      let lastFilled = 0;
      for (const m of parsed.months) {
        if (m.hasActivity && m.month > lastFilled) lastFilled = m.month;
      }
      if (lastFilled > 0) {
        candidates.push(nextYearMonthStr(parsed.year, lastFilled));
      } else {
        candidates.push(`${String(parsed.year).padStart(4, '0')}-01`);
      }
    }

    if (existingEmployeeId) {
      const row = db.db
        .prepare(
          'SELECT year, month FROM month_records WHERE employee_id = ? AND is_locked = 1 ORDER BY year DESC, month DESC LIMIT 1',
        )
        .get(existingEmployeeId) as { year: number; month: number } | undefined;
      if (row) {
        candidates.push(nextYearMonthStr(Number(row.year), Number(row.month)));
      }
    }

    candidates.sort();
    return candidates[candidates.length - 1]!;
  };

  const findDefaultMindestlohnGroupId = (): number | null => {
    const groups = db.listWageGroups();
    const match = groups.find((g) => g.name.trim().toLowerCase() === 'mindestlohn');
    return match ? match.id : null;
  };

  app.post('/api/import/ods/preview', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const body = req.body as { fileBase64?: string };
    if (!body.fileBase64) {
      return reply.code(400).send({ error: 'MISSING_ODS_FILE' });
    }
    try {
      const buf = Buffer.from(body.fileBase64, 'base64');
      const settings = db.getSettings();
      const parsed = await parseStuKoOds(buf, settings);
      const existing = db
        .listEmployees(true)
        .find((e) => e.personnelNumber === parsed.personnelNumber);
      const defaultMode = parsed.filledMonthsCount > 0 ? 'full_year' : 'opening_next_year';
      return {
        preview: parsed,
        existingEmployee: existing
          ? {
              id: existing.id,
              personnelNumber: existing.personnelNumber,
              lastName: existing.lastName,
              firstName: existing.firstName,
            }
          : null,
        suggestedWageGroupId: findDefaultMindestlohnGroupId(),
        suggestedWageGroupEffectiveFrom: computeFirstOpenImportMonth(
          parsed,
          defaultMode,
          existing?.id ?? null,
        ),
      };
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : 'ODS_PARSE_FAILED' });
    }
  });

  app.post('/api/import/ods/commit', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const body = req.body as {
      fileBase64?: string;
      mode?: 'full_year' | 'opening_next_year';
      personnelNumber?: string;
      lastName?: string;
      firstName?: string;
      attachToEmployeeId?: number | null;
      lockImportedMonths?: boolean;
      pinCalcClosingForNextYear?: boolean;
      wageGroupId?: number | null;
      wageGroupEffectiveFrom?: string;
    };

    if (!body.fileBase64) {
      return reply.code(400).send({ error: 'MISSING_ODS_FILE' });
    }

    const mode = body.mode === 'opening_next_year' ? 'opening_next_year' : 'full_year';
    const settings = db.getSettings();

    let parsed;
    try {
      parsed = await parseStuKoOds(Buffer.from(body.fileBase64, 'base64'), settings);
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : 'ODS_PARSE_FAILED' });
    }

    const personnelNumber = (body.personnelNumber ?? parsed.personnelNumber).trim();
    const lastName = (body.lastName ?? parsed.lastName).trim();
    const firstName = (body.firstName ?? parsed.firstName).trim();

    if (!personnelNumber || !lastName) {
      return reply.code(400).send({ error: 'INVALID_EMPLOYEE_DATA' });
    }

    let employeeId: number;
    if (body.attachToEmployeeId) {
      const existing = db.getEmployee(Number(body.attachToEmployeeId));
      if (!existing) return reply.code(404).send({ error: 'NOT_FOUND' });
      employeeId = existing.id;
    } else {
      try {
        const created = db.createEmployee({
          personnelNumber,
          lastName,
          firstName: firstName || '-',
          active: true,
        });
        employeeId = created.id;
      } catch {
        return reply.code(409).send({ error: 'PERSONNEL_NUMBER_EXISTS' });
      }
    }

    // Resolve optional automatic wage group switch (e.g. Mindestlohn from first non-past open month)
    let resolvedWageGroupId: number | null = null;
    if (body.wageGroupId !== undefined) {
      if (body.wageGroupId !== null) {
        const wg = db.getWageGroup(Number(body.wageGroupId));
        if (!wg) return reply.code(400).send({ error: 'INVALID_WAGE_GROUP' });
        resolvedWageGroupId = wg.id;
      }
    }
    const wgEffectiveFrom =
      typeof body.wageGroupEffectiveFrom === 'string' &&
      /^\d{4}-\d{2}$/.test(body.wageGroupEffectiveFrom.trim())
        ? body.wageGroupEffectiveFrom.trim()
        : computeFirstOpenImportMonth(parsed, mode, body.attachToEmployeeId ?? null);

    // Merge contracts without clobbering other years when attaching to existing employee
    const existingContracts = db.listContracts(employeeId);
    const contractMap = new Map(existingContracts.map((c) => [c.effectiveFrom, c]));

    const applyWageGroupRow = () => {
      if (resolvedWageGroupId === null) return;
      const base = parsed.nextYearContract;
      const dailyHours =
        base.workdaysPerMonth > 0
          ? Math.round((base.targetHours / base.workdaysPerMonth) * 100) / 100
          : 8;
      contractMap.set(wgEffectiveFrom, {
        ...base,
        effectiveFrom: wgEffectiveFrom,
        dailyHours,
        annualVacationDays: base.workdaysPerMonth,
        id: 0,
        employeeId,
        wageGroupId: resolvedWageGroupId,
      });
    };

    if (mode === 'opening_next_year') {
      contractMap.set(parsed.nextYearContract.effectiveFrom, {
        ...parsed.nextYearContract,
        id: 0,
        employeeId,
        wageGroupId: null,
      });
      applyWageGroupRow();
      db.replaceContracts(
        employeeId,
        Array.from(contractMap.values()).sort((a, b) =>
          a.effectiveFrom.localeCompare(b.effectiveFrom),
        ),
      );
      db.upsertOpeningBalances(employeeId, parsed.year + 1, {
        vacationHours: parsed.calcClosingBalances.vacationHours,
        overtimeHours: parsed.calcClosingBalances.overtimeHours,
        previousHourlyWage: parsed.calcClosingBalances.decemberHourlyWage,
      });

      return reply.code(201).send({
        employeeId,
        importedYear: parsed.year + 1,
        mode,
      });
    }

    // mode === 'full_year'
    for (const c of parsed.contracts) {
      contractMap.set(c.effectiveFrom, { ...c, id: 0, employeeId, wageGroupId: null });
    }
    applyWageGroupRow();
    db.replaceContracts(
      employeeId,
      Array.from(contractMap.values()).sort((a, b) =>
        a.effectiveFrom.localeCompare(b.effectiveFrom),
      ),
    );

    db.upsertOpeningBalances(employeeId, parsed.year, parsed.openingBalances);

    const lockFilled = body.lockImportedMonths !== false;
    for (const m of parsed.months) {
      if (!m.hasActivity) continue;
      db.saveMonthData(employeeId, parsed.year, m.month, {
        payoutTargetHours: m.payoutTargetHours,
        kugHours: m.kugHours,
        bonusHours: m.bonusHours,
        isLocked: lockFilled,
        days: m.days,
      });
    }

    // Pin signed-off Calc closing balances as opening balances for year+1 so already settled
    // statements remain untouched and next year starts seamlessly!
    if (body.pinCalcClosingForNextYear) {
      db.upsertOpeningBalances(employeeId, parsed.year + 1, {
        vacationHours: parsed.calcClosingBalances.vacationHours,
        overtimeHours: parsed.calcClosingBalances.overtimeHours,
        previousHourlyWage: parsed.calcClosingBalances.decemberHourlyWage,
      });
    }

    return reply.code(201).send({
      employeeId,
      importedYear: parsed.year,
      mode,
    });
  });

  // --- Backup Download, List & Restore ---

  app.get('/api/backup/list', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const backups = options.backupsDir ? db.listLocalBackups(options.backupsDir) : [];
    return { backups, canRestore: options.dbPath !== ':memory:' };
  });

  app.get('/api/backup/download', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const tmpFile = path.join(os.tmpdir(), `stukoapp-backup-${Date.now()}.db`);
    try {
      db.createBackupSnapshot(tmpFile);
      const buf = fs.readFileSync(tmpFile);
      const stamp = new Date().toISOString().slice(0, 10);
      return reply
        .header('Content-Type', 'application/x-sqlite3')
        .header('Content-Disposition', `attachment; filename="stukoapp-backup-${stamp}.db"`)
        .send(buf);
    } finally {
      if (fs.existsSync(tmpFile)) {
        fs.unlinkSync(tmpFile);
      }
    }
  });

  app.post('/api/backup/restore', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    if (options.dbPath === ':memory:') {
      return reply.code(400).send({ error: 'RESTORE_NOT_SUPPORTED_IN_MEMORY' });
    }

    const body = req.body as {
      filename?: string;
      fileBase64?: string;
    };

    // Option A: Restore from an existing file in backupsDir
    if (body.filename) {
      if (!options.backupsDir) {
        return reply.code(400).send({ error: 'NO_BACKUPS_DIR' });
      }
      const safeName = path.basename(body.filename);
      if (safeName !== body.filename || !safeName.endsWith('.db')) {
        return reply.code(400).send({ error: 'INVALID_BACKUP_FILENAME' });
      }
      const fullPath = path.join(options.backupsDir, safeName);
      try {
        const result = db.restoreFromBackupFile(fullPath, options.backupsDir);
        syncMdns();
        return { ok: true, preRestoreBackup: result.preRestoreBackup };
      } catch (err) {
        return reply
          .code(400)
          .send({ error: err instanceof Error ? err.message : 'RESTORE_FAILED' });
      }
    }

    // Option B: Restore from uploaded base64 .db file
    if (body.fileBase64) {
      const tmpFile = path.join(os.tmpdir(), `stukoapp-upload-restore-${Date.now()}.db`);
      try {
        const buf = Buffer.from(body.fileBase64, 'base64');
        fs.writeFileSync(tmpFile, buf);
        const result = db.restoreFromBackupFile(tmpFile, options.backupsDir);
        syncMdns();
        return { ok: true, preRestoreBackup: result.preRestoreBackup };
      } catch (err) {
        return reply
          .code(400)
          .send({ error: err instanceof Error ? err.message : 'RESTORE_FAILED' });
      } finally {
        if (fs.existsSync(tmpFile)) {
          fs.unlinkSync(tmpFile);
        }
      }
    }

    return reply.code(400).send({ error: 'MISSING_BACKUP_SOURCE' });
  });

  // --- Static Web Frontend ---

  if (options.webDistDir && fs.existsSync(options.webDistDir)) {
    await app.register(fastifyStatic, {
      root: options.webDistDir,
      prefix: '/',
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'NOT_FOUND' });
      }
      return reply.sendFile('index.html');
    });
  }

  return { app, db, service };
}
