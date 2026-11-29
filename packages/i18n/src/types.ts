import type {
  FederalState,
  HolidayKey,
  MonthNoticeCode,
  ValidationCode,
} from '@stukoapp/core';

export interface Translations {
  app: {
    name: string;
    subtitle: string;
    version: string;
  };
  common: {
    year: string;
    month: string;
    date: string;
    employee: string;
    personnelNumber: string;
    personnelNumberShort: string;
    name: string;
    status: string;
    total: string;
    hours: string;
    days: string;
    previousYear: string;
    previousMonth: string;
    closing: string;
    createdAt: string;
    asOf: string;
    ok: string;
    error: string;
    warning: string;
    save: string;
    cancel: string;
    print: string;
    exportExcel: string;
    exportCsv: string;
    exportPdf: string;
    signatureLine: string;
  };
  months: readonly [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  payroll: {
    sectionTitle: string;
    lohn: string;
    zeitkonto: string;
    night: string;
    sick: string;
    holiday: string;
    surchargesTotal: string;
  };
  timesheet: {
    pageTitle: string;
    shiftGroup: string;
    hoursGroup: string;
    surchargesGroup: string;
    start: string;
    end: string;
    pause: string;
    work: string;
    vacation: string;
    sick: string;
    night: string;
    holiday: string;
    legend: string;
    payoutSection: string;
    overtime: string;
    kug: string;
    workedHours: string;
    surchargesSection: string;
    accountSection: string;
    toHourAccount: string;
    bonus: string;
  };
  statement: {
    pageTitle: string;
    payoutTitle: string;
    kugFull: string;
    vacationTitle: string;
    accrual: string;
    paidOut: string;
    accountAdjustment: string;
    overtimeTitle: string;
    earned: string;
    bonus: string;
    vacationRolloverIn: string;
    wageChangeTitle: string;
    noWageAdjustment: string;
    priorBalanceAtWage: string;
    adjustment: string;
    newBalanceAtWage: string;
    priorMonthAccount: string;
    aprilRolloverFootnote: string;
  };
  overview: {
    title: string;
    targetHours: string;
    paidHours: string;
    worked: string;
    wageReplacement: string;
    vacation: string;
    overtime: string;
    vacationAccount: string;
    overtimeAccount: string;
    daysTaken: string;
    hoursTaken: string;
    standardPayout: string;
    hourlyWage: string;
    workdaysPerMonth: string;
    dailyFactor: string;
    reconciliationTitle: string;
    openingBalance: string;
    workedTotal: string;
    vacationAccrualTotal: string;
    bonusTotal: string;
    kugTotal: string;
    sickTotal: string;
    paidOutTotal: string;
    wageAdjustmentTotal: string;
    closingBalance: string;
    balancedOk: string;
    balanceMismatch: string;
    workdaysTotal: string;
    workdaysOver8Hours: string;
  };
  settings: {
    title: string;
    companyName: string;
    language: string;
    federalState: string;
    nightBonusPercent: string;
    nightWindowStart: string;
    nightWindowEnd: string;
    holidayBonusPercent: string;
    aprilVacationRollover: string;
    aprilVacationRolloverHint: string;
    overtimeWageAdjustment: string;
    overtimeWageAdjustmentWarning: string;
  };
  holidays: Record<HolidayKey, string>;
  federalStates: Record<FederalState, string>;
  validation: Record<ValidationCode, string>;
  notices: Record<MonthNoticeCode, string>;
}
