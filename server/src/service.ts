import {
  calculateYear,
  getHolidaysForYear,
  round2,
  type DailyEntryInput,
  type HolidayDefinition,
  type MonthInput,
  type MonthlyContractTerms,
  type PayrollSummary,
  type YearCalculationResult,
  type YearOpeningBalances,
} from '@stukoapp/core';
import type {
  ContractHistoryRecord,
  EmployeeRecord,
  MonthMetaRecord,
  StuKoDatabase,
  WageGroupRateRecord,
  WageGroupRecord,
} from './db.js';

const FALLBACK_CONTRACT: MonthlyContractTerms = {
  targetHours: 160,
  workdaysPerMonth: 20,
  hourlyWage: 13.0,
  standardPayoutHours: 160,
};

export interface EmployeeYearResponse {
  employee: EmployeeRecord;
  year: number;
  openingSource: 'explicit' | 'carried_over' | 'default';
  hasPriorYearData: boolean;
  contracts: ContractHistoryRecord[];
  holidays: HolidayDefinition[];
  monthLocks: Record<number, boolean>;
  calculation: YearCalculationResult;
}

export interface PayrollEmployeeRow {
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

export interface PayrollMonthResponse {
  year: number;
  month: number;
  companyName: string;
  currency: string;
  rows: PayrollEmployeeRow[];
  totals: PayrollSummary;
}

export function resolveWageFromRates(
  rates: Array<{ effectiveFrom: string; hourlyWage: number }>,
  year: number,
  month: number,
  fallbackWage: number,
): number {
  if (rates.length === 0) return fallbackWage;
  const key = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  let chosen: { effectiveFrom: string; hourlyWage: number } | undefined;
  for (const r of rates) {
    if (r.effectiveFrom <= key) {
      chosen = r;
    }
  }
  return (chosen ?? rates[0]!).hourlyWage;
}

export function resolveContractForMonth(
  contracts: ContractHistoryRecord[],
  year: number,
  month: number,
  wageGroupsById?: Map<number, WageGroupRecord>,
): MonthlyContractTerms & { wageGroupName: string | null } {
  if (contracts.length === 0) return { ...FALLBACK_CONTRACT, wageGroupName: null };
  const key = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  let chosen: ContractHistoryRecord | undefined;
  for (const c of contracts) {
    if (c.effectiveFrom <= key) {
      chosen = c;
    }
  }
  const effective = chosen ?? contracts[0]!;
  let hourlyWage = effective.hourlyWage;
  let wageGroupName: string | null = null;

  if (effective.wageGroupId !== null && wageGroupsById) {
    const group = wageGroupsById.get(effective.wageGroupId);
    if (group) {
      hourlyWage = resolveWageFromRates(group.rates, year, month, effective.hourlyWage);
      wageGroupName = group.name;
    }
  }

  return {
    targetHours: effective.targetHours,
    workdaysPerMonth: effective.workdaysPerMonth,
    dailyHours: effective.dailyHours,
    annualVacationDays: effective.annualVacationDays,
    hourlyWage,
    standardPayoutHours: effective.standardPayoutHours,
    wageGroupName,
  };
}

export class StuKoService {
  constructor(private readonly db: StuKoDatabase) {}

  getWageGroupMap(): Map<number, WageGroupRecord> {
    return new Map(this.db.listWageGroups().map((g) => [g.id, g]));
  }

  /**
   * Counts locked months across employees assigned to `wageGroupId` whose resolved
   * hourly wage would change under `newRates`.
   */
  countAffectedLockedMonthsForWageGroup(
    wageGroupId: number,
    newRates: Array<{ effectiveFrom: string; hourlyWage: number }>,
  ): number {
    const existingGroup = this.db.getWageGroup(wageGroupId);
    if (!existingGroup) return 0;

    const sortedNewRates = [...newRates].sort((a, b) =>
      a.effectiveFrom.localeCompare(b.effectiveFrom),
    );
    const empIds = this.db.listEmployeeIdsUsingWageGroup(wageGroupId);
    let affected = 0;

    for (const empId of empIds) {
      const contracts = this.db.listContracts(empId);
      const lockedRows = this.db.db
        .prepare('SELECT year, month FROM month_records WHERE employee_id = ? AND is_locked = 1')
        .all(empId) as Array<{ year: number; month: number }>;

      for (const row of lockedRows) {
        const key = `${String(row.year).padStart(4, '0')}-${String(row.month).padStart(2, '0')}`;
        let activeContract: ContractHistoryRecord | undefined;
        for (const c of contracts) {
          if (c.effectiveFrom <= key) activeContract = c;
        }
        const effective = activeContract ?? contracts[0];
        if (!effective || effective.wageGroupId !== wageGroupId) continue;

        const oldWage = resolveWageFromRates(
          existingGroup.rates as WageGroupRateRecord[],
          row.year,
          row.month,
          effective.hourlyWage,
        );
        const nextWage = resolveWageFromRates(
          sortedNewRates,
          row.year,
          row.month,
          effective.hourlyWage,
        );
        if (Math.abs(oldWage - nextWage) > 1e-6) {
          affected += 1;
        }
      }
    }

    return affected;
  }

  resolveOpeningBalances(
    employeeId: number,
    year: number,
    depth = 0,
  ): { opening: YearOpeningBalances; source: 'explicit' | 'carried_over' | 'default' } {
    const explicit = this.db.getOpeningBalances(employeeId, year);
    if (explicit) {
      return { opening: explicit, source: 'explicit' };
    }

    // Automatically carry over from the latest earlier year that has data (up to 5 years back)
    if (depth < 5) {
      const latestPrevYear = this.db.getLatestYearWithDataBefore(employeeId, year);
      if (latestPrevYear !== null && year - latestPrevYear <= 5) {
        const prevYear = this.computeEmployeeYearInternal(employeeId, latestPrevYear, depth + 1);
        if (prevYear) {
          const dec = prevYear.calculation.months[11];
          return {
            opening: {
              vacationHours: prevYear.calculation.closingVacationHours,
              overtimeHours: prevYear.calculation.closingOvertimeHours,
              previousHourlyWage: dec
                ? dec.contract.hourlyWage
                : prevYear.openingBalances.previousHourlyWage,
            },
            source: 'carried_over',
          };
        }
      }
    }

    const contracts = this.db.listContracts(employeeId);
    const janContract = resolveContractForMonth(contracts, year, 1, this.getWageGroupMap());
    return {
      opening: {
        vacationHours: 0,
        overtimeHours: 0,
        previousHourlyWage: janContract.hourlyWage,
      },
      source: 'default',
    };
  }

  private computeEmployeeYearInternal(
    employeeId: number,
    year: number,
    depth: number,
  ): {
    employee: EmployeeRecord;
    openingSource: 'explicit' | 'carried_over' | 'default';
    openingBalances: YearOpeningBalances;
    contracts: ContractHistoryRecord[];
    monthLocks: Record<number, boolean>;
    monthWageGroupNames: Record<number, string | null>;
    calculation: YearCalculationResult;
  } | null {
    const employee = this.db.getEmployee(employeeId);
    if (!employee) return null;

    const settings = this.db.getSettings();
    const contracts = this.db.listContracts(employeeId);
    const { opening, source } = this.resolveOpeningBalances(employeeId, year, depth);
    const monthMetaList = this.db.listMonthRecordsForYear(employeeId, year);
    const monthMetaByNum = new Map<number, MonthMetaRecord>(
      monthMetaList.map((m) => [m.month, m]),
    );

    const allDays = this.db.listDailyEntriesForYear(employeeId, year);
    const daysByMonth = new Map<number, DailyEntryInput[]>();
    for (let m = 1; m <= 12; m++) {
      daysByMonth.set(m, []);
    }
    for (const day of allDays) {
      const monthNum = Number(day.date.slice(5, 7));
      if (monthNum >= 1 && monthNum <= 12) {
        daysByMonth.get(monthNum)!.push(day);
      }
    }

    const monthInputs: MonthInput[] = [];
    const monthLocks: Record<number, boolean> = {};
    const wageGroupMap = this.getWageGroupMap();
    const monthWageGroupNames: Record<number, string | null> = {};

    for (let m = 1; m <= 12; m++) {
      const resolved = resolveContractForMonth(contracts, year, m, wageGroupMap);
      const { wageGroupName, ...contract } = resolved;
      monthWageGroupNames[m] = wageGroupName;
      const meta = monthMetaByNum.get(m);
      const days = daysByMonth.get(m) ?? [];
      monthLocks[m] = meta?.isLocked ?? false;

      monthInputs.push({
        year,
        month: m,
        contract,
        payoutTargetHours: meta ? meta.payoutTargetHours : 0,
        kugHours: meta ? meta.kugHours : 0,
        bonusHours: meta ? meta.bonusHours : 0,
        isFinalSettlement: meta ? meta.isFinalSettlement : false,
        days,
      });
    }

    const calculation = calculateYear(year, opening, monthInputs, settings);
    return {
      employee,
      openingSource: source,
      openingBalances: opening,
      contracts,
      monthLocks,
      monthWageGroupNames,
      calculation,
    };
  }

  computeEmployeeYear(employeeId: number, year: number): EmployeeYearResponse | null {
    const result = this.computeEmployeeYearInternal(employeeId, year, 0);
    if (!result) return null;
    const settings = this.db.getSettings();
    const holidays = getHolidaysForYear(year, settings.federalState, settings.customHolidays);
    const hasPriorYearData = this.db.getLatestYearWithDataBefore(employeeId, year) !== null;
    return {
      employee: result.employee,
      year,
      openingSource: result.openingSource,
      hasPriorYearData,
      contracts: result.contracts,
      holidays,
      monthLocks: result.monthLocks,
      calculation: result.calculation,
    };
  }

  computePayrollMonth(year: number, month: number): PayrollMonthResponse {
    const settings = this.db.getSettings();
    const employees = this.db.listEmployees(true);
    const rows: PayrollEmployeeRow[] = [];

    let totalLohn = 0;
    let totalZeitkonto = 0;
    let totalNight = 0;
    let totalSick = 0;
    let totalHoliday = 0;
    let totalNightAmt = 0;
    let totalHolAmt = 0;

    for (const emp of employees) {
      const yr = this.computeEmployeeYearInternal(emp.id, year, 0);
      if (!yr) continue;
      const monthRes = yr.calculation.months[month - 1];
      if (!monthRes) continue;

      // Include active employees or inactive ones that still have activity in this month
      const hasMonthActivity =
        monthRes.payout.targetHours > 0 ||
        monthRes.totals.workMinutes > 0 ||
        monthRes.totals.holidayMinutes > 0;
      if (!emp.active && !hasMonthActivity) continue;

      rows.push({
        employeeId: emp.id,
        personnelNumber: emp.personnelNumber,
        lastName: emp.lastName,
        firstName: emp.firstName,
        hourlyWage: monthRes.contract.hourlyWage,
        wageGroupName: yr.monthWageGroupNames[month] ?? null,
        isLocked: yr.monthLocks[month] ?? false,
        hasErrors: monthRes.issues.some((i) => i.severity === 'error'),
        totalAccountBalance: monthRes.totalAccountBalance,
        payroll: monthRes.payroll,
      });

      totalLohn += monthRes.payroll.lohnHours;
      totalZeitkonto += monthRes.payroll.zeitkontoHours;
      totalNight += monthRes.payroll.nightHours;
      totalSick += monthRes.payroll.sickHours;
      totalHoliday += monthRes.payroll.holidayHours;
      totalNightAmt += monthRes.payroll.nightBonusAmount;
      totalHolAmt += monthRes.payroll.holidayBonusAmount;
    }

    return {
      year,
      month,
      companyName: settings.companyName,
      currency: settings.currency,
      rows,
      totals: {
        lohnHours: totalLohn,
        zeitkontoHours: totalZeitkonto,
        nightHours: totalNight,
        sickHours: totalSick,
        holidayHours: totalHoliday,
        nightBonusAmount: round2(totalNightAmt),
        holidayBonusAmount: round2(totalHolAmt),
        totalBonusAmount: round2(totalNightAmt + totalHolAmt),
      },
    };
  }

  /**
   * Seeds 100% anonymized sample data for evaluation / demos.
   */
  seedDemoData(year: number): void {
    if (this.db.listEmployees(true).length > 0) return;

    const emp1 = this.db.createEmployee({
      personnelNumber: '101',
      lastName: 'Mustermann',
      firstName: 'Max',
      active: true,
      entryDate: `${year - 2}-03-01`,
    });
    this.db.replaceContracts(emp1.id, [
      {
        effectiveFrom: `${year}-01`,
        targetHours: 160,
        workdaysPerMonth: 20,
        hourlyWage: 13.5,
        standardPayoutHours: 160,
      },
      {
        effectiveFrom: `${year}-07`,
        targetHours: 160,
        workdaysPerMonth: 20,
        hourlyWage: 14.2,
        standardPayoutHours: 160,
      },
    ]);
    this.db.upsertOpeningBalances(emp1.id, year, {
      vacationHours: 48,
      overtimeHours: 32.5,
      previousHourlyWage: 13.0,
    });

    // Populate realistic January & February for Max Mustermann
    const janDays: DailyEntryInput[] = [];
    for (let d = 2; d <= 29; d++) {
      const dow = new Date(Date.UTC(year, 0, d)).getUTCDay();
      if (dow === 0 || dow === 1) continue; // Sun/Mon off
      const date = `${year}-01-${String(d).padStart(2, '0')}`;
      const earlyStart = dow === 6 ? 5 * 60 + 40 : 6 * 60 + 15;
      janDays.push({
        date,
        shiftStartMinutes: earlyStart,
        shiftEndMinutes: 16 * 60 + 30,
        workMinutes: 8 * 60 + 15,
        isVacation: false,
        isSick: false,
        holidayMinutes: 0,
      });
    }
    this.db.saveMonthData(emp1.id, year, 1, {
      payoutTargetHours: 160,
      kugHours: 0,
      bonusHours: 0,
      isLocked: true,
      days: janDays,
    });

    const febDays: DailyEntryInput[] = [];
    for (let d = 1; d <= 28; d++) {
      const dow = new Date(Date.UTC(year, 1, d)).getUTCDay();
      if (dow === 0 || dow === 1) continue;
      const date = `${year}-02-${String(d).padStart(2, '0')}`;
      if (d <= 10) {
        febDays.push({
          date,
          shiftStartMinutes: null,
          shiftEndMinutes: null,
          workMinutes: 0,
          isVacation: true,
          isSick: false,
          holidayMinutes: 0,
        });
      } else {
        febDays.push({
          date,
          shiftStartMinutes: 6 * 60 + 30,
          shiftEndMinutes: 16 * 60,
          workMinutes: 8 * 60,
          isVacation: false,
          isSick: false,
          holidayMinutes: 0,
        });
      }
    }
    this.db.saveMonthData(emp1.id, year, 2, {
      payoutTargetHours: 160,
      kugHours: 0,
      bonusHours: 0,
      isLocked: false,
      days: febDays,
    });

    // Employee 2: Part-time night driver with sick days
    const emp2 = this.db.createEmployee({
      personnelNumber: '102',
      lastName: 'Musterfrau',
      firstName: 'Erika',
      active: true,
      entryDate: `${year - 1}-06-01`,
    });
    this.db.replaceContracts(emp2.id, [
      {
        effectiveFrom: `${year}-01`,
        targetHours: 120,
        workdaysPerMonth: 15,
        hourlyWage: 14.0,
        standardPayoutHours: 120,
      },
    ]);
    this.db.upsertOpeningBalances(emp2.id, year, {
      vacationHours: 24,
      overtimeHours: 18,
      previousHourlyWage: 14.0,
    });

    const emp2Jan: DailyEntryInput[] = [];
    for (let d = 3; d <= 26; d += 2) {
      const date = `${year}-01-${String(d).padStart(2, '0')}`;
      if (d === 15 || d === 17) {
        emp2Jan.push({
          date,
          shiftStartMinutes: null,
          shiftEndMinutes: null,
          workMinutes: 0,
          isVacation: false,
          isSick: true,
          holidayMinutes: 0,
        });
      } else {
        emp2Jan.push({
          date,
          shiftStartMinutes: 21 * 60,
          shiftEndMinutes: 5 * 60 + 30,
          workMinutes: 7 * 60 + 30,
          isVacation: false,
          isSick: false,
          holidayMinutes: 0,
        });
      }
    }
    this.db.saveMonthData(emp2.id, year, 1, {
      payoutTargetHours: 120,
      kugHours: 0,
      bonusHours: 0,
      isLocked: true,
      days: emp2Jan,
    });

    // Employee 3: Full-time employee with holiday work
    const emp3 = this.db.createEmployee({
      personnelNumber: '103',
      lastName: 'Beispiel',
      firstName: 'Jonas',
      active: true,
      entryDate: `${year - 3}-01-15`,
    });
    this.db.replaceContracts(emp3.id, [
      {
        effectiveFrom: `${year}-01`,
        targetHours: 160,
        workdaysPerMonth: 20,
        hourlyWage: 13.8,
        standardPayoutHours: 160,
      },
    ]);
    this.db.upsertOpeningBalances(emp3.id, year, {
      vacationHours: 16,
      overtimeHours: 12,
      previousHourlyWage: 13.8,
    });
    this.db.saveMonthData(emp3.id, year, 1, {
      payoutTargetHours: 160,
      kugHours: 0,
      bonusHours: 4,
      isLocked: false,
      days: [
        {
          date: `${year}-01-01`,
          shiftStartMinutes: 8 * 60,
          shiftEndMinutes: 17 * 60,
          workMinutes: 8 * 60,
          isVacation: false,
          isSick: false,
          holidayMinutes: 8 * 60,
        },
        ...Array.from({ length: 18 }, (_, i) => ({
          date: `${year}-01-${String(i + 4).padStart(2, '0')}`,
          shiftStartMinutes: 7 * 60,
          shiftEndMinutes: 16 * 60,
          workMinutes: 8 * 60,
          isVacation: false,
          isSick: false,
          holidayMinutes: 0,
        })),
      ],
    });
  }
}
