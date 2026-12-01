import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMPANY_SETTINGS,
  calcAprilVacationRollover,
  calcAuPaymentHours,
  calcAutoHolidayMinutes,
  calcNightBonusMinutes,
  calcShiftDurationMinutes,
  calcWageAdjustmentDelta,
  calculateYear,
  formatMinutesAsHHMM,
  getHolidaysForYear,
  nextIsoDate,
  parseDurationMinutes,
  parseTimeOfDay,
  round2,
  type CompanySettings,
  type MonthInput,
  type MonthlyContractTerms,
} from './index.js';

const STD_CONTRACT: MonthlyContractTerms = {
  targetHours: 160,
  workdaysPerMonth: 20,
  hourlyWage: 13.0,
  standardPayoutHours: 160,
};

function makeEmptyYearInputs(
  year: number,
  contract: MonthlyContractTerms = STD_CONTRACT,
): MonthInput[] {
  return Array.from({ length: 12 }, (_, idx) => ({
    year,
    month: idx + 1,
    contract: { ...contract },
    payoutTargetHours: contract.standardPayoutHours,
    kugHours: 0,
    bonusHours: 0,
    days: [],
  }));
}

describe('time utilities & night window math', () => {
  it('parses and formats times and durations accurately', () => {
    expect(parseTimeOfDay('06:21')).toBe(381);
    expect(parseTimeOfDay('22:00')).toBe(1320);
    expect(parseTimeOfDay('24:00')).toBeNull();
    expect(parseDurationMinutes('164:38')).toBe(9878);
    expect(formatMinutesAsHHMM(9878)).toBe('164:38');
    expect(formatMinutesAsHHMM(-198)).toBe('-3:18');
  });

  it('computes daytime and overnight shift durations', () => {
    expect(calcShiftDurationMinutes(6 * 60, 16 * 60)).toBe(600);
    expect(calcShiftDurationMinutes(22 * 60, 6 * 60)).toBe(480);
    expect(calcShiftDurationMinutes(23 * 60 + 30, 5 * 60 + 15)).toBe(345);
    expect(calcShiftDurationMinutes(8 * 60, 8 * 60)).toBe(0);
  });

  it('calculates configurable night bonus windows (06:00 vs 05:59) and respects work cap', () => {
    const start = parseTimeOfDay('05:42')!;
    const end = parseTimeOfDay('13:40')!;
    // With 22:00–06:00: 18 minutes night bonus
    expect(calcNightBonusMinutes(start, end, 412, 22 * 60, 6 * 60)).toBe(18);
    // With configurable 22:00–05:59 (legacy setting): 17 minutes
    expect(calcNightBonusMinutes(start, end, 412, 22 * 60, 5 * 60 + 59)).toBe(17);

    // Overnight shift 21:00–07:00 = 8h in night window (22:00–06:00), capped by 6:30 net work
    expect(
      calcNightBonusMinutes(21 * 60, 7 * 60, 6 * 60 + 30, 22 * 60, 6 * 60),
    ).toBe(390);

    // Shift starting inside night window 23:00–04:00 with 4:30 work
    expect(
      calcNightBonusMinutes(23 * 60, 4 * 60, 4 * 60 + 30, 22 * 60, 6 * 60),
    ).toBe(270);
  });
});

describe('German public holidays', () => {
  it('computes Lower Saxony (NI) 2024 holidays accurately', () => {
    const holidays = getHolidaysForYear(2024, 'NI');
    expect(holidays.map((h) => `${h.date}:${h.key}`)).toEqual([
      '2024-01-01:NEW_YEAR',
      '2024-03-29:GOOD_FRIDAY',
      '2024-04-01:EASTER_MONDAY',
      '2024-05-01:LABOUR_DAY',
      '2024-05-09:ASCENSION_DAY',
      '2024-05-20:WHIT_MONDAY',
      '2024-10-03:GERMAN_UNITY_DAY',
      '2024-10-31:REFORMATION_DAY',
      '2024-12-25:CHRISTMAS_DAY_1',
      '2024-12-26:CHRISTMAS_DAY_2',
    ]);
  });

  it('supports custom holiday calendars with state NONE', () => {
    const holidays = getHolidaysForYear(2025, 'NONE', [
      { date: '2025-07-04', key: 'CUSTOM', customName: 'Company Day' },
    ]);
    expect(holidays).toHaveLength(1);
    expect(holidays[0]?.customName).toBe('Company Day');
  });
});

describe('core business rules & agreed bugfixes', () => {
  it('fixes bug #1: AUZahlung caps sick pay at contractual targetHours when targetHours < payoutTarget', () => {
    // Employee wants 180h payout, contract target is 160h, worked 120h, accrued 64h sick
    // Max sick pay = min(160, 180) - 120 - 0 = 40h (NOT 60h!)
    expect(calcAuPaymentHours(160, 180, 120, 0, 64)).toBe(40);

    const months = makeEmptyYearInputs(2025);
    months[0]!.payoutTargetHours = 180;
    // 15 worked days x 8h = 120h + 8 sick days x 8h = 64h
    for (let d = 1; d <= 15; d++) {
      months[0]!.days.push({
        date: `2025-01-${String(d).padStart(2, '0')}`,
        shiftStartMinutes: 8 * 60,
        shiftEndMinutes: 17 * 60,
        workMinutes: 8 * 60,
        isVacation: false,
        isSick: false,
        holidayMinutes: 0,
      });
    }
    for (let d = 16; d <= 23; d++) {
      months[0]!.days.push({
        date: `2025-01-${String(d).padStart(2, '0')}`,
        shiftStartMinutes: null,
        shiftEndMinutes: null,
        workMinutes: 0,
        isVacation: false,
        isSick: true,
        holidayMinutes: 0,
      });
    }

    const res = calculateYear(
      2025,
      { vacationHours: 40, overtimeHours: 50, previousHourlyWage: 13.0 },
      months,
      DEFAULT_COMPANY_SETTINGS,
    );
    const jan = res.months[0]!;
    expect(jan.payout.workedHours).toBe(120);
    expect(jan.payout.sickHours).toBe(40);
    expect(jan.payout.overtimeHours).toBe(20); // remaining 20h paid from overtime account
    expect(jan.payout.isConsistent).toBe(true);
    expect(jan.notices.some((n) => n.code === 'SICK_CAPPED_BY_TARGET')).toBe(true);
    expect(res.reconciliation.isBalanced).toBe(true);
  });

  it('fixes bug #2: uses the respective month hourly wage for surcharges after a mid-year raise', () => {
    const months = makeEmptyYearInputs(2025);
    // Wage increase in July from 13.00 to 15.00
    for (let i = 6; i < 12; i++) {
      months[i]!.contract.hourlyWage = 15.0;
    }
    // Night shift in July: 22:00–06:00 (8h night)
    months[6]!.days.push({
      date: '2025-07-10',
      shiftStartMinutes: 22 * 60,
      shiftEndMinutes: 6 * 60,
      workMinutes: 8 * 60,
      isVacation: false,
      isSick: false,
      holidayMinutes: 0,
    });
    // Worked holiday in July: 8h holiday -> suppresses night bonus on same day
    months[6]!.days.push({
      date: '2025-07-11',
      shiftStartMinutes: 22 * 60,
      shiftEndMinutes: 6 * 60,
      workMinutes: 8 * 60,
      isVacation: false,
      isSick: false,
      holidayMinutes: 8 * 60,
    });

    const res = calculateYear(
      2025,
      { vacationHours: 0, overtimeHours: 0, previousHourlyWage: 13.0 },
      months,
      DEFAULT_COMPANY_SETTINGS,
    );
    const jul = res.months[6]!;
    expect(jul.surcharges.hourlyWageUsed).toBe(15.0);
    expect(jul.totals.nightBonusHours).toBe(8); // second day suppressed by holiday
    expect(jul.surcharges.nightBonusAmount).toBe(round2(8 * 15 * 0.15)); // 18.00 EUR
    expect(jul.surcharges.holidayBonusAmount).toBe(round2(8 * 15 * 1.0)); // 120.00 EUR
    expect(jul.surcharges.totalBonusAmount).toBe(138.0);
  });

  it('enforces § 11 BUrlG (point #5): never reduces vacation on wage increase; overtime adjustment is opt-in', () => {
    const months = makeEmptyYearInputs(2025, { ...STD_CONTRACT, hourlyWage: 14.0 });
    const opening = { vacationHours: 100, overtimeHours: 80, previousHourlyWage: 12.0 };

    // Default (overtimeWageAdjustmentEnabled = false): neither account reduced
    const defaultRes = calculateYear(2025, opening, months, {
      ...DEFAULT_COMPANY_SETTINGS,
      overtimeWageAdjustmentEnabled: false,
    });
    expect(defaultRes.months[0]!.vacationAccount.previousBalance).toBe(100);
    expect(defaultRes.months[0]!.overtimeAccount.previousBalance).toBe(80);
    expect(defaultRes.months[0]!.overtimeAccount.wageAdjustmentDelta).toBe(0);
    expect(defaultRes.reconciliation.isBalanced).toBe(true);

    // Opt-in (overtimeWageAdjustmentEnabled = true): ONLY overtime adjusted, vacation untouched!
    const optInRes = calculateYear(2025, opening, months, {
      ...DEFAULT_COMPANY_SETTINGS,
      overtimeWageAdjustmentEnabled: true,
    });
    const expectedDelta = calcWageAdjustmentDelta(12, 14, 80);
    expect(optInRes.months[0]!.vacationAccount.previousBalance).toBe(100);
    expect(optInRes.months[0]!.overtimeAccount.wageAdjustmentDelta).toBeCloseTo(expectedDelta, 6);
    expect(optInRes.months[0]!.overtimeAccount.previousBalance).toBeCloseTo(
      (80 * 12) / 14,
      6,
    );
    expect(optInRes.reconciliation.isBalanced).toBe(true);
  });

  it('supports optional April 1st vacation rollover (point #6, default enabled)', () => {
    // Q1 accrual = 3 * (160/12) = 40h; opening vacation = 100h, no vacation taken -> 100h excess transferred in March
    expect(calcAprilVacationRollover(40, 126.6666667, 13.3333333, 0)).toBeCloseTo(100, 5);

    const months = makeEmptyYearInputs(2025);
    const opening = { vacationHours: 100, overtimeHours: 20, previousHourlyWage: 13.0 };

    const withRollover = calculateYear(2025, opening, months, {
      ...DEFAULT_COMPANY_SETTINGS,
      aprilVacationRolloverEnabled: true,
    });
    expect(withRollover.months[2]!.vacationAccount.rolloverAdjustment).toBeCloseTo(-100, 5);
    expect(withRollover.months[2]!.vacationAccount.closingBalance).toBeCloseTo(40, 5);
    expect(withRollover.months[2]!.overtimeAccount.vacationRolloverIn).toBeCloseTo(100, 5);
    expect(withRollover.reconciliation.isBalanced).toBe(true);

    const withoutRollover = calculateYear(2025, opening, months, {
      ...DEFAULT_COMPANY_SETTINGS,
      aprilVacationRolloverEnabled: false,
    });
    expect(withoutRollover.months[2]!.vacationAccount.rolloverAdjustment).toBe(0);
    expect(withoutRollover.months[2]!.vacationAccount.closingBalance).toBeCloseTo(140, 5);
    expect(withoutRollover.reconciliation.isBalanced).toBe(true);
  });

  it('rejects negative breaks (point #7) and enforces K precedence over U', () => {
    const months = makeEmptyYearInputs(2025);
    months[0]!.days.push(
      {
        date: '2025-01-05',
        shiftStartMinutes: 6 * 60 + 50,
        shiftEndMinutes: 13 * 60 + 29, // 6:39 shift duration
        workMinutes: 9 * 60 + 57, // exceeds shift duration -> negative break!
        isVacation: false,
        isSick: false,
        holidayMinutes: 0,
      },
      {
        date: '2025-01-06',
        shiftStartMinutes: null,
        shiftEndMinutes: null,
        workMinutes: 0,
        isVacation: true,
        isSick: true, // K must override U
        holidayMinutes: 0,
      },
    );

    const settings: CompanySettings = { ...DEFAULT_COMPANY_SETTINGS };
    const res = calculateYear(
      2025,
      { vacationHours: 0, overtimeHours: 0, previousHourlyWage: 13.0 },
      months,
      settings,
    );

    expect(res.hasErrors).toBe(true);
    expect(res.issues.some((i) => i.code === 'NEGATIVE_PAUSE' && i.date === '2025-01-05')).toBe(
      true,
    );
    const jan6 = res.months[0]!.days[1]!;
    expect(jan6.sickMinutes).toBe(480);
    expect(jan6.vacationMinutes).toBe(0);
  });

  it('uses explicit dailyHours for vacation/sick credit and annualVacationDays / 12 for monthly accrual', () => {
    // 20 workdays/month, 7.5 h/day, 24 vacation days/year -> 24 * 7.5 = 180 h/year -> 15 h/month accrual
    const customContract: MonthlyContractTerms = {
      targetHours: 150,
      workdaysPerMonth: 20,
      dailyHours: 7.5,
      annualVacationDays: 24,
      hourlyWage: 14.0,
      standardPayoutHours: 150,
    };
    const months = makeEmptyYearInputs(2025, customContract);
    months[0]!.days.push(
      {
        date: '2025-01-02',
        shiftStartMinutes: null,
        shiftEndMinutes: null,
        workMinutes: 0,
        isVacation: true,
        isSick: false,
        holidayMinutes: 0,
      },
      {
        date: '2025-01-03',
        shiftStartMinutes: null,
        shiftEndMinutes: null,
        workMinutes: 0,
        isVacation: false,
        isSick: true,
        holidayMinutes: 0,
      },
    );

    const res = calculateYear(
      2025,
      { vacationHours: 0, overtimeHours: 0, previousHourlyWage: 14.0 },
      months,
      DEFAULT_COMPANY_SETTINGS,
    );
    const jan = res.months[0]!;
    expect(jan.dailyFactorMinutes).toBe(450); // 7:30 h
    expect(jan.days[0]!.vacationMinutes).toBe(450);
    expect(jan.days[1]!.sickMinutes).toBe(450);
    expect(jan.vacationAccount.accrual).toBeCloseTo(15, 6); // 24 * 7.5 / 12
    expect(res.reconciliation.totalVacationAccrual).toBeCloseTo(180, 6);
    expect(res.reconciliation.isBalanced).toBe(true);
  });

  it('settles vacation and overtime separately in final settlement without negative overtime', () => {
    // Opening: 40h vacation + 25h overtime; worked 80h in January; accrual = 160/12 = 13.3333h
    // Vacation payout = 40 + 13.3333 = 53.3333h (in Lohn), Overtime payout = 25h (in Zeitkonto)
    // Total payout = 80 + 53.3333 + 25 = 158.3333h -> both accounts close at exactly 0.00h!
    const months = makeEmptyYearInputs(2025);
    for (let i = 1; i < 12; i++) {
      months[i]!.payoutTargetHours = 0;
    }
    for (let d = 1; d <= 10; d++) {
      months[0]!.days.push({
        date: `2025-01-${String(d).padStart(2, '0')}`,
        shiftStartMinutes: 8 * 60,
        shiftEndMinutes: 16 * 60,
        workMinutes: 8 * 60,
        isVacation: false,
        isSick: false,
        holidayMinutes: 0,
      });
    }
    const accrual = 160 / 12;
    months[0]!.isFinalSettlement = true;
    months[0]!.payoutTargetHours = 80 + (40 + accrual) + 25;

    const res = calculateYear(
      2025,
      { vacationHours: 40, overtimeHours: 25, previousHourlyWage: 13.0 },
      months,
      DEFAULT_COMPANY_SETTINGS,
    );
    const jan = res.months[0]!;
    expect(jan.isFinalSettlement).toBe(true);
    expect(jan.payout.workedHours).toBeCloseTo(80, 6);
    expect(jan.payout.vacationHours).toBeCloseTo(40 + accrual, 6);
    expect(jan.payout.overtimeHours).toBeCloseTo(25, 6);
    expect(jan.vacationAccount.closingBalance).toBeCloseTo(0, 6);
    expect(jan.overtimeAccount.closingBalance).toBeCloseTo(0, 6);
    expect(jan.totalAccountBalance).toBeCloseTo(0, 6);
    expect(jan.payroll.lohnHours).toBeCloseTo(80 + 40 + accrual, 6);
    expect(jan.payroll.zeitkontoHours).toBeCloseTo(25, 6);
    expect(res.reconciliation.isBalanced).toBe(true);
  });

  it('calculates calendar-day-exact auto holiday minutes including overnight and year rollover', () => {
    // Daytime shift on a holiday: full net work minutes (capped by holiday day)
    expect(calcAutoHolidayMinutes(8 * 60, 16 * 60 + 30, 8 * 60, true, false)).toBe(8 * 60);
    // Overnight into holiday (e.g. 30.04. 22:00–06:00): 6:00 on 01.05.
    expect(calcAutoHolidayMinutes(22 * 60, 6 * 60, 8 * 60, false, true)).toBe(6 * 60);
    // Overnight into holiday with 30m break (7:30 net work): still 6:00 holiday (capped by work)
    expect(calcAutoHolidayMinutes(22 * 60, 6 * 60, 7 * 60 + 30, false, true)).toBe(6 * 60);
    // Overnight out of holiday (e.g. 01.05. 22:00–06:00): 2:00 on 01.05.
    expect(calcAutoHolidayMinutes(22 * 60, 6 * 60, 8 * 60, true, false)).toBe(2 * 60);
    // Overnight between two consecutive holidays (25.12. -> 26.12.): full 8:00
    expect(calcAutoHolidayMinutes(22 * 60, 6 * 60, 8 * 60, true, true)).toBe(8 * 60);
    // Non-holiday shift: 0
    expect(calcAutoHolidayMinutes(22 * 60, 6 * 60, 8 * 60, false, false)).toBe(0);
    // Work-only entry without start/end on a holiday: full workMinutes
    expect(calcAutoHolidayMinutes(null, null, 6 * 60, true, false)).toBe(6 * 60);
    // Next ISO date rollover across year boundary
    expect(nextIsoDate('2025-12-31')).toBe('2026-01-01');
  });

  it('applies higher-surcharge-wins rule for overnight shifts crossing public holidays', () => {
    const months = makeEmptyYearInputs(2025);
    // April 30 -> May 1 (2025-05-01 is Labour Day in NI): 22:00–06:00, 8:00 work, 6:00 holiday -> 2:00 night
    months[3]!.days.push({
      date: '2025-04-30',
      shiftStartMinutes: 22 * 60,
      shiftEndMinutes: 6 * 60,
      workMinutes: 8 * 60,
      isVacation: false,
      isSick: false,
      holidayMinutes: 6 * 60,
    });
    // May 1 -> May 2: 22:00–06:00, 8:00 work, 2:00 holiday -> 6:00 night
    months[4]!.days.push({
      date: '2025-05-01',
      shiftStartMinutes: 22 * 60,
      shiftEndMinutes: 6 * 60,
      workMinutes: 8 * 60,
      isVacation: false,
      isSick: false,
      holidayMinutes: 2 * 60,
    });
    // May 28 -> May 29 (2025-05-29 is Ascension Day in NI): 22:00–06:00, 7:30 net work, 6:00 holiday -> 1:30 night
    months[4]!.days.push({
      date: '2025-05-28',
      shiftStartMinutes: 22 * 60,
      shiftEndMinutes: 6 * 60,
      workMinutes: 7 * 60 + 30,
      isVacation: false,
      isSick: false,
      holidayMinutes: 6 * 60,
    });
    // May 29 (Ascension Day) with holidayMinutes=0 (e.g. auto-holiday OFF): keeps full 8:00 night bonus
    months[4]!.days.push({
      date: '2025-05-29',
      shiftStartMinutes: 22 * 60,
      shiftEndMinutes: 6 * 60,
      workMinutes: 8 * 60,
      isVacation: false,
      isSick: false,
      holidayMinutes: 0,
    });
    // Dec 31 -> Jan 1 2026 (New Year's Day): 22:00–06:00, 8:00 work, 6:00 holiday -> 2:00 night
    months[11]!.days.push({
      date: '2025-12-31',
      shiftStartMinutes: 22 * 60,
      shiftEndMinutes: 6 * 60,
      workMinutes: 8 * 60,
      isVacation: false,
      isSick: false,
      holidayMinutes: 6 * 60,
    });

    const res = calculateYear(
      2025,
      { vacationHours: 0, overtimeHours: 0, previousHourlyWage: 13.0 },
      months,
      DEFAULT_COMPANY_SETTINGS,
    );

    const apr30 = res.months[3]!.days.find((d) => d.date === '2025-04-30')!;
    expect(apr30.holidayMinutes).toBe(6 * 60);
    expect(apr30.nightBonusMinutes).toBe(2 * 60);

    const may1 = res.months[4]!.days.find((d) => d.date === '2025-05-01')!;
    expect(may1.holidayMinutes).toBe(2 * 60);
    expect(may1.nightBonusMinutes).toBe(6 * 60);

    const may28 = res.months[4]!.days.find((d) => d.date === '2025-05-28')!;
    expect(may28.holidayMinutes).toBe(6 * 60);
    expect(may28.nightBonusMinutes).toBe(90);

    const may29 = res.months[4]!.days.find((d) => d.date === '2025-05-29')!;
    expect(may29.holidayMinutes).toBe(0);
    expect(may29.nightBonusMinutes).toBe(8 * 60);

    const dec31 = res.months[11]!.days.find((d) => d.date === '2025-12-31')!;
    expect(dec31.holidayMinutes).toBe(6 * 60);
    expect(dec31.nightBonusMinutes).toBe(2 * 60);
  });
});
