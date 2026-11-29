import {
  formatMinutesAsHHMM,
  type HolidayKey,
  type Locale,
  type MonthNotice,
  type ValidationIssue,
} from '@stukoapp/core';
import { de } from './locales/de.js';
import { en } from './locales/en.js';
import type { Translations } from './types.js';

const CATALOGS: Record<Locale, Translations> = { de, en };
const INTL_LOCALES: Record<Locale, string> = { de: 'de-DE', en: 'en-US' };

export function getTranslations(locale: Locale): Translations {
  return locale === 'en' ? CATALOGS.en : CATALOGS.de;
}

export function interpolate(
  template: string,
  params: Record<string, string | number> = {},
): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    key in params ? String(params[key]) : `{${key}}`,
  );
}

export function formatDecimal(value: number, locale: Locale, decimals = 2): string {
  return new Intl.NumberFormat(INTL_LOCALES[locale], {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatCurrency(value: number, locale: Locale, currency = 'EUR'): string {
  return new Intl.NumberFormat(INTL_LOCALES[locale], {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function getMonthName(month: number, locale: Locale): string {
  const t = getTranslations(locale);
  return t.months[month - 1] ?? String(month);
}

export function getHolidayName(
  key: HolidayKey,
  locale: Locale,
  customName?: string,
): string {
  if (customName && customName.trim().length > 0) {
    return customName;
  }
  return getTranslations(locale).holidays[key] ?? key;
}

export function formatValidationIssue(issue: ValidationIssue, locale: Locale): string {
  const t = getTranslations(locale);
  const template = t.validation[issue.code] ?? issue.code;
  const params: Record<string, string | number> = { ...(issue.params ?? {}) };

  if (issue.date) {
    params.date = issue.date;
  }
  if (issue.code === 'NEGATIVE_PAUSE' && issue.params) {
    if (typeof issue.params.workMinutes === 'number') {
      params.work = formatMinutesAsHHMM(issue.params.workMinutes);
    }
    if (typeof issue.params.shiftDurationMinutes === 'number') {
      params.shift = formatMinutesAsHHMM(issue.params.shiftDurationMinutes);
    }
    if (typeof issue.params.pauseMinutes === 'number') {
      params.pause = formatMinutesAsHHMM(issue.params.pauseMinutes);
    }
  }

  return interpolate(template, params);
}

export function formatMonthNotice(notice: MonthNotice, locale: Locale): string {
  const t = getTranslations(locale);
  const template = t.notices[notice.code] ?? notice.code;
  return interpolate(template, {
    paidHHMM: formatMinutesAsHHMM(notice.paidMinutes),
    paidHours: formatDecimal(notice.paidHours, locale),
    accruedHours: formatDecimal(notice.accruedHours, locale),
  });
}
