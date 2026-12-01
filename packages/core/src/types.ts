/**
 * Supported UI and print locales.
 */
export type Locale = 'de' | 'en';

/**
 * German federal state codes for automatic public holiday calculation,
 * or 'NONE' for custom/non-German holiday calendars.
 */
export type FederalState =
  | 'BW'
  | 'BY'
  | 'BE'
  | 'BB'
  | 'HB'
  | 'HH'
  | 'HE'
  | 'MV'
  | 'NI'
  | 'NW'
  | 'RP'
  | 'SL'
  | 'SN'
  | 'ST'
  | 'SH'
  | 'TH'
  | 'NONE';

/**
 * Language-neutral public holiday identifiers.
 */
export type HolidayKey =
  | 'NEW_YEAR'
  | 'EPIPHANY'
  | 'WOMENS_DAY'
  | 'GOOD_FRIDAY'
  | 'EASTER_SUNDAY'
  | 'EASTER_MONDAY'
  | 'LABOUR_DAY'
  | 'ASCENSION_DAY'
  | 'WHIT_SUNDAY'
  | 'WHIT_MONDAY'
  | 'CORPUS_CHRISTI'
  | 'ASSUMPTION_DAY'
  | 'CHILDRENS_DAY'
  | 'GERMAN_UNITY_DAY'
  | 'REFORMATION_DAY'
  | 'ALL_SAINTS_DAY'
  | 'REPENTANCE_DAY'
  | 'CHRISTMAS_DAY_1'
  | 'CHRISTMAS_DAY_2'
  | 'CUSTOM';

export interface HolidayDefinition {
  /** ISO date string YYYY-MM-DD */
  date: string;
  key: HolidayKey;
  /** Optional custom label (used when key === 'CUSTOM' or overriding default name) */
  customName?: string;
}

/**
 * Company-wide calculation settings.
 */
export interface CompanySettings {
  companyName: string;
  defaultLocale: Locale;
  currency: string;
  federalState: FederalState;
  /** Night bonus percentage (e.g. 15 for 15%) */
  nightBonusPercent: number;
  /** Night bonus start in minutes from midnight (e.g. 22:00 = 1320) */
  nightWindowStartMinutes: number;
  /**
   * Night bonus end in minutes from midnight.
   * Configurable (e.g. 06:00 = 360 as default, or 05:59 = 359).
   */
  nightWindowEndMinutes: number;
  /** Holiday bonus percentage (e.g. 100 for 100%) */
  holidayBonusPercent: number;
  /**
   * Optional April 1st rollover (default: true).
   * At the end of March, vacation balance exceeding the Q1 accrual (Jan–Mar)
   * is transferred into the overtime account so prior-year days do not expire.
   */
  aprilVacationRolloverEnabled: boolean;
  /**
   * Optional value-account wage adjustment for the OVERTIME account (default: false).
   * Note: Per German law (§ 11 Abs. 1 S. 2 BUrlG), the VACATION account is NEVER
   * reduced on a wage increase. For overtime, only enable when backed by an explicit
   * contractual or collective agreement (Wertguthaben-Klausel).
   */
  overtimeWageAdjustmentEnabled: boolean;
  /** Optional additional custom holidays */
  customHolidays?: HolidayDefinition[];
  /** Optional custom topbar background color (hex, e.g. #182334) */
  headerBgColor?: string;
  /** Optional custom topbar banner image as data URL (PNG/JPEG/WebP) */
  headerBannerDataUrl?: string;
  /** Optional human-friendly network alias (e.g. "buchhaltung" -> http://buchhaltung.local:8080) */
  networkAlias?: string;
  /** Retention period in days for automatic daily server backups (default: 28 = 4 weeks) */
  backupRetentionDays?: number;
  /** Optional automatic calendar-day holiday hours calculation in timesheet (default: false) */
  autoHolidayHoursEnabled?: boolean;
}

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: '',
  defaultLocale: 'de',
  currency: 'EUR',
  federalState: 'NI',
  nightBonusPercent: 15,
  nightWindowStartMinutes: 22 * 60, // 22:00
  nightWindowEndMinutes: 6 * 60, // 06:00
  holidayBonusPercent: 100,
  aprilVacationRolloverEnabled: true,
  overtimeWageAdjustmentEnabled: false,
  headerBgColor: '#182334',
  headerBannerDataUrl: '',
  networkAlias: '',
  backupRetentionDays: 28,
  autoHolidayHoursEnabled: false,
};

/**
 * Monthly contract parameters for an employee (1 = January .. 12 = December).
 */
export interface MonthlyContractTerms {
  /** Contractual target hours for the month (Sollstunden), e.g. 160 */
  targetHours: number;
  /** Reference workdays per month (Arbeitstage pro Monat), e.g. 20 */
  workdaysPerMonth: number;
  /** Working hours per day (Arbeitsstunden pro Tag) used for vacation/sick credit, e.g. 8 */
  dailyHours?: number;
  /** Contractual annual vacation entitlement in days (Urlaub/Jahr in Tagen; statutory 4 weeks = workdaysPerMonth), e.g. 20 */
  annualVacationDays?: number;
  /** Hourly gross wage in currency units (e.g. EUR), e.g. 12.5 */
  hourlyWage: number;
  /** Desired standard monthly payout hours (Regel-Auszahlung, informational/default) */
  standardPayoutHours: number;
}

/**
 * Opening balances carried over from the previous calendar year.
 */
export interface YearOpeningBalances {
  /** Vacation account balance at end of prior year (decimal hours) */
  vacationHours: number;
  /** Overtime account balance at end of prior year (decimal hours) */
  overtimeHours: number;
  /** Hourly wage at end of prior year (used if overtimeWageAdjustmentEnabled is true) */
  previousHourlyWage: number;
}

/**
 * Daily working-time entry for a single calendar day.
 */
export interface DailyEntryInput {
  /** ISO date YYYY-MM-DD */
  date: string;
  /** Shift start in minutes from midnight (0..1439), null if no shift */
  shiftStartMinutes: number | null;
  /** Shift end in minutes from midnight (0..1439), null if no shift */
  shiftEndMinutes: number | null;
  /** Net working time in minutes (from vehicle tablet / time tracker) */
  workMinutes: number;
  /** Vacation flag ('U') */
  isVacation: boolean;
  /** Sick leave flag ('K'); takes precedence over isVacation */
  isSick: boolean;
  /** Holiday hours worked (in minutes) eligible for holiday surcharge */
  holidayMinutes: number;
  /** Optional note */
  note?: string;
}

/**
 * Inputs for a single month (1..12).
 */
export interface MonthInput {
  /** Calendar year, e.g. 2024 */
  year: number;
  /** Month number 1..12 */
  month: number;
  /** Contract parameters effective for this month */
  contract: MonthlyContractTerms;
  /** Desired payout hours for this month (E50) */
  payoutTargetHours: number;
  /** Short-time work hours (Kurzarbeitergeld, KUG) */
  kugHours: number;
  /** Positive bonus hours credited directly to the overtime account */
  bonusHours: number;
  /** When true (final settlement on exit), remaining vacation account hours are paid out as vacation pay instead of overtime */
  isFinalSettlement?: boolean;
  /** Daily entries for days in this month */
  days: DailyEntryInput[];
}

export type ValidationSeverity = 'error' | 'warning';

export type ValidationCode =
  | 'NEGATIVE_PAUSE'
  | 'INCOMPLETE_SHIFT'
  | 'INVALID_TIME_OF_DAY'
  | 'NEGATIVE_DURATION'
  | 'NEGATIVE_BONUS'
  | 'NEGATIVE_AMOUNT'
  | 'INVALID_CONTRACT_TERMS'
  | 'DUPLICATE_DATE'
  | 'DATE_OUT_OF_MONTH'
  | 'MISSING_PAYOUT_TARGET';

export interface ValidationIssue {
  severity: ValidationSeverity;
  code: ValidationCode;
  /** Optional ISO date YYYY-MM-DD or month index */
  date?: string;
  month?: number;
  params?: Record<string, string | number>;
}

export type MonthNoticeCode = 'SICK_CAPPED_BY_TARGET' | 'VACATION_CAPPED_BY_PAYOUT';

export interface MonthNotice {
  code: MonthNoticeCode;
  /** Effective paid hours (decimal) */
  paidHours: number;
  /** Effective paid minutes */
  paidMinutes: number;
  /** Original accrued hours before cap (decimal) */
  accruedHours: number;
}

export interface DailyCalculationResult {
  date: string;
  holidayKey: HolidayKey | null;
  holidayCustomName?: string;
  shiftStartMinutes: number | null;
  shiftEndMinutes: number | null;
  shiftDurationMinutes: number;
  pauseMinutes: number;
  workMinutes: number;
  isVacation: boolean;
  isSick: boolean;
  /** Daily vacation credit in minutes (0 if not vacation or overridden by sick) */
  vacationMinutes: number;
  /** Daily sick credit in minutes */
  sickMinutes: number;
  /** Night bonus minutes (0 when holidayMinutes > 0) */
  nightBonusMinutes: number;
  holidayMinutes: number;
  issues: ValidationIssue[];
}

/**
 * The "green header" row for payroll accounting (Lohnbuchhaltung).
 */
export interface PayrollSummary {
  /** Regular wage hours = workedPaidHours + vacationPaidHours */
  lohnHours: number;
  /** Overtime account payout hours (positive = withdrawal from overtime account) */
  zeitkontoHours: number;
  /** Night bonus hours (decimal) */
  nightHours: number;
  /** Paid sick leave hours */
  sickHours: number;
  /** Holiday surcharge hours (decimal) */
  holidayHours: number;
  /** Night bonus amount in currency (rounded to 2 decimals) */
  nightBonusAmount: number;
  /** Holiday bonus amount in currency (rounded to 2 decimals) */
  holidayBonusAmount: number;
  /** Total bonus amount in currency (rounded to 2 decimals) */
  totalBonusAmount: number;
}

export interface VacationAccountMonth {
  previousBalance: number;
  accrual: number;
  daysTaken: number;
  /** Negative number representing hours deducted from vacation account */
  hoursTaken: number;
  /** Negative number in March when April 1st rollover transfers excess to overtime */
  rolloverAdjustment: number;
  closingBalance: number;
}

export interface OvertimeAccountMonth {
  /** Raw prior-month closing balance before any optional wage adjustment */
  rawPreviousBalance: number;
  /** Balance entering the month after optional wage adjustment */
  previousBalance: number;
  /** Hours lost/gained by optional wage adjustment (rawPreviousBalance - previousBalance) */
  wageAdjustmentDelta: number;
  earned: number;
  /** Negative number when hours are paid out from the overtime account */
  paidOut: number;
  bonus: number;
  /** Positive number in March when April 1st rollover transfers excess vacation */
  vacationRolloverIn: number;
  closingBalance: number;
}

export interface MonthCalculationResult {
  year: number;
  month: number;
  isFinalSettlement: boolean;
  contract: MonthlyContractTerms;
  /** Daily factor in minutes = (targetHours / workdaysPerMonth) * 60 */
  dailyFactorMinutes: number;
  days: DailyCalculationResult[];
  totals: {
    workMinutes: number;
    workHours: number;
    vacationAccruedMinutes: number;
    vacationAccruedHours: number;
    sickAccruedMinutes: number;
    sickAccruedHours: number;
    nightBonusMinutes: number;
    nightBonusHours: number;
    holidayMinutes: number;
    holidayHours: number;
    workdaysTotal: number;
    workdaysOver8Hours: number;
  };
  payout: {
    targetHours: number;
    workedHours: number;
    kugHours: number;
    sickHours: number;
    sickDays: number;
    vacationHours: number;
    vacationDays: number;
    overtimeHours: number;
    /** Sum check: worked + kug + sick + vacation + overtime === target */
    isConsistent: boolean;
  };
  surcharges: {
    hourlyWageUsed: number;
    nightRatePerHour: number;
    nightBonusAmount: number;
    holidayRatePerHour: number;
    holidayBonusAmount: number;
    totalBonusAmount: number;
  };
  payroll: PayrollSummary;
  vacationAccount: VacationAccountMonth;
  overtimeAccount: OvertimeAccountMonth;
  /** Total combined account balance at end of this month (vacation + overtime) */
  totalAccountBalance: number;
  /** Monetary value of combined account balance at this month's hourly wage */
  totalAccountValue: number;
  /** Previous month hourly wage (for displaying wage change notice) */
  previousHourlyWage: number;
  wageChanged: boolean;
  notices: MonthNotice[];
  issues: ValidationIssue[];
}

export interface YearReconciliation {
  openingBalance: number;
  totalWorkedHours: number;
  totalVacationAccrual: number;
  totalBonusHours: number;
  totalKugHours: number;
  totalSickHours: number;
  totalPaidOutHours: number;
  totalWageAdjustmentDelta: number;
  closingBalance: number;
  /**
   * Balance proof (Statistik B24:B33):
   * opening + worked + vacationAccrual + bonus + kug + sick - paidOut - wageAdjustment - closing
   * Must be 0 (within floating-point epsilon).
   */
  balanceDifference: number;
  isBalanced: boolean;
  totalWorkdays: number;
  totalWorkdaysOver8Hours: number;
}

export interface YearCalculationResult {
  year: number;
  openingBalances: YearOpeningBalances;
  months: MonthCalculationResult[];
  closingVacationHours: number;
  closingVacationValue: number;
  closingOvertimeHours: number;
  closingOvertimeValue: number;
  closingTotalHours: number;
  closingTotalValue: number;
  reconciliation: YearReconciliation;
  issues: ValidationIssue[];
  hasErrors: boolean;
}
