import type { FederalState, HolidayDefinition, HolidayKey } from './types.js';
import { toIsoDate } from './time.js';

/**
 * Anonymous Gregorian algorithm for Easter Sunday.
 * Returns a UTC Date for Easter Sunday in the given year.
 */
export function calcEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=March, 4=April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function addDaysIso(baseUtc: Date, offsetDays: number): string {
  const d = new Date(baseUtc.getTime() + offsetDays * 86_400_000);
  return toIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * Buß- und Bettag (Saxony): Wednesday before November 23.
 */
function calcRepentanceDay(year: number): string {
  const nov23 = new Date(Date.UTC(year, 10, 23));
  const dow = nov23.getUTCDay(); // 0=Sun..6=Sat, 3=Wed
  const diff = dow > 3 ? dow - 3 : dow + 4;
  return addDaysIso(nov23, -diff);
}

/**
 * Returns all public holidays for a given year and German federal state,
 * merged with optional custom holiday definitions.
 */
export function getHolidaysForYear(
  year: number,
  state: FederalState,
  customHolidays: HolidayDefinition[] = [],
): HolidayDefinition[] {
  const byDate = new Map<string, HolidayDefinition>();

  const add = (date: string, key: HolidayKey, customName?: string) => {
    byDate.set(date, customName ? { date, key, customName } : { date, key });
  };

  if (state !== 'NONE') {
    const easter = calcEasterSunday(year);

    // 9 nationwide German public holidays
    add(toIsoDate(year, 1, 1), 'NEW_YEAR');
    add(addDaysIso(easter, -2), 'GOOD_FRIDAY');
    add(addDaysIso(easter, 1), 'EASTER_MONDAY');
    add(toIsoDate(year, 5, 1), 'LABOUR_DAY');
    add(addDaysIso(easter, 39), 'ASCENSION_DAY');
    add(addDaysIso(easter, 50), 'WHIT_MONDAY');
    add(toIsoDate(year, 10, 3), 'GERMAN_UNITY_DAY');
    add(toIsoDate(year, 12, 25), 'CHRISTMAS_DAY_1');
    add(toIsoDate(year, 12, 26), 'CHRISTMAS_DAY_2');

    // State-specific public holidays
    if (state === 'BW' || state === 'BY' || state === 'ST') {
      add(toIsoDate(year, 1, 6), 'EPIPHANY');
    }
    if (state === 'BE' || state === 'MV') {
      add(toIsoDate(year, 3, 8), 'WOMENS_DAY');
    }
    if (state === 'BB') {
      add(addDaysIso(easter, 0), 'EASTER_SUNDAY');
      add(addDaysIso(easter, 49), 'WHIT_SUNDAY');
    }
    if (
      state === 'BW' ||
      state === 'BY' ||
      state === 'HE' ||
      state === 'NW' ||
      state === 'RP' ||
      state === 'SL'
    ) {
      add(addDaysIso(easter, 60), 'CORPUS_CHRISTI');
    }
    if (state === 'SL') {
      add(toIsoDate(year, 8, 15), 'ASSUMPTION_DAY');
    }
    if (state === 'TH') {
      add(toIsoDate(year, 9, 20), 'CHILDRENS_DAY');
    }
    if (
      state === 'BB' ||
      state === 'HB' ||
      state === 'HH' ||
      state === 'MV' ||
      state === 'NI' ||
      state === 'SN' ||
      state === 'ST' ||
      state === 'SH' ||
      state === 'TH'
    ) {
      add(toIsoDate(year, 10, 31), 'REFORMATION_DAY');
    }
    if (state === 'BW' || state === 'BY' || state === 'NW' || state === 'RP' || state === 'SL') {
      add(toIsoDate(year, 11, 1), 'ALL_SAINTS_DAY');
    }
    if (state === 'SN') {
      add(calcRepentanceDay(year), 'REPENTANCE_DAY');
    }
  }

  for (const custom of customHolidays) {
    if (custom.date.startsWith(`${String(year).padStart(4, '0')}-`)) {
      byDate.set(custom.date, custom);
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}
