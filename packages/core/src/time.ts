export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_DAY = 24 * 60;

/**
 * Rounds a number to 2 decimal places using half-away-from-zero semantics.
 */
export function round2(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round((Math.abs(value) + Number.EPSILON) * 100)) / 100;
}

/**
 * Converts integer/fractional minutes to decimal hours.
 */
export function minutesToDecimalHours(minutes: number): number {
  return minutes / MINUTES_PER_HOUR;
}

/**
 * Converts decimal hours to rounded integer minutes.
 */
export function decimalHoursToMinutes(hours: number): number {
  return Math.round(hours * MINUTES_PER_HOUR);
}

/**
 * Parses an "HH:MM" or "H:MM" time-of-day string into minutes from midnight (0..1439).
 * Returns null for invalid inputs.
 */
export function parseTimeOfDay(value: string): number | null {
  const trimmed = value.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Parses a duration string "H:MM" or "HHH:MM" (hours >= 0, minutes 0..59) into total minutes.
 */
export function parseDurationMinutes(value: string): number | null {
  const trimmed = value.trim();
  const match = /^(\d+):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Formats minutes as "[h]:mm" (supports negative values and values >= 24h).
 */
export function formatMinutesAsHHMM(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return `${sign}${hours}:${String(mins).padStart(2, '0')}`;
}

/**
 * Formats time-of-day minutes (0..1439) as "HH:MM".
 */
export function formatTimeOfDay(minutes: number): string {
  const normalized = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/**
 * Calculates shift duration in minutes, supporting overnight shifts across midnight.
 * Equivalent to Basic function `Dauer(Schichtbegin, Schichtende)`.
 */
export function calcShiftDurationMinutes(startMinutes: number, endMinutes: number): number {
  if (endMinutes > startMinutes) {
    return endMinutes - startMinutes;
  }
  if (endMinutes < startMinutes) {
    return MINUTES_PER_DAY - startMinutes + endMinutes;
  }
  return 0;
}

/**
 * Calculates night bonus overlap in minutes between a shift [startMinutes, endMinutes]
 * and a configurable night window [nightStartMinutes, nightEndMinutes],
 * capped by net `workMinutes`.
 *
 * Uses exact 48-hour interval intersection so overnight shifts and arbitrary
 * night windows (e.g. 22:00–06:00 or 22:00–05:59) are handled without edge-case errors.
 */
export function calcNightBonusMinutes(
  startMinutes: number,
  endMinutes: number,
  workMinutes: number,
  nightStartMinutes: number,
  nightEndMinutes: number,
): number {
  if (startMinutes === endMinutes || workMinutes <= 0 || nightStartMinutes === nightEndMinutes) {
    return 0;
  }

  const shiftStart = startMinutes;
  const shiftEnd = endMinutes > startMinutes ? endMinutes : endMinutes + MINUTES_PER_DAY;

  const nightIntervals: Array<[number, number]> =
    nightStartMinutes > nightEndMinutes
      ? [
          [0, nightEndMinutes],
          [nightStartMinutes, MINUTES_PER_DAY + nightEndMinutes],
          [MINUTES_PER_DAY + nightStartMinutes, 2 * MINUTES_PER_DAY],
        ]
      : [
          [nightStartMinutes, nightEndMinutes],
          [MINUTES_PER_DAY + nightStartMinutes, MINUTES_PER_DAY + nightEndMinutes],
        ];

  let overlap = 0;
  for (const [winStart, winEnd] of nightIntervals) {
    const start = Math.max(shiftStart, winStart);
    const end = Math.min(shiftEnd, winEnd);
    if (end > start) {
      overlap += end - start;
    }
  }

  return Math.max(0, Math.min(overlap, workMinutes));
}

/**
 * Returns the number of calendar days in a given year and month (1..12).
 */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Formats year, month (1..12), day (1..31) as ISO string "YYYY-MM-DD".
 */
export function toIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
