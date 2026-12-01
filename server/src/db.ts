import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_COMPANY_SETTINGS,
  round2,
  type CompanySettings,
  type DailyEntryInput,
  type FederalState,
  type HolidayDefinition,
  type Locale,
  type MonthlyContractTerms,
  type YearOpeningBalances,
} from '@stukoapp/core';

export type UserRole = 'admin' | 'viewer';

export interface UserRecord {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

export interface EmployeeRecord {
  id: number;
  personnelNumber: string;
  lastName: string;
  firstName: string;
  active: boolean;
  entryDate: string | null;
  exitDate: string | null;
  createdAt: string;
}

export interface WageGroupRateRecord {
  id: number;
  wageGroupId: number;
  /** YYYY-MM */
  effectiveFrom: string;
  hourlyWage: number;
}

export interface WageGroupRecord {
  id: number;
  name: string;
  rates: WageGroupRateRecord[];
  employeeCount: number;
}

export interface ContractHistoryRecord extends MonthlyContractTerms {
  id: number;
  employeeId: number;
  /** YYYY-MM */
  effectiveFrom: string;
  /** Optional link to a wage group; when set, hourlyWage is resolved dynamically from that group */
  wageGroupId: number | null;
}

export interface MonthMetaRecord {
  employeeId: number;
  year: number;
  month: number;
  payoutTargetHours: number;
  kugHours: number;
  bonusHours: number;
  isLocked: boolean;
  isFinalSettlement: boolean;
  updatedAt: string;
}

export class StuKoDatabase {
  public db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.migrate();
  }

  close(): void {
    this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS company_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        company_name TEXT NOT NULL DEFAULT '',
        default_locale TEXT NOT NULL DEFAULT 'de',
        currency TEXT NOT NULL DEFAULT 'EUR',
        federal_state TEXT NOT NULL DEFAULT 'NI',
        night_bonus_percent REAL NOT NULL DEFAULT 15,
        night_window_start_minutes INTEGER NOT NULL DEFAULT 1320,
        night_window_end_minutes INTEGER NOT NULL DEFAULT 360,
        holiday_bonus_percent REAL NOT NULL DEFAULT 100,
        april_vacation_rollover_enabled INTEGER NOT NULL DEFAULT 1,
        overtime_wage_adjustment_enabled INTEGER NOT NULL DEFAULT 0,
        custom_holidays_json TEXT NOT NULL DEFAULT '[]'
      );

      INSERT OR IGNORE INTO company_settings (id) VALUES (1);

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'viewer')),
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS employees (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        personnel_number TEXT NOT NULL UNIQUE,
        last_name TEXT NOT NULL,
        first_name TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        entry_date TEXT,
        exit_date TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS employee_contracts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        effective_from TEXT NOT NULL,
        target_hours REAL NOT NULL,
        workdays_per_month REAL NOT NULL,
        hourly_wage REAL NOT NULL,
        standard_payout_hours REAL NOT NULL,
        UNIQUE(employee_id, effective_from)
      );

      CREATE TABLE IF NOT EXISTS year_opening_balances (
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        year INTEGER NOT NULL,
        vacation_hours REAL NOT NULL DEFAULT 0,
        overtime_hours REAL NOT NULL DEFAULT 0,
        previous_hourly_wage REAL NOT NULL DEFAULT 0,
        PRIMARY KEY (employee_id, year)
      );

      CREATE TABLE IF NOT EXISTS month_records (
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        year INTEGER NOT NULL,
        month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
        payout_target_hours REAL NOT NULL DEFAULT 0,
        kug_hours REAL NOT NULL DEFAULT 0,
        bonus_hours REAL NOT NULL DEFAULT 0,
        is_locked INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (employee_id, year, month)
      );

      CREATE TABLE IF NOT EXISTS daily_entries (
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        shift_start_minutes INTEGER,
        shift_end_minutes INTEGER,
        work_minutes INTEGER NOT NULL DEFAULT 0,
        is_vacation INTEGER NOT NULL DEFAULT 0,
        is_sick INTEGER NOT NULL DEFAULT 0,
        holiday_minutes INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (employee_id, date)
      );

      CREATE TABLE IF NOT EXISTS wage_groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS wage_group_rates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        wage_group_id INTEGER NOT NULL REFERENCES wage_groups(id) ON DELETE CASCADE,
        effective_from TEXT NOT NULL,
        hourly_wage REAL NOT NULL,
        UNIQUE(wage_group_id, effective_from)
      );

      CREATE INDEX IF NOT EXISTS idx_daily_entries_emp_date
        ON daily_entries(employee_id, date);
    `);

    // Idempotent schema migrations for existing databases
    const settingsCols = new Set(
      (
        this.db.prepare('PRAGMA table_info(company_settings)').all() as Array<{ name: string }>
      ).map((c) => c.name),
    );
    if (!settingsCols.has('header_bg_color')) {
      this.db.exec(
        "ALTER TABLE company_settings ADD COLUMN header_bg_color TEXT NOT NULL DEFAULT '#182334';",
      );
    }
    if (!settingsCols.has('header_banner_data_url')) {
      this.db.exec(
        "ALTER TABLE company_settings ADD COLUMN header_banner_data_url TEXT NOT NULL DEFAULT '';",
      );
    }
    if (!settingsCols.has('network_alias')) {
      this.db.exec(
        "ALTER TABLE company_settings ADD COLUMN network_alias TEXT NOT NULL DEFAULT '';",
      );
    }
    if (!settingsCols.has('backup_retention_days')) {
      this.db.exec(
        'ALTER TABLE company_settings ADD COLUMN backup_retention_days INTEGER NOT NULL DEFAULT 28;',
      );
    }
    if (!settingsCols.has('auto_holiday_hours_enabled')) {
      this.db.exec(
        'ALTER TABLE company_settings ADD COLUMN auto_holiday_hours_enabled INTEGER NOT NULL DEFAULT 0;',
      );
    }

    const contractCols = new Set(
      (
        this.db.prepare('PRAGMA table_info(employee_contracts)').all() as Array<{ name: string }>
      ).map((c) => c.name),
    );
    if (!contractCols.has('wage_group_id')) {
      this.db.exec(
        'ALTER TABLE employee_contracts ADD COLUMN wage_group_id INTEGER REFERENCES wage_groups(id) ON DELETE RESTRICT;',
      );
    }
    if (!contractCols.has('daily_hours')) {
      this.db.exec('ALTER TABLE employee_contracts ADD COLUMN daily_hours REAL;');
    }
    if (!contractCols.has('annual_vacation_days')) {
      this.db.exec('ALTER TABLE employee_contracts ADD COLUMN annual_vacation_days REAL;');
    }

    const monthCols = new Set(
      (
        this.db.prepare('PRAGMA table_info(month_records)').all() as Array<{ name: string }>
      ).map((c) => c.name),
    );
    if (!monthCols.has('is_final_settlement')) {
      this.db.exec(
        'ALTER TABLE month_records ADD COLUMN is_final_settlement INTEGER NOT NULL DEFAULT 0;',
      );
    }

    // Seed default German statutory minimum wage group if no wage groups exist yet
    const wgCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM wage_groups').get() as {
      cnt: number;
    };
    if (Number(wgCount.cnt) === 0) {
      const info = this.db.prepare('INSERT INTO wage_groups (name) VALUES (?)').run('Mindestlohn');
      const groupId = Number(info.lastInsertRowid);
      const insertRate = this.db.prepare(
        'INSERT INTO wage_group_rates (wage_group_id, effective_from, hourly_wage) VALUES (?, ?, ?)',
      );
      insertRate.run(groupId, '2024-01', 12.41);
      insertRate.run(groupId, '2025-01', 12.82);
      insertRate.run(groupId, '2026-01', 13.9);
    }
  }

  // --- Settings ---

  getSettings(): CompanySettings {
    const row = this.db
      .prepare('SELECT * FROM company_settings WHERE id = 1')
      .get() as Record<string, unknown> | undefined;

    if (!row) return { ...DEFAULT_COMPANY_SETTINGS };

    let customHolidays: HolidayDefinition[] = [];
    try {
      const parsed = JSON.parse(String(row.custom_holidays_json ?? '[]'));
      if (Array.isArray(parsed)) customHolidays = parsed as HolidayDefinition[];
    } catch {
      customHolidays = [];
    }

    return {
      companyName: String(row.company_name ?? ''),
      defaultLocale: (row.default_locale === 'en' ? 'en' : 'de') as Locale,
      currency: String(row.currency ?? 'EUR'),
      federalState: String(row.federal_state ?? 'NI') as FederalState,
      nightBonusPercent: Number(row.night_bonus_percent ?? 15),
      nightWindowStartMinutes: Number(row.night_window_start_minutes ?? 1320),
      nightWindowEndMinutes: Number(row.night_window_end_minutes ?? 360),
      holidayBonusPercent: Number(row.holiday_bonus_percent ?? 100),
      aprilVacationRolloverEnabled: Boolean(row.april_vacation_rollover_enabled),
      overtimeWageAdjustmentEnabled: Boolean(row.overtime_wage_adjustment_enabled),
      autoHolidayHoursEnabled: Boolean(row.auto_holiday_hours_enabled),
      customHolidays,
      headerBgColor: String(row.header_bg_color || '#182334'),
      headerBannerDataUrl: String(row.header_banner_data_url ?? ''),
      networkAlias: String(row.network_alias ?? ''),
      backupRetentionDays: Math.max(1, Number(row.backup_retention_days ?? 28) || 28),
    };
  }

  updateSettings(settings: CompanySettings): CompanySettings {
    const retentionDays = Math.min(
      3650,
      Math.max(1, Math.round(Number(settings.backupRetentionDays ?? 28) || 28)),
    );
    this.db
      .prepare(
        `UPDATE company_settings SET
          company_name = ?,
          default_locale = ?,
          currency = ?,
          federal_state = ?,
          night_bonus_percent = ?,
          night_window_start_minutes = ?,
          night_window_end_minutes = ?,
          holiday_bonus_percent = ?,
          april_vacation_rollover_enabled = ?,
          overtime_wage_adjustment_enabled = ?,
          auto_holiday_hours_enabled = ?,
          custom_holidays_json = ?,
          header_bg_color = ?,
          header_banner_data_url = ?,
          network_alias = ?,
          backup_retention_days = ?
        WHERE id = 1`,
      )
      .run(
        settings.companyName,
        settings.defaultLocale,
        settings.currency,
        settings.federalState,
        settings.nightBonusPercent,
        settings.nightWindowStartMinutes,
        settings.nightWindowEndMinutes,
        settings.holidayBonusPercent,
        settings.aprilVacationRolloverEnabled ? 1 : 0,
        settings.overtimeWageAdjustmentEnabled ? 1 : 0,
        settings.autoHolidayHoursEnabled ? 1 : 0,
        JSON.stringify(settings.customHolidays ?? []),
        settings.headerBgColor || '#182334',
        settings.headerBannerDataUrl ?? '',
        settings.networkAlias ?? '',
        retentionDays,
      );
    return this.getSettings();
  }

  // --- Users & Sessions ---

  countUsers(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    return Number(row.cnt);
  }

  countAdmins(): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'")
      .get() as { cnt: number };
    return Number(row.cnt);
  }

  updateUser(
    id: number,
    data: { displayName?: string; role?: UserRole; passwordHash?: string },
  ): UserRecord | null {
    const existing = this.getUserById(id);
    if (!existing) return null;
    const nextDisplay = data.displayName !== undefined ? data.displayName.trim() : existing.displayName;
    const nextRole = data.role ?? existing.role;
    if (data.passwordHash) {
      this.db
        .prepare('UPDATE users SET display_name = ?, role = ?, password_hash = ? WHERE id = ?')
        .run(nextDisplay, nextRole, data.passwordHash, id);
    } else {
      this.db
        .prepare('UPDATE users SET display_name = ?, role = ? WHERE id = ?')
        .run(nextDisplay, nextRole, id);
    }
    return this.getUserById(id);
  }

  deleteOtherSessionsForUser(userId: number, keepToken?: string): void {
    if (keepToken) {
      this.db
        .prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?')
        .run(userId, keepToken);
    } else {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    }
  }

  createUser(
    username: string,
    displayName: string,
    role: UserRole,
    passwordHash: string,
  ): UserRecord {
    const info = this.db
      .prepare(
        'INSERT INTO users (username, display_name, role, password_hash) VALUES (?, ?, ?, ?)',
      )
      .run(username.trim(), displayName.trim(), role, passwordHash);
    return this.getUserById(Number(info.lastInsertRowid))!;
  }

  getUserById(id: number): UserRecord | null {
    const row = this.db
      .prepare('SELECT id, username, display_name, role, created_at FROM users WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: Number(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      role: row.role as UserRole,
      createdAt: String(row.created_at),
    };
  }

  getUserWithHashByUsername(
    username: string,
  ): (UserRecord & { passwordHash: string }) | null {
    const row = this.db
      .prepare(
        'SELECT id, username, display_name, role, password_hash, created_at FROM users WHERE username = ?',
      )
      .get(username.trim()) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: Number(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      role: row.role as UserRole,
      passwordHash: String(row.password_hash),
      createdAt: String(row.created_at),
    };
  }

  listUsers(): UserRecord[] {
    const rows = this.db
      .prepare('SELECT id, username, display_name, role, created_at FROM users ORDER BY id ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: Number(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      role: row.role as UserRole,
      createdAt: String(row.created_at),
    }));
  }

  deleteUser(id: number): boolean {
    const info = this.db.prepare('DELETE FROM users WHERE id = ?').run(id);
    return Number(info.changes) > 0;
  }

  createSession(token: string, userId: number, expiresAtIso: string): void {
    this.db
      .prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)')
      .run(token, userId, expiresAtIso);
  }

  getUserBySessionToken(token: string): UserRecord | null {
    const row = this.db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.role, u.created_at, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`,
      )
      .get(token) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (String(row.expires_at) < new Date().toISOString()) {
      this.deleteSession(token);
      return null;
    }
    return {
      id: Number(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      role: row.role as UserRole,
      createdAt: String(row.created_at),
    };
  }

  deleteSession(token: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }

  // --- Employees ---

  listEmployees(includeInactive = true): EmployeeRecord[] {
    const sql = includeInactive
      ? 'SELECT * FROM employees ORDER BY personnel_number ASC, last_name ASC'
      : 'SELECT * FROM employees WHERE active = 1 ORDER BY personnel_number ASC, last_name ASC';
    const rows = this.db.prepare(sql).all() as Array<Record<string, unknown>>;
    return rows.map(mapEmployee);
  }

  getEmployee(id: number): EmployeeRecord | null {
    const row = this.db.prepare('SELECT * FROM employees WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? mapEmployee(row) : null;
  }

  createEmployee(data: {
    personnelNumber: string;
    lastName: string;
    firstName: string;
    active?: boolean;
    entryDate?: string | null;
    exitDate?: string | null;
  }): EmployeeRecord {
    const info = this.db
      .prepare(
        `INSERT INTO employees (personnel_number, last_name, first_name, active, entry_date, exit_date)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        data.personnelNumber.trim(),
        data.lastName.trim(),
        data.firstName.trim(),
        data.active === false ? 0 : 1,
        data.entryDate ?? null,
        data.exitDate ?? null,
      );
    return this.getEmployee(Number(info.lastInsertRowid))!;
  }

  updateEmployee(
    id: number,
    data: {
      personnelNumber: string;
      lastName: string;
      firstName: string;
      active: boolean;
      entryDate?: string | null;
      exitDate?: string | null;
    },
  ): EmployeeRecord | null {
    const info = this.db
      .prepare(
        `UPDATE employees SET
          personnel_number = ?,
          last_name = ?,
          first_name = ?,
          active = ?,
          entry_date = ?,
          exit_date = ?
        WHERE id = ?`,
      )
      .run(
        data.personnelNumber.trim(),
        data.lastName.trim(),
        data.firstName.trim(),
        data.active ? 1 : 0,
        data.entryDate ?? null,
        data.exitDate ?? null,
        id,
      );
    if (Number(info.changes) === 0) return null;
    return this.getEmployee(id);
  }

  deleteEmployee(id: number): boolean {
    const info = this.db.prepare('DELETE FROM employees WHERE id = ?').run(id);
    return Number(info.changes) > 0;
  }

  // --- Wage Groups ---

  listWageGroups(): WageGroupRecord[] {
    const groups = this.db
      .prepare('SELECT id, name FROM wage_groups ORDER BY id ASC')
      .all() as Array<Record<string, unknown>>;

    return groups.map((g) => {
      const id = Number(g.id);
      const rates = (
        this.db
          .prepare(
            'SELECT id, wage_group_id, effective_from, hourly_wage FROM wage_group_rates WHERE wage_group_id = ? ORDER BY effective_from ASC',
          )
          .all(id) as Array<Record<string, unknown>>
      ).map((r) => ({
        id: Number(r.id),
        wageGroupId: Number(r.wage_group_id),
        effectiveFrom: String(r.effective_from),
        hourlyWage: Number(r.hourly_wage),
      }));

      const usage = this.db
        .prepare('SELECT COUNT(DISTINCT employee_id) AS cnt FROM employee_contracts WHERE wage_group_id = ?')
        .get(id) as { cnt: number };

      return {
        id,
        name: String(g.name),
        rates,
        employeeCount: Number(usage.cnt),
      };
    });
  }

  getWageGroup(id: number): WageGroupRecord | null {
    return this.listWageGroups().find((g) => g.id === id) ?? null;
  }

  createWageGroup(
    name: string,
    rates: Array<{ effectiveFrom: string; hourlyWage: number }>,
  ): WageGroupRecord {
    this.db.exec('BEGIN');
    try {
      const info = this.db.prepare('INSERT INTO wage_groups (name) VALUES (?)').run(name.trim());
      const id = Number(info.lastInsertRowid);
      const stmt = this.db.prepare(
        'INSERT INTO wage_group_rates (wage_group_id, effective_from, hourly_wage) VALUES (?, ?, ?)',
      );
      for (const r of rates) {
        stmt.run(id, r.effectiveFrom, r.hourlyWage);
      }
      this.db.exec('COMMIT');
      return this.getWageGroup(id)!;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  updateWageGroup(
    id: number,
    name: string,
    rates: Array<{ effectiveFrom: string; hourlyWage: number }>,
  ): WageGroupRecord | null {
    if (!this.getWageGroup(id)) return null;
    this.db.exec('BEGIN');
    try {
      this.db.prepare('UPDATE wage_groups SET name = ? WHERE id = ?').run(name.trim(), id);
      this.db.prepare('DELETE FROM wage_group_rates WHERE wage_group_id = ?').run(id);
      const stmt = this.db.prepare(
        'INSERT INTO wage_group_rates (wage_group_id, effective_from, hourly_wage) VALUES (?, ?, ?)',
      );
      for (const r of rates) {
        stmt.run(id, r.effectiveFrom, r.hourlyWage);
      }
      this.db.exec('COMMIT');
      return this.getWageGroup(id);
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  deleteWageGroup(id: number): { deleted: boolean; inUse: boolean } {
    const usage = this.db
      .prepare('SELECT COUNT(DISTINCT employee_id) AS cnt FROM employee_contracts WHERE wage_group_id = ?')
      .get(id) as { cnt: number };
    if (Number(usage.cnt) > 0) {
      return { deleted: false, inUse: true };
    }
    const info = this.db.prepare('DELETE FROM wage_groups WHERE id = ?').run(id);
    return { deleted: Number(info.changes) > 0, inUse: false };
  }

  listEmployeeIdsUsingWageGroup(wageGroupId: number): number[] {
    const rows = this.db
      .prepare('SELECT DISTINCT employee_id FROM employee_contracts WHERE wage_group_id = ?')
      .all(wageGroupId) as Array<{ employee_id: number }>;
    return rows.map((r) => Number(r.employee_id));
  }

  // --- Contracts ---

  listContracts(employeeId: number): ContractHistoryRecord[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM employee_contracts WHERE employee_id = ? ORDER BY effective_from ASC',
      )
      .all(employeeId) as Array<Record<string, unknown>>;
    return rows.map((row) => {
      const targetHours = Number(row.target_hours);
      const workdaysPerMonth = Number(row.workdays_per_month);
      const fallbackDaily =
        workdaysPerMonth > 0 ? round2(targetHours / workdaysPerMonth) : 8;
      return {
        id: Number(row.id),
        employeeId: Number(row.employee_id),
        effectiveFrom: String(row.effective_from),
        targetHours,
        workdaysPerMonth,
        dailyHours:
          row.daily_hours === null || row.daily_hours === undefined
            ? fallbackDaily
            : Number(row.daily_hours),
        annualVacationDays:
          row.annual_vacation_days === null || row.annual_vacation_days === undefined
            ? workdaysPerMonth
            : Number(row.annual_vacation_days),
        hourlyWage: Number(row.hourly_wage),
        standardPayoutHours: Number(row.standard_payout_hours),
        wageGroupId:
          row.wage_group_id === null || row.wage_group_id === undefined
            ? null
            : Number(row.wage_group_id),
      };
    });
  }

  replaceContracts(
    employeeId: number,
    contracts: Array<
      MonthlyContractTerms & { effectiveFrom: string; wageGroupId?: number | null }
    >,
  ): ContractHistoryRecord[] {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM employee_contracts WHERE employee_id = ?').run(employeeId);
      const stmt = this.db.prepare(
        `INSERT INTO employee_contracts
          (employee_id, effective_from, target_hours, workdays_per_month, daily_hours, annual_vacation_days, hourly_wage, standard_payout_hours, wage_group_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const c of contracts) {
        const dailyHours =
          c.dailyHours !== undefined && Number.isFinite(c.dailyHours) && c.dailyHours > 0
            ? c.dailyHours
            : c.workdaysPerMonth > 0
              ? round2(c.targetHours / c.workdaysPerMonth)
              : 8;
        const annualVacationDays =
          c.annualVacationDays !== undefined &&
          Number.isFinite(c.annualVacationDays) &&
          c.annualVacationDays >= 0
            ? c.annualVacationDays
            : c.workdaysPerMonth;
        stmt.run(
          employeeId,
          c.effectiveFrom,
          c.targetHours,
          c.workdaysPerMonth,
          dailyHours,
          annualVacationDays,
          c.hourlyWage,
          c.standardPayoutHours,
          c.wageGroupId ?? null,
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return this.listContracts(employeeId);
  }

  // --- Opening Balances ---

  getOpeningBalances(employeeId: number, year: number): YearOpeningBalances | null {
    const row = this.db
      .prepare(
        'SELECT vacation_hours, overtime_hours, previous_hourly_wage FROM year_opening_balances WHERE employee_id = ? AND year = ?',
      )
      .get(employeeId, year) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      vacationHours: Number(row.vacation_hours),
      overtimeHours: Number(row.overtime_hours),
      previousHourlyWage: Number(row.previous_hourly_wage),
    };
  }

  upsertOpeningBalances(
    employeeId: number,
    year: number,
    opening: YearOpeningBalances,
  ): YearOpeningBalances {
    this.db
      .prepare(
        `INSERT INTO year_opening_balances (employee_id, year, vacation_hours, overtime_hours, previous_hourly_wage)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(employee_id, year) DO UPDATE SET
           vacation_hours = excluded.vacation_hours,
           overtime_hours = excluded.overtime_hours,
           previous_hourly_wage = excluded.previous_hourly_wage`,
      )
      .run(
        employeeId,
        year,
        opening.vacationHours,
        opening.overtimeHours,
        opening.previousHourlyWage,
      );
    return opening;
  }

  deleteOpeningBalances(employeeId: number, year: number): boolean {
    const info = this.db
      .prepare('DELETE FROM year_opening_balances WHERE employee_id = ? AND year = ?')
      .run(employeeId, year);
    return Number(info.changes) > 0;
  }

  // --- Month Records & Daily Entries ---

  listMonthRecordsForYear(employeeId: number, year: number): MonthMetaRecord[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM month_records WHERE employee_id = ? AND year = ? ORDER BY month ASC',
      )
      .all(employeeId, year) as Array<Record<string, unknown>>;
    return rows.map(mapMonthMeta);
  }

  getMonthRecord(employeeId: number, year: number, month: number): MonthMetaRecord | null {
    const row = this.db
      .prepare('SELECT * FROM month_records WHERE employee_id = ? AND year = ? AND month = ?')
      .get(employeeId, year, month) as Record<string, unknown> | undefined;
    return row ? mapMonthMeta(row) : null;
  }

  listDailyEntriesForYear(employeeId: number, year: number): DailyEntryInput[] {
    const prefix = `${String(year).padStart(4, '0')}-%`;
    const rows = this.db
      .prepare(
        'SELECT * FROM daily_entries WHERE employee_id = ? AND date LIKE ? ORDER BY date ASC',
      )
      .all(employeeId, prefix) as Array<Record<string, unknown>>;
    return rows.map(mapDailyEntry);
  }

  hasAnyDataForYear(employeeId: number, year: number): boolean {
    const prefix = `${String(year).padStart(4, '0')}-%`;
    const m = this.db
      .prepare('SELECT 1 FROM month_records WHERE employee_id = ? AND year = ? LIMIT 1')
      .get(employeeId, year);
    if (m) return true;
    const d = this.db
      .prepare('SELECT 1 FROM daily_entries WHERE employee_id = ? AND date LIKE ? LIMIT 1')
      .get(employeeId, prefix);
    if (d) return true;
    const o = this.db
      .prepare('SELECT 1 FROM year_opening_balances WHERE employee_id = ? AND year = ? LIMIT 1')
      .get(employeeId, year);
    return Boolean(o);
  }

  getLatestYearWithDataBefore(employeeId: number, year: number): number | null {
    const row = this.db
      .prepare(
        `SELECT MAX(yr) AS max_year FROM (
           SELECT year AS yr FROM month_records WHERE employee_id = ? AND year < ?
           UNION ALL
           SELECT CAST(substr(date, 1, 4) AS INTEGER) AS yr FROM daily_entries
             WHERE employee_id = ? AND CAST(substr(date, 1, 4) AS INTEGER) < ?
           UNION ALL
           SELECT year AS yr FROM year_opening_balances WHERE employee_id = ? AND year < ?
         )`,
      )
      .get(employeeId, year, employeeId, year, employeeId, year) as
      | { max_year?: number | null }
      | undefined;
    return row?.max_year !== null && row?.max_year !== undefined ? Number(row.max_year) : null;
  }

  getLatestYearWithData(employeeId: number): number | null {
    const row = this.db
      .prepare(
        `SELECT MAX(yr) AS max_year FROM (
           SELECT year AS yr FROM month_records WHERE employee_id = ?
           UNION ALL
           SELECT CAST(substr(date, 1, 4) AS INTEGER) AS yr FROM daily_entries
             WHERE employee_id = ?
           UNION ALL
           SELECT year AS yr FROM year_opening_balances WHERE employee_id = ?
         )`,
      )
      .get(employeeId, employeeId, employeeId) as { max_year?: number | null } | undefined;
    return row?.max_year !== null && row?.max_year !== undefined ? Number(row.max_year) : null;
  }

  saveMonthData(
    employeeId: number,
    year: number,
    month: number,
    data: {
      payoutTargetHours: number;
      kugHours: number;
      bonusHours: number;
      isLocked: boolean;
      isFinalSettlement?: boolean;
      days: DailyEntryInput[];
    },
  ): void {
    const monthPrefix = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-%`;
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO month_records
            (employee_id, year, month, payout_target_hours, kug_hours, bonus_hours, is_locked, is_final_settlement, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(employee_id, year, month) DO UPDATE SET
             payout_target_hours = excluded.payout_target_hours,
             kug_hours = excluded.kug_hours,
             bonus_hours = excluded.bonus_hours,
             is_locked = excluded.is_locked,
             is_final_settlement = excluded.is_final_settlement,
             updated_at = datetime('now')`,
        )
        .run(
          employeeId,
          year,
          month,
          data.payoutTargetHours,
          data.kugHours,
          data.bonusHours,
          data.isLocked ? 1 : 0,
          data.isFinalSettlement ? 1 : 0,
        );

      this.db
        .prepare('DELETE FROM daily_entries WHERE employee_id = ? AND date LIKE ?')
        .run(employeeId, monthPrefix);

      const insertDay = this.db.prepare(
        `INSERT INTO daily_entries
          (employee_id, date, shift_start_minutes, shift_end_minutes, work_minutes, is_vacation, is_sick, holiday_minutes, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const day of data.days) {
        const isEmpty =
          day.shiftStartMinutes === null &&
          day.shiftEndMinutes === null &&
          day.workMinutes === 0 &&
          !day.isVacation &&
          !day.isSick &&
          day.holidayMinutes === 0 &&
          !(day.note && day.note.trim().length > 0);
        if (isEmpty) continue;

        insertDay.run(
          employeeId,
          day.date,
          day.shiftStartMinutes,
          day.shiftEndMinutes,
          day.workMinutes,
          day.isVacation ? 1 : 0,
          day.isSick ? 1 : 0,
          day.holidayMinutes,
          day.note ?? '',
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  // --- Backup ---

  createBackupSnapshot(targetFilePath: string): void {
    fs.mkdirSync(path.dirname(targetFilePath), { recursive: true });
    if (fs.existsSync(targetFilePath)) {
      fs.unlinkSync(targetFilePath);
    }
    const escaped = targetFilePath.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escaped}';`);
  }

  pruneAutoBackups(backupsDir: string, retentionDays = 28): number {
    if (!fs.existsSync(backupsDir)) return 0;
    const days = Math.min(3650, Math.max(1, Math.round(retentionDays || 28)));
    const cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000;
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => f.startsWith('stukoapp-auto-') && f.endsWith('.db'))
      .sort()
      .reverse();

    let removed = 0;
    // Always keep the newest automatic backup even if retention is very short
    for (const file of files.slice(1)) {
      const fullPath = path.join(backupsDir, file);
      const dateMatch = /^stukoapp-auto-(\d{4}-\d{2}-\d{2})\.db$/.exec(file);
      let fileMs: number;
      if (dateMatch) {
        fileMs = Date.parse(`${dateMatch[1]}T23:59:59Z`);
      } else {
        try {
          fileMs = fs.statSync(fullPath).mtimeMs;
        } catch {
          continue;
        }
      }
      if (Number.isFinite(fileMs) && fileMs < cutoffMs) {
        try {
          fs.unlinkSync(fullPath);
          removed += 1;
        } catch {
          // ignore cleanup failure
        }
      }
    }
    return removed;
  }

  runDailyAutoBackup(backupsDir: string, retentionDays = 28): string | null {
    if (this.dbPath === ':memory:') return null;
    fs.mkdirSync(backupsDir, { recursive: true });
    const today = new Date().toISOString().slice(0, 10);
    const target = path.join(backupsDir, `stukoapp-auto-${today}.db`);
    if (!fs.existsSync(target)) {
      this.createBackupSnapshot(target);
    }
    this.pruneAutoBackups(backupsDir, retentionDays);
    return target;
  }

  /**
   * Lists available local backup files in backupsDir (newest first).
   */
  listLocalBackups(backupsDir: string): Array<{ filename: string; sizeBytes: number; modifiedAt: string }> {
    if (!fs.existsSync(backupsDir)) return [];
    return fs
      .readdirSync(backupsDir)
      .filter((f) => f.endsWith('.db') && !f.includes('..') && !f.includes('/') && !f.includes('\\'))
      .map((filename) => {
        const stat = fs.statSync(path.join(backupsDir, filename));
        return {
          filename,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  }

  /**
   * Validates that a file is a healthy SQLite StuKoApp backup containing required tables.
   */
  static validateBackupFile(filePath: string): { valid: boolean; reason?: string } {
    if (!fs.existsSync(filePath)) {
      return { valid: false, reason: 'FILE_NOT_FOUND' };
    }
    const header = Buffer.alloc(16);
    const fd = fs.openSync(filePath, 'r');
    try {
      const bytesRead = fs.readSync(fd, header, 0, 16, 0);
      if (bytesRead < 16 || header.subarray(0, 15).toString('utf8') !== 'SQLite format 3') {
        return { valid: false, reason: 'NOT_SQLITE_FILE' };
      }
    } finally {
      fs.closeSync(fd);
    }

    let checkDb: DatabaseSync | null = null;
    try {
      checkDb = new DatabaseSync(filePath, { readOnly: true });
      const integrity = checkDb.prepare('PRAGMA integrity_check').get() as
        | { integrity_check?: string }
        | undefined;
      if (integrity?.integrity_check !== 'ok') {
        return { valid: false, reason: 'CORRUPT_DATABASE' };
      }
      const tables = new Set(
        (
          checkDb
            .prepare("SELECT name FROM sqlite_master WHERE type='table'")
            .all() as Array<{ name: string }>
        ).map((r) => r.name),
      );
      const required = ['company_settings', 'users', 'employees', 'month_records', 'daily_entries'];
      for (const reqTable of required) {
        if (!tables.has(reqTable)) {
          return { valid: false, reason: 'INVALID_STUKOAPP_BACKUP' };
        }
      }
      return { valid: true };
    } catch {
      return { valid: false, reason: 'UNREADABLE_SQLITE' };
    } finally {
      if (checkDb) {
        try {
          checkDb.close();
        } catch {
          // ignore
        }
      }
    }
  }

  /**
   * Safely restores the database from a validated backup file.
   * Creates a pre-restore safety snapshot first, swaps the database cleanly,
   * removes stale WAL/SHM sidecars, reopens SQLite, and runs idempotent migrations.
   */
  restoreFromBackupFile(sourcePath: string, backupsDir?: string): { preRestoreBackup: string | null } {
    if (this.dbPath === ':memory:') {
      throw new Error('RESTORE_NOT_SUPPORTED_IN_MEMORY');
    }
    const check = StuKoDatabase.validateBackupFile(sourcePath);
    if (!check.valid) {
      throw new Error(check.reason ?? 'INVALID_BACKUP');
    }

    let preRestoreBackup: string | null = null;
    if (backupsDir) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const safetyPath = path.join(backupsDir, `stukoapp-before-restore-${stamp}.db`);
      this.createBackupSnapshot(safetyPath);
      preRestoreBackup = path.basename(safetyPath);
    }

    // Close live handle, remove WAL/SHM sidecars, copy validated backup into place, reopen
    this.db.close();
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${this.dbPath}${suffix}`;
      if (fs.existsSync(sidecar)) {
        fs.unlinkSync(sidecar);
      }
    }
    fs.copyFileSync(sourcePath, this.dbPath);

    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.migrate();

    return { preRestoreBackup };
  }
}

function mapEmployee(row: Record<string, unknown>): EmployeeRecord {
  return {
    id: Number(row.id),
    personnelNumber: String(row.personnel_number),
    lastName: String(row.last_name),
    firstName: String(row.first_name),
    active: Boolean(row.active),
    entryDate: row.entry_date ? String(row.entry_date) : null,
    exitDate: row.exit_date ? String(row.exit_date) : null,
    createdAt: String(row.created_at),
  };
}

function mapMonthMeta(row: Record<string, unknown>): MonthMetaRecord {
  return {
    employeeId: Number(row.employee_id),
    year: Number(row.year),
    month: Number(row.month),
    payoutTargetHours: Number(row.payout_target_hours),
    kugHours: Number(row.kug_hours),
    bonusHours: Number(row.bonus_hours),
    isLocked: Boolean(row.is_locked),
    isFinalSettlement: Boolean(row.is_final_settlement),
    updatedAt: String(row.updated_at),
  };
}

function mapDailyEntry(row: Record<string, unknown>): DailyEntryInput {
  return {
    date: String(row.date),
    shiftStartMinutes:
      row.shift_start_minutes === null || row.shift_start_minutes === undefined
        ? null
        : Number(row.shift_start_minutes),
    shiftEndMinutes:
      row.shift_end_minutes === null || row.shift_end_minutes === undefined
        ? null
        : Number(row.shift_end_minutes),
    workMinutes: Number(row.work_minutes ?? 0),
    isVacation: Boolean(row.is_vacation),
    isSick: Boolean(row.is_sick),
    holidayMinutes: Number(row.holiday_minutes ?? 0),
    note: row.note ? String(row.note) : undefined,
  };
}
