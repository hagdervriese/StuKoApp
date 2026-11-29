import { describe, expect, it } from 'vitest';
import {
  de,
  en,
  formatCurrency,
  formatDecimal,
  formatMonthNotice,
  formatValidationIssue,
  getHolidayName,
  getMonthName,
} from './index.js';

function collectKeys(obj: unknown, prefix = ''): string[] {
  if (Array.isArray(obj)) {
    return obj.map((_, i) => `${prefix}[${i}]`);
  }
  if (obj && typeof obj === 'object') {
    return Object.entries(obj).flatMap(([k, v]) =>
      collectKeys(v, prefix ? `${prefix}.${k}` : k),
    );
  }
  return [prefix];
}

function collectValues(obj: unknown): string[] {
  if (Array.isArray(obj)) {
    return obj.flatMap(collectValues);
  }
  if (obj && typeof obj === 'object') {
    return Object.values(obj).flatMap(collectValues);
  }
  return [String(obj)];
}

describe('@stukoapp/i18n', () => {
  it('has identical key structures and non-empty strings in German and English', () => {
    const deKeys = collectKeys(de).sort();
    const enKeys = collectKeys(en).sort();
    expect(enKeys).toEqual(deKeys);

    for (const val of collectValues(de)) {
      expect(val.trim().length).toBeGreaterThan(0);
    }
    for (const val of collectValues(en)) {
      expect(val.trim().length).toBeGreaterThan(0);
    }
  });

  it('formats numbers, currencies, months, holidays, and issues per locale', () => {
    expect(formatDecimal(1234.5, 'de')).toBe('1.234,50');
    expect(formatDecimal(1234.5, 'en')).toBe('1,234.50');

    expect(formatCurrency(12.5, 'de')).toContain('12,50');
    expect(formatCurrency(12.5, 'en')).toContain('12.50');

    expect(getMonthName(3, 'de')).toBe('März');
    expect(getMonthName(3, 'en')).toBe('March');

    expect(getHolidayName('REFORMATION_DAY', 'de')).toBe('Reformationstag');
    expect(getHolidayName('REFORMATION_DAY', 'en')).toBe('Reformation Day');

    const issue = {
      severity: 'error' as const,
      code: 'NEGATIVE_PAUSE' as const,
      date: '2025-01-05',
      params: { workMinutes: 597, shiftDurationMinutes: 399, pauseMinutes: -198 },
    };
    expect(formatValidationIssue(issue, 'de')).toContain('-3:18');
    expect(formatValidationIssue(issue, 'en')).toContain('negative break (-3:18)');

    const notice = {
      code: 'VACATION_CAPPED_BY_PAYOUT' as const,
      paidHours: 84.4833,
      paidMinutes: 5069,
      accruedHours: 88,
    };
    expect(formatMonthNotice(notice, 'de')).toContain('84:29 h');
    expect(formatMonthNotice(notice, 'en')).toContain('84:29 h');
  });
});
