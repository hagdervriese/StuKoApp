import type {
  CompanySettings,
  DailyEntryInput,
  HolidayDefinition,
  Locale,
  MonthCalculationResult,
  MonthlyContractTerms,
  PayrollSummary,
  ValidationIssue,
  YearCalculationResult,
  YearOpeningBalances,
} from '@stukoapp/core';

export interface UserInfo {
  id: number;
  username: string;
  displayName: string;
  role: 'admin' | 'viewer';
  createdAt: string;
}

export interface AppStatus {
  version: string;
  needsSetup: boolean;
  user: UserInfo | null;
  companyName: string;
  defaultLocale: Locale;
  headerBgColor: string;
  headerBannerDataUrl: string;
  networkAlias: string;
  aliasUrl: string;
  mdnsActive: boolean;
  lanUrls: string[];
}

export interface WageGroupRateItem {
  id?: number;
  effectiveFrom: string;
  hourlyWage: number;
}

export interface WageGroupItem {
  id: number;
  name: string;
  rates: WageGroupRateItem[];
  employeeCount: number;
}

export interface ContractItem extends MonthlyContractTerms {
  id?: number;
  effectiveFrom: string;
  wageGroupId?: number | null;
}

export interface EmployeeItem {
  id: number;
  personnelNumber: string;
  lastName: string;
  firstName: string;
  active: boolean;
  entryDate: string | null;
  exitDate: string | null;
  contracts: ContractItem[];
}

export interface EmployeeYearData {
  employee: EmployeeItem;
  year: number;
  openingSource: 'explicit' | 'carried_over' | 'default';
  hasPriorYearData: boolean;
  contracts: ContractItem[];
  holidays: HolidayDefinition[];
  monthLocks: Record<number, boolean>;
  calculation: YearCalculationResult;
}

export interface PayrollRow {
  employeeId: number;
  personnelNumber: string;
  lastName: string;
  firstName: string;
  hourlyWage: number;
  wageGroupName: string | null;
  isLocked: boolean;
  hasErrors: boolean;
  totalAccountBalance: number;
  payroll: PayrollSummary;
}

export interface PayrollMonthData {
  year: number;
  month: number;
  companyName: string;
  currency: string;
  rows: PayrollRow[];
  totals: PayrollSummary;
}

export interface OdsImportWarning {
  code:
    | 'NEGATIVE_PAUSE_SHIFT_CLEARED'
    | 'INCOMPLETE_SHIFT_CLEARED'
    | 'NEGATIVE_BONUS_CLAMPED'
    | 'BALANCE_DIFFERENCE_LEGACY_RULES';
  date?: string;
  month?: number;
  params?: Record<string, string | number>;
}

export interface OdsImportPreview {
  templateVersion: string;
  year: number;
  personnelNumber: string;
  lastName: string;
  firstName: string;
  openingBalances: YearOpeningBalances;
  calcClosingBalances: {
    vacationHours: number;
    overtimeHours: number;
    totalHours: number;
    decemberHourlyWage: number;
  };
  recalculatedBalances: {
    vacationHours: number;
    overtimeHours: number;
    totalHours: number;
  };
  balanceDifferenceHours: number;
  contracts: ContractItem[];
  nextYearContract: ContractItem;
  filledMonthsCount: number;
  totalDaysImported: number;
  warnings: OdsImportWarning[];
}

export interface OdsPreviewResponse {
  preview: OdsImportPreview;
  existingEmployee: {
    id: number;
    personnelNumber: string;
    lastName: string;
    firstName: string;
  } | null;
  suggestedWageGroupId: number | null;
  suggestedWageGroupEffectiveFrom: string;
}

export interface AutostartStatus {
  supported: boolean;
  enabled: boolean;
  platform: string;
  mode: 'windows-startup' | 'linux-systemd-user' | 'macos-launchagent' | 'docker' | 'unsupported';
  targetPath: string | null;
}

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
  installKind: 'portable' | 'git' | 'docker';
  canAutoUpdate: boolean;
}

export interface UpdateApplyResult {
  ok: true;
  updatedFrom: string;
  updatedTo: string;
  preUpdateBackup: string | null;
  filesUpdated: boolean;
}

export interface BatchStatementData {
  year: number;
  month: number;
  settings: CompanySettings;
  statements: Array<{
    employee: EmployeeItem;
    monthResult: MonthCalculationResult;
    holidays: HolidayDefinition[];
    reconciliationOk: boolean;
  }>;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly issues?: ValidationIssue[],
    public readonly affectedCount?: number,
    public readonly data?: Record<string, unknown>,
  ) {
    super(code);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
  });
  if (!res.ok) {
    let body: Record<string, unknown> & {
      error?: string;
      issues?: ValidationIssue[];
      affectedCount?: number;
    } = {};
    try {
      body = (await res.json()) as Record<string, unknown> & {
        error?: string;
        issues?: ValidationIssue[];
        affectedCount?: number;
      };
    } catch {
      // ignore
    }
    throw new ApiError(
      res.status,
      body.error ?? 'REQUEST_FAILED',
      body.issues,
      body.affectedCount,
      body,
    );
  }
  return (await res.json()) as T;
}

export const api = {
  getStatus: () => request<AppStatus>('/api/status'),
  setup: (payload: {
    companyName: string;
    defaultLocale: Locale;
    federalState: CompanySettings['federalState'];
    username: string;
    displayName: string;
    password: string;
    seedDemo: boolean;
    demoYear: number;
  }) =>
    request<{ user: UserInfo; settings: CompanySettings }>('/api/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (username: string, password: string) =>
    request<{ user: UserInfo }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST', body: '{}' }),
  changeOwnPassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  getSettings: () => request<{ settings: CompanySettings }>('/api/settings'),
  updateSettings: (settings: CompanySettings) =>
    request<{ settings: CompanySettings; aliasUrl?: string; mdnsActive?: boolean }>(
      '/api/settings',
      {
        method: 'PUT',
        body: JSON.stringify(settings),
      },
    ),

  listUsers: () => request<{ users: UserInfo[] }>('/api/users'),
  createUser: (payload: {
    username: string;
    displayName: string;
    role: 'admin' | 'viewer';
    password: string;
  }) =>
    request<{ user: UserInfo }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (
    id: number,
    payload: {
      displayName: string;
      role: 'admin' | 'viewer';
      password?: string;
    },
  ) =>
    request<{ user: UserInfo }>(`/api/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteUser: (id: number) =>
    request<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE' }),

  listEmployees: () => request<{ employees: EmployeeItem[] }>('/api/employees'),
  createEmployee: (payload: {
    personnelNumber: string;
    lastName: string;
    firstName: string;
    active: boolean;
    entryDate: string | null;
    exitDate: string | null;
    initialContract: ContractItem;
  }) =>
    request<{ employee: EmployeeItem }>('/api/employees', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateEmployee: (
    id: number,
    payload: {
      personnelNumber: string;
      lastName: string;
      firstName: string;
      active: boolean;
      entryDate: string | null;
      exitDate: string | null;
      confirmNegativeBalanceExit?: boolean;
      adminPassword?: string;
    },
  ) =>
    request<{ employee: EmployeeItem }>(`/api/employees/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteEmployee: (id: number, adminPassword: string) =>
    request<{ ok: boolean }>(`/api/employees/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ adminPassword }),
    }),
  saveContracts: (id: number, contracts: ContractItem[]) =>
    request<{ contracts: ContractItem[] }>(`/api/employees/${id}/contracts`, {
      method: 'PUT',
      body: JSON.stringify({ contracts }),
    }),
  saveOpeningBalances: (id: number, year: number, opening: YearOpeningBalances) =>
    request<{ opening: YearOpeningBalances }>(`/api/employees/${id}/years/${year}/opening`, {
      method: 'PUT',
      body: JSON.stringify(opening),
    }),
  resetOpeningBalances: (id: number, year: number) =>
    request<{ ok: boolean }>(`/api/employees/${id}/years/${year}/opening`, {
      method: 'DELETE',
    }),

  getEmployeeYear: (id: number, year: number) =>
    request<EmployeeYearData>(`/api/employees/${id}/years/${year}`),
  saveMonth: (
    id: number,
    year: number,
    month: number,
    payload: {
      payoutTargetHours: number;
      kugHours: number;
      bonusHours: number;
      isLocked: boolean;
      isFinalSettlement?: boolean;
      unlockOnly?: boolean;
      days: DailyEntryInput[];
    },
  ) =>
    request<EmployeeYearData>(`/api/employees/${id}/months/${year}/${month}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getPayrollMonth: (year: number, month: number) =>
    request<PayrollMonthData>(`/api/payroll/${year}/${month}`),
  getPayrollBatch: (year: number, month: number) =>
    request<BatchStatementData>(`/api/payroll/${year}/${month}/batch`),

  listBackups: () =>
    request<{
      backups: Array<{ filename: string; sizeBytes: number; modifiedAt: string }>;
      canRestore: boolean;
    }>('/api/backup/list'),
  restoreBackup: (payload: { filename?: string; fileBase64?: string }) =>
    request<{ ok: boolean; preRestoreBackup: string | null }>('/api/backup/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  previewOdsImport: (fileBase64: string) =>
    request<OdsPreviewResponse>('/api/import/ods/preview', {
      method: 'POST',
      body: JSON.stringify({ fileBase64 }),
    }),
  commitOdsImport: (payload: {
    fileBase64: string;
    mode: 'full_year' | 'opening_next_year';
    personnelNumber: string;
    lastName: string;
    firstName: string;
    attachToEmployeeId?: number | null;
    lockImportedMonths: boolean;
    pinCalcClosingForNextYear: boolean;
    wageGroupId?: number | null;
    wageGroupEffectiveFrom?: string;
  }) =>
    request<{ employeeId: number; importedYear: number; mode: string }>('/api/import/ods/commit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAutostartStatus: () => request<AutostartStatus>('/api/system/autostart'),
  setAutostartEnabled: (enabled: boolean) =>
    request<AutostartStatus>('/api/system/autostart', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    }),
  checkUpdate: () => request<UpdateCheckResult>('/api/system/update-check'),
  applyUpdate: () =>
    request<UpdateApplyResult>('/api/system/update-apply', {
      method: 'POST',
      body: '{}',
    }),

  listWageGroups: () => request<{ wageGroups: WageGroupItem[] }>('/api/wage-groups'),
  createWageGroup: (payload: { name: string; rates: WageGroupRateItem[] }) =>
    request<{ wageGroup: WageGroupItem }>('/api/wage-groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateWageGroup: (
    id: number,
    payload: { name: string; rates: WageGroupRateItem[]; confirmRetroactive?: boolean },
  ) =>
    request<{ wageGroup: WageGroupItem }>(`/api/wage-groups/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteWageGroup: (id: number) =>
    request<{ ok: boolean }>(`/api/wage-groups/${id}`, { method: 'DELETE' }),
};
