import { getHolidaysForYear } from './holidays.js';
import {
  MINUTES_PER_DAY,
  calcNightBonusMinutes,
  calcNonHolidayNightMinutes,
  calcShiftDurationMinutes,
  decimalHoursToMinutes,
  minutesToDecimalHours,
  nextIsoDate,
  round2,
} from './time.js';
import type {
  CompanySettings,
  DailyCalculationResult,
  DailyEntryInput,
  HolidayDefinition,
  MonthCalculationResult,
  MonthInput,
  MonthNotice,
  ValidationIssue,
  YearCalculationResult,
  YearOpeningBalances,
} from './types.js';

const BALANCE_EPSILON = 1e-6;

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * Calculates sick-pay (AU) hours capped by min(targetHours, payoutTargetHours) - worked - kug.
 * Implements `AUZahlung(Soll, Auszahlung, Arbeit, KUG, Krankstunden)` WITH the bugfix
 * where contractual `targetHours` (Soll) is properly respected as the upper bound.
 */
export function calcAuPaymentHours(
  targetHours: number,
  payoutTargetHours: number,
  workedPaidHours: number,
  kugHours: number,
  sickAccruedHours: number,
): number {
  const capBase = targetHours < payoutTargetHours ? targetHours : payoutTargetHours;
  const maxAllowed = capBase - workedPaidHours - kugHours;
  if (maxAllowed <= 0) return 0;
  return Math.min(maxAllowed, Math.max(0, sickAccruedHours));
}

/**
 * Calculates daily credit for vacation or sick leave: max(0, dailyFactor - worked).
 * Implements `Urlaubstag` and `Kranktag`.
 */
export function calcAbsenceDayMinutes(dailyFactorMinutes: number, workMinutes: number): number {
  return Math.max(0, dailyFactorMinutes - workMinutes);
}

/**
 * Calculates April 1st vacation rollover (end of March):
 * Excess vacation balance above `keepHours` (Q1 accrual = Jan+Feb+Mar) is transferred
 * out of the vacation account into the overtime account.
 * Implements `UrlaubAnpassung(Behalt, Monat, Gutschrift, Genommen)`.
 *
 * Note: `takenHoursNegative` is <= 0 (matching the Calc sign convention).
 */
export function calcAprilVacationRollover(
  keepHours: number,
  previousVacationHours: number,
  monthAccrualHours: number,
  takenHoursNegative: number,
): number {
  const balanceBeforeRollover = previousVacationHours + monthAccrualHours + takenHoursNegative;
  if (balanceBeforeRollover <= keepHours) return 0;
  return Math.max(0, balanceBeforeRollover - keepHours);
}

/**
 * Calculates optional value-account wage adjustment for overtime hours:
 * delta = hours - (hours * oldWage / newWage)
 * Implements `LohnAnpassung(LohnAlt, LohnNeu, Stunden)`.
 */
export function calcWageAdjustmentDelta(
  oldWage: number,
  newWage: number,
  hours: number,
): number {
  if (oldWage === newWage || newWage <= 0 || oldWage <= 0) return 0;
  return hours - (hours * oldWage) / newWage;
}

/**
 * Calculates a single daily working-time row and validates inputs.
 */
export function calculateDay(
  entry: DailyEntryInput,
  dailyFactorMinutes: number,
  settings: CompanySettings,
  holidayMap: Map<string, HolidayDefinition>,
): DailyCalculationResult {
  const issues: ValidationIssue[] = [];

  if (entry.workMinutes < 0 || entry.holidayMinutes < 0) {
    issues.push({
      severity: 'error',
      code: 'NEGATIVE_DURATION',
      date: entry.date,
    });
  }

  const hasStart = entry.shiftStartMinutes !== null;
  const hasEnd = entry.shiftEndMinutes !== null;

  if (hasStart !== hasEnd) {
    issues.push({
      severity: 'error',
      code: 'INCOMPLETE_SHIFT',
      date: entry.date,
    });
  }

  if (
    (entry.shiftStartMinutes !== null &&
      (entry.shiftStartMinutes < 0 || entry.shiftStartMinutes >= MINUTES_PER_DAY)) ||
    (entry.shiftEndMinutes !== null &&
      (entry.shiftEndMinutes < 0 || entry.shiftEndMinutes >= MINUTES_PER_DAY))
  ) {
    issues.push({
      severity: 'error',
      code: 'INVALID_TIME_OF_DAY',
      date: entry.date,
    });
  }

  let shiftDurationMinutes = 0;
  let pauseMinutes = 0;

  if (hasStart && hasEnd) {
    shiftDurationMinutes = calcShiftDurationMinutes(
      entry.shiftStartMinutes!,
      entry.shiftEndMinutes!,
    );
    pauseMinutes = shiftDurationMinutes - entry.workMinutes;
    if (pauseMinutes < 0) {
      issues.push({
        severity: 'error',
        code: 'NEGATIVE_PAUSE',
        date: entry.date,
        params: {
          workMinutes: entry.workMinutes,
          shiftDurationMinutes,
          pauseMinutes,
        },
      });
    }
  }

  const workMinutesSafe = Math.max(0, entry.workMinutes);
  const holidayMinutesSafe = Math.max(0, entry.holidayMinutes);

  // Sick ('K') takes precedence over Vacation ('U')
  const sickMinutes = entry.isSick
    ? calcAbsenceDayMinutes(dailyFactorMinutes, workMinutesSafe)
    : 0;
  const vacationMinutes =
    entry.isVacation && !entry.isSick
      ? calcAbsenceDayMinutes(dailyFactorMinutes, workMinutesSafe)
      : 0;

  const holiday = holidayMap.get(entry.date);
  const tomorrowHoliday = holidayMap.get(nextIsoDate(entry.date));
  const isHolidayToday = Boolean(holiday);
  const isHolidayTomorrow = Boolean(tomorrowHoliday);

  // Higher-surcharge-wins rule: each worked minute receives at most ONE surcharge.
  // When holidayMinutes > 0, only non-holiday night minutes earn night bonus,
  // capped by remaining net work minutes (workMinutes - holidayMinutes).
  let nightBonusMinutes = 0;
  if (hasStart && hasEnd && workMinutesSafe > 0) {
    const rawNight = calcNightBonusMinutes(
      entry.shiftStartMinutes!,
      entry.shiftEndMinutes!,
      workMinutesSafe,
      settings.nightWindowStartMinutes,
      settings.nightWindowEndMinutes,
    );
    if (holidayMinutesSafe <= 0) {
      nightBonusMinutes = rawNight;
    } else {
      const remainingWorkAfterHoliday = Math.max(0, workMinutesSafe - holidayMinutesSafe);
      const nonHolidayNight =
        isHolidayToday || isHolidayTomorrow
          ? calcNonHolidayNightMinutes(
              entry.shiftStartMinutes!,
              entry.shiftEndMinutes!,
              settings.nightWindowStartMinutes,
              settings.nightWindowEndMinutes,
              isHolidayToday,
              isHolidayTomorrow,
            )
          : rawNight;
      nightBonusMinutes = Math.min(rawNight, nonHolidayNight, remainingWorkAfterHoliday);
    }
  }

  return {
    date: entry.date,
    holidayKey: holiday?.key ?? null,
    holidayCustomName: holiday?.customName,
    shiftStartMinutes: entry.shiftStartMinutes,
    shiftEndMinutes: entry.shiftEndMinutes,
    shiftDurationMinutes,
    pauseMinutes,
    workMinutes: workMinutesSafe,
    isVacation: entry.isVacation,
    isSick: entry.isSick,
    vacationMinutes,
    sickMinutes,
    nightBonusMinutes,
    holidayMinutes: holidayMinutesSafe,
    issues,
  };
}

interface MonthCarryIn {
  previousVacationHours: number;
  previousOvertimeHours: number;
  previousHourlyWage: number;
  /** Accrual sum of Jan + Feb (used in March for April 1st rollover) */
  janFebVacationAccrual: number;
}

/**
 * Calculates a single month given carry-in balances from the preceding month.
 */
export function calculateMonth(
  input: MonthInput,
  carryIn: MonthCarryIn,
  settings: CompanySettings,
  holidayMap?: Map<string, HolidayDefinition>,
): MonthCalculationResult {
  const issues: ValidationIssue[] = [];
  const notices: MonthNotice[] = [];

  if (
    input.contract.targetHours < 0 ||
    input.contract.workdaysPerMonth <= 0 ||
    input.contract.hourlyWage < 0
  ) {
    issues.push({
      severity: 'error',
      code: 'INVALID_CONTRACT_TERMS',
      month: input.month,
    });
  }

  if (input.bonusHours < 0) {
    issues.push({
      severity: 'error',
      code: 'NEGATIVE_BONUS',
      month: input.month,
    });
  }

  if (input.kugHours < 0 || input.payoutTargetHours < 0) {
    issues.push({
      severity: 'error',
      code: 'NEGATIVE_AMOUNT',
      month: input.month,
    });
  }

  const effectiveHolidayMap =
    holidayMap ??
    new Map(
      [
        ...getHolidaysForYear(input.year, settings.federalState, settings.customHolidays),
        ...getHolidaysForYear(input.year + 1, settings.federalState, settings.customHolidays),
      ].map((h) => [h.date, h]),
    );

  const effectiveDailyHours =
    input.contract.dailyHours !== undefined && input.contract.dailyHours > 0
      ? input.contract.dailyHours
      : input.contract.workdaysPerMonth > 0
        ? input.contract.targetHours / input.contract.workdaysPerMonth
        : 0;
  const dailyFactorMinutes = decimalHoursToMinutes(effectiveDailyHours);

  const monthPrefix = `${String(input.year).padStart(4, '0')}-${String(input.month).padStart(2, '0')}-`;
  const seenDates = new Set<string>();

  const days: DailyCalculationResult[] = [];
  for (const dayInput of input.days) {
    if (!dayInput.date.startsWith(monthPrefix)) {
      issues.push({
        severity: 'error',
        code: 'DATE_OUT_OF_MONTH',
        date: dayInput.date,
        month: input.month,
      });
    }
    if (seenDates.has(dayInput.date)) {
      issues.push({
        severity: 'error',
        code: 'DUPLICATE_DATE',
        date: dayInput.date,
        month: input.month,
      });
    }
    seenDates.add(dayInput.date);

    const dayResult = calculateDay(dayInput, dailyFactorMinutes, settings, effectiveHolidayMap);
    days.push(dayResult);
    issues.push(...dayResult.issues);
  }

  // Aggregate daily totals
  let workMinutes = 0;
  let vacationAccruedMinutes = 0;
  let sickAccruedMinutes = 0;
  let nightBonusMinutes = 0;
  let holidayMinutes = 0;
  let workdaysTotal = 0;
  let workdaysOver8Hours = 0;
  let vacationDaysWithCredit = 0;
  let sickDaysWithCredit = 0;

  for (const d of days) {
    workMinutes += d.workMinutes;
    vacationAccruedMinutes += d.vacationMinutes;
    sickAccruedMinutes += d.sickMinutes;
    nightBonusMinutes += d.nightBonusMinutes;
    holidayMinutes += d.holidayMinutes;
    if (d.workMinutes > 0) {
      workdaysTotal += 1;
      if (d.workMinutes > 8 * 60) {
        workdaysOver8Hours += 1;
      }
    }
    if (d.vacationMinutes > 0) vacationDaysWithCredit += 1;
    if (d.sickMinutes > 0) sickDaysWithCredit += 1;
  }

  const workHours = minutesToDecimalHours(workMinutes);
  const vacationAccruedHours = minutesToDecimalHours(vacationAccruedMinutes);
  const sickAccruedHours = minutesToDecimalHours(sickAccruedMinutes);
  const nightBonusHours = minutesToDecimalHours(nightBonusMinutes);
  const holidayHours = minutesToDecimalHours(holidayMinutes);

  if (
    input.payoutTargetHours === 0 &&
    (workMinutes > 0 || vacationAccruedMinutes > 0 || sickAccruedMinutes > 0)
  ) {
    issues.push({
      severity: 'warning',
      code: 'MISSING_PAYOUT_TARGET',
      month: input.month,
      params: { standardPayoutHours: input.contract.standardPayoutHours },
    });
  }

  // Monthly payout waterfall:
  // 1) KUG
  const payoutTarget = Math.max(0, input.payoutTargetHours);
  const kugHours = Math.max(0, input.kugHours);

  // 2) Worked hours paid (excess goes to overtime account)
  const remainingAfterKug = Math.max(0, payoutTarget - kugHours);
  const workedPaidHours = Math.min(workHours, remainingAfterKug);
  const overtimeEarnedHours = Math.max(0, workHours - workedPaidHours);

  // 3) Sick pay (AUZahlung — capped by contractual targetHours if targetHours < payoutTarget)
  const sickPaidHours = calcAuPaymentHours(
    input.contract.targetHours,
    payoutTarget,
    workedPaidHours,
    kugHours,
    sickAccruedHours,
  );

  if (sickPaidHours + BALANCE_EPSILON < sickAccruedHours) {
    notices.push({
      code: 'SICK_CAPPED_BY_TARGET',
      paidHours: sickPaidHours,
      paidMinutes: decimalHoursToMinutes(sickPaidHours),
      accruedHours: sickAccruedHours,
    });
  }

  // Vacation account accrual (needed before step 4 so final settlement can settle full vacation balance)
  // Monthly accrual = annual vacation hours / 12 (statutory 4 weeks = workdaysPerMonth * dailyHours)
  const vacPrev = carryIn.previousVacationHours;
  const annualVacationHours =
    input.contract.annualVacationDays !== undefined && input.contract.annualVacationDays >= 0
      ? input.contract.annualVacationDays * effectiveDailyHours
      : input.contract.targetHours;
  const vacAccrual = payoutTarget > 0 ? annualVacationHours / 12 : 0;

  // 4) Vacation hours paid (capped by remaining payout target)
  // In final settlement mode (Schlussabrechnung), the employee's full remaining positive
  // vacation balance is paid out as vacation pay (Urlaubsabgeltung) rather than deducted from overtime.
  const isFinalSettlement = Boolean(input.isFinalSettlement);
  const remainingForVacation = Math.max(
    0,
    payoutTarget - kugHours - workedPaidHours - sickPaidHours,
  );
  const availableVacationForSettlement = isFinalSettlement
    ? Math.max(0, vacPrev + vacAccrual)
    : 0;
  const maxVacationPayout = isFinalSettlement
    ? Math.max(vacationAccruedHours, availableVacationForSettlement)
    : vacationAccruedHours;
  const vacationPaidHours = Math.min(maxVacationPayout, remainingForVacation);

  if (vacationPaidHours + BALANCE_EPSILON < vacationAccruedHours) {
    notices.push({
      code: 'VACATION_CAPPED_BY_PAYOUT',
      paidHours: vacationPaidHours,
      paidMinutes: decimalHoursToMinutes(vacationPaidHours),
      accruedHours: vacationAccruedHours,
    });
  }

  // 5) Overtime withdrawal fills any remaining payout target
  const overtimeWithdrawnHours =
    payoutTarget - kugHours - workedPaidHours - sickPaidHours - vacationPaidHours;

  const payoutSum =
    kugHours + workedPaidHours + sickPaidHours + vacationPaidHours + overtimeWithdrawnHours;
  const payoutConsistent = Math.abs(payoutSum - payoutTarget) < BALANCE_EPSILON;

  // Surcharges in currency — ALWAYS using THIS month's hourly wage (bug #2 fixed!)
  const hourlyWage = input.contract.hourlyWage;
  const nightRatePerHour = (hourlyWage * settings.nightBonusPercent) / 100;
  const holidayRatePerHour = (hourlyWage * settings.holidayBonusPercent) / 100;
  const nightBonusAmount = round2(nightBonusHours * nightRatePerHour);
  const holidayBonusAmount = round2(holidayHours * holidayRatePerHour);
  const totalBonusAmount = round2(nightBonusAmount + holidayBonusAmount);

  // Accounts & wage change handling
  const wageChanged = carryIn.previousHourlyWage !== hourlyWage;

  // Vacation account: NEVER reduced on wage increase (§ 11 Abs. 1 S. 2 BUrlG)
  const vacHoursTaken = normalizeZero(-vacationPaidHours);

  let vacRolloverOut = 0;
  if (settings.aprilVacationRolloverEnabled && input.month === 3) {
    const q1KeepHours = carryIn.janFebVacationAccrual + vacAccrual;
    vacRolloverOut = calcAprilVacationRollover(q1KeepHours, vacPrev, vacAccrual, vacHoursTaken);
  }
  const vacClosing = vacPrev + vacAccrual + vacHoursTaken - vacRolloverOut;

  // Overtime account: wage adjustment ONLY when explicitly enabled in company settings
  const rawOtPrev = carryIn.previousOvertimeHours;
  const otWageDelta =
    settings.overtimeWageAdjustmentEnabled && wageChanged
      ? calcWageAdjustmentDelta(carryIn.previousHourlyWage, hourlyWage, rawOtPrev)
      : 0;
  const otPrevAdjusted = rawOtPrev - otWageDelta;
  const otPaidOut = normalizeZero(-overtimeWithdrawnHours);
  const otBonus = Math.max(0, input.bonusHours);
  const otClosing = otPrevAdjusted + overtimeEarnedHours + otPaidOut + otBonus + vacRolloverOut;

  const totalAccountBalance = vacClosing + otClosing;
  const totalAccountValue = round2(totalAccountBalance * hourlyWage);

  return {
    year: input.year,
    month: input.month,
    isFinalSettlement,
    contract: input.contract,
    dailyFactorMinutes,
    days,
    totals: {
      workMinutes,
      workHours,
      vacationAccruedMinutes,
      vacationAccruedHours,
      sickAccruedMinutes,
      sickAccruedHours,
      nightBonusMinutes,
      nightBonusHours,
      holidayMinutes,
      holidayHours,
      workdaysTotal,
      workdaysOver8Hours,
    },
    payout: {
      targetHours: payoutTarget,
      workedHours: workedPaidHours,
      kugHours,
      sickHours: sickPaidHours,
      sickDays: sickPaidHours > 0 ? sickDaysWithCredit : 0,
      vacationHours: vacationPaidHours,
      vacationDays: vacationPaidHours > 0 ? vacationDaysWithCredit : 0,
      overtimeHours: overtimeWithdrawnHours,
      isConsistent: payoutConsistent,
    },
    surcharges: {
      hourlyWageUsed: hourlyWage,
      nightRatePerHour,
      nightBonusAmount,
      holidayRatePerHour,
      holidayBonusAmount,
      totalBonusAmount,
    },
    payroll: {
      lohnHours: workedPaidHours + vacationPaidHours,
      zeitkontoHours: overtimeWithdrawnHours,
      nightHours: nightBonusHours,
      sickHours: sickPaidHours,
      holidayHours,
      nightBonusAmount,
      holidayBonusAmount,
      totalBonusAmount,
    },
    vacationAccount: {
      previousBalance: vacPrev,
      accrual: vacAccrual,
      daysTaken: vacationPaidHours > 0 ? vacationDaysWithCredit : 0,
      hoursTaken: vacHoursTaken,
      rolloverAdjustment: normalizeZero(-vacRolloverOut),
      closingBalance: vacClosing,
    },
    overtimeAccount: {
      rawPreviousBalance: rawOtPrev,
      previousBalance: otPrevAdjusted,
      wageAdjustmentDelta: otWageDelta,
      earned: overtimeEarnedHours,
      paidOut: otPaidOut,
      bonus: otBonus,
      vacationRolloverIn: vacRolloverOut,
      closingBalance: otClosing,
    },
    totalAccountBalance,
    totalAccountValue,
    previousHourlyWage: carryIn.previousHourlyWage,
    wageChanged,
    notices,
    issues,
  };
}

/**
 * Calculates all 12 months of a calendar year sequentially with carry-overs,
 * April 1st rollover, and annual balance reconciliation.
 */
export function calculateYear(
  year: number,
  openingBalances: YearOpeningBalances,
  monthInputs: MonthInput[],
  settings: CompanySettings,
): YearCalculationResult {
  const holidayMap = new Map(
    [
      ...getHolidaysForYear(year, settings.federalState, settings.customHolidays),
      ...getHolidaysForYear(year + 1, settings.federalState, settings.customHolidays),
    ].map((h) => [h.date, h]),
  );

  const sortedInputs = [...monthInputs].sort((a, b) => a.month - b.month);
  const months: MonthCalculationResult[] = [];
  const allIssues: ValidationIssue[] = [];

  let prevVacation = openingBalances.vacationHours;
  let prevOvertime = openingBalances.overtimeHours;
  let prevWage = openingBalances.previousHourlyWage;
  let janFebAccrual = 0;

  for (const mInput of sortedInputs) {
    const result = calculateMonth(
      mInput,
      {
        previousVacationHours: prevVacation,
        previousOvertimeHours: prevOvertime,
        previousHourlyWage: prevWage,
        janFebVacationAccrual: janFebAccrual,
      },
      settings,
      holidayMap,
    );
    months.push(result);
    allIssues.push(...result.issues);

    if (mInput.month === 1 || mInput.month === 2) {
      janFebAccrual += result.vacationAccount.accrual;
    }

    prevVacation = result.vacationAccount.closingBalance;
    prevOvertime = result.overtimeAccount.closingBalance;
    prevWage = result.contract.hourlyWage;
  }

  const lastMonth = months[months.length - 1];
  const closingWage = lastMonth ? lastMonth.contract.hourlyWage : openingBalances.previousHourlyWage;
  const closingVacationHours = lastMonth ? lastMonth.vacationAccount.closingBalance : openingBalances.vacationHours;
  const closingOvertimeHours = lastMonth ? lastMonth.overtimeAccount.closingBalance : openingBalances.overtimeHours;
  const closingTotalHours = closingVacationHours + closingOvertimeHours;

  // Annual balance reconciliation (Statistik B24:B33)
  const openingBalance = openingBalances.vacationHours + openingBalances.overtimeHours;
  let totalWorkedHours = 0;
  let totalVacationAccrual = 0;
  let totalBonusHours = 0;
  let totalKugHours = 0;
  let totalSickHours = 0;
  let totalPaidOutHours = 0;
  let totalWageAdjustmentDelta = 0;
  let totalWorkdays = 0;
  let totalWorkdaysOver8Hours = 0;

  for (const m of months) {
    totalWorkedHours += m.totals.workHours;
    totalVacationAccrual += m.vacationAccount.accrual;
    totalBonusHours += m.overtimeAccount.bonus;
    totalKugHours += m.payout.kugHours;
    totalSickHours += m.payout.sickHours;
    totalPaidOutHours += m.payout.targetHours;
    totalWageAdjustmentDelta += m.overtimeAccount.wageAdjustmentDelta;
    totalWorkdays += m.totals.workdaysTotal;
    totalWorkdaysOver8Hours += m.totals.workdaysOver8Hours;
  }

  const balanceDifference =
    openingBalance +
    totalWorkedHours +
    totalVacationAccrual +
    totalBonusHours +
    totalKugHours +
    totalSickHours -
    totalPaidOutHours -
    totalWageAdjustmentDelta -
    closingTotalHours;

  return {
    year,
    openingBalances,
    months,
    closingVacationHours,
    closingVacationValue: round2(closingVacationHours * closingWage),
    closingOvertimeHours,
    closingOvertimeValue: round2(closingOvertimeHours * closingWage),
    closingTotalHours,
    closingTotalValue: round2(closingTotalHours * closingWage),
    reconciliation: {
      openingBalance,
      totalWorkedHours,
      totalVacationAccrual,
      totalBonusHours,
      totalKugHours,
      totalSickHours,
      totalPaidOutHours,
      totalWageAdjustmentDelta,
      closingBalance: closingTotalHours,
      balanceDifference,
      isBalanced: Math.abs(balanceDifference) < BALANCE_EPSILON,
      totalWorkdays,
      totalWorkdaysOver8Hours,
    },
    issues: allIssues,
    hasErrors: allIssues.some((i) => i.severity === 'error'),
  };
}
