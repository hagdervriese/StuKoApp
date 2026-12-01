import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  calcAutoHolidayMinutes,
  calculateMonth,
  daysInMonth,
  decimalHoursToMinutes,
  formatMinutesAsHHMM,
  formatTimeOfDay,
  getHolidaysForYear,
  nextIsoDate,
  parseDurationMinutes,
  parseTimeOfDay,
  round2,
  toIsoDate,
  type CompanySettings,
  type DailyEntryInput,
  type Locale,
  type ValidationIssue,
} from '@stukoapp/core';
import {
  formatCurrency,
  formatDecimal,
  formatMonthNotice,
  formatValidationIssue,
  getHolidayName,
  getMonthName,
  getTranslations,
} from '@stukoapp/i18n';
import { api, ApiError, type EmployeeItem, type EmployeeYearData } from '../api.js';
import { getUiStrings } from '../uiText.js';
import { PrintStatement } from './PrintStatement.js';
import type { DirtyController } from './UnsavedChangesModal.js';

interface EditableDayRow {
  date: string;
  startText: string;
  endText: string;
  workText: string;
  holidayText: string;
  isVacation: boolean;
  isSick: boolean;
}

interface TimesheetViewProps {
  employees: EmployeeItem[];
  selectedEmployeeId: number | null;
  onSelectEmployee: (id: number) => void;
  year: number;
  month: number;
  onChangeYear: (y: number) => void;
  onChangeMonth: (m: number) => void;
  settings: CompanySettings;
  locale: Locale;
  isAdmin: boolean;
  onDirtyStateChange: (controller: DirtyController) => void;
  guardNavigation: (action: () => void) => void;
}

const WEEKDAYS_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatCompactHours(hours: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(round2(hours));
}

function buildEditableRows(yearData: EmployeeYearData, month: number): EditableDayRow[] {
  const count = daysInMonth(yearData.year, month);
  const mRes = yearData.calculation.months[month - 1];
  const byDate = new Map((mRes?.days ?? []).map((d) => [d.date, d]));

  return Array.from({ length: count }, (_, idx) => {
    const iso = toIsoDate(yearData.year, month, idx + 1);
    const d = byDate.get(iso);
    return {
      date: iso,
      startText: d?.shiftStartMinutes != null ? formatTimeOfDay(d.shiftStartMinutes) : '',
      endText: d?.shiftEndMinutes != null ? formatTimeOfDay(d.shiftEndMinutes) : '',
      workText: d && d.workMinutes > 0 ? formatMinutesAsHHMM(d.workMinutes) : '',
      holidayText: d && d.holidayMinutes > 0 ? formatMinutesAsHHMM(d.holidayMinutes) : '',
      isVacation: d?.isVacation ?? false,
      isSick: d?.isSick ?? false,
    };
  });
}

function toDailyEntries(rows: EditableDayRow[]): {
  entries: DailyEntryInput[];
  parseErrors: Record<string, boolean>;
} {
  const entries: DailyEntryInput[] = [];
  const parseErrors: Record<string, boolean> = {};

  for (const r of rows) {
    let startMin: number | null = null;
    if (r.startText.trim()) {
      startMin = parseTimeOfDay(r.startText);
      if (startMin === null) parseErrors[`${r.date}:start`] = true;
    }

    let endMin: number | null = null;
    if (r.endText.trim()) {
      endMin = parseTimeOfDay(r.endText);
      if (endMin === null) parseErrors[`${r.date}:end`] = true;
    }

    let workMin = 0;
    if (r.workText.trim()) {
      const parsed = parseDurationMinutes(r.workText);
      if (parsed === null) {
        parseErrors[`${r.date}:work`] = true;
      } else {
        workMin = parsed;
      }
    }

    let holMin = 0;
    if (r.holidayText.trim()) {
      const parsed = parseDurationMinutes(r.holidayText);
      if (parsed === null) {
        parseErrors[`${r.date}:holiday`] = true;
      } else {
        holMin = parsed;
      }
    }

    if (
      startMin !== null ||
      endMin !== null ||
      workMin > 0 ||
      r.isVacation ||
      r.isSick ||
      holMin > 0
    ) {
      entries.push({
        date: r.date,
        shiftStartMinutes: startMin,
        shiftEndMinutes: endMin,
        workMinutes: workMin,
        isVacation: r.isVacation,
        isSick: r.isSick,
        holidayMinutes: holMin,
      });
    }
  }

  return { entries, parseErrors };
}

export function TimesheetView({
  employees,
  selectedEmployeeId,
  onSelectEmployee,
  year,
  month,
  onChangeYear,
  onChangeMonth,
  settings,
  locale,
  isAdmin,
  onDirtyStateChange,
  guardNavigation,
}: TimesheetViewProps) {
  const t = getTranslations(locale);
  const ui = getUiStrings(locale);

  const [yearData, setYearData] = useState<EmployeeYearData | null>(null);
  const [rows, setRows] = useState<EditableDayRow[]>([]);
  const [payoutTarget, setPayoutTarget] = useState<string>('0');
  const [kugHours, setKugHours] = useState<string>('0');
  const [bonusHours, setBonusHours] = useState<string>('0');
  const [isFinalSettlement, setIsFinalSettlement] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<ValidationIssue[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [printLockModalOpen, setPrintLockModalOpen] = useState(false);

  useEffect(() => {
    if (!selectedEmployeeId) {
      setYearData(null);
      return;
    }
    let cancelled = false;
    setErrorBanner(null);
    setSaveMessage(null);
    setPrintLockModalOpen(false);
    api
      .getEmployeeYear(selectedEmployeeId, year)
      .then((data) => {
        if (cancelled) return;
        setYearData(data);
        const mRes = data.calculation.months[month - 1];
        setRows(buildEditableRows(data, month));
        setPayoutTarget(String(mRes?.payout.targetHours ?? 0));
        setKugHours(String(mRes?.payout.kugHours ?? 0));
        setBonusHours(String(mRes?.overtimeAccount.bonus ?? 0));
        setIsFinalSettlement(Boolean(mRes?.isFinalSettlement));
        setDirty(false);
        setServerErrors([]);
      })
      .catch((err: unknown) => {
        if (!cancelled) setErrorBanner(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedEmployeeId, year, month]);

  const isLocked = yearData?.monthLocks[month] ?? false;
  const readOnly = !isAdmin || isLocked;

  const { entries, parseErrors } = useMemo(() => toDailyEntries(rows), [rows]);
  const hasParseErrors = Object.keys(parseErrors).length > 0;

  // Live instant calculation mirroring Calc formulas
  const liveMonth = useMemo(() => {
    if (!yearData) return null;
    const savedMonth = yearData.calculation.months[month - 1];
    if (!savedMonth) return null;
    const prevMonth = month > 1 ? yearData.calculation.months[month - 2] : null;
    const janAccrual = yearData.calculation.months[0]?.vacationAccount.accrual ?? 0;
    const febAccrual = yearData.calculation.months[1]?.vacationAccount.accrual ?? 0;

    return calculateMonth(
      {
        year,
        month,
        contract: savedMonth.contract,
        payoutTargetHours: Number(payoutTarget.replace(',', '.')) || 0,
        kugHours: Number(kugHours.replace(',', '.')) || 0,
        bonusHours: Number(bonusHours.replace(',', '.')) || 0,
        isFinalSettlement,
        days: entries,
      },
      {
        previousVacationHours: prevMonth
          ? prevMonth.vacationAccount.closingBalance
          : yearData.calculation.openingBalances.vacationHours,
        previousOvertimeHours: prevMonth
          ? prevMonth.overtimeAccount.closingBalance
          : yearData.calculation.openingBalances.overtimeHours,
        previousHourlyWage: prevMonth
          ? prevMonth.contract.hourlyWage
          : yearData.calculation.openingBalances.previousHourlyWage,
        janFebVacationAccrual: janAccrual + febAccrual,
      },
      settings,
    );
  }, [yearData, year, month, payoutTarget, kugHours, bonusHours, isFinalSettlement, entries, settings]);

  // Includes next year's holidays so overnight shifts on Dec 31 -> Jan 1 detect New Year's Day
  const holidayDateSet = useMemo(() => {
    const dates = new Set<string>();
    for (const h of yearData?.holidays ?? []) dates.add(h.date);
    for (const h of getHolidaysForYear(year + 1, settings.federalState, settings.customHolidays)) {
      dates.add(h.date);
    }
    return dates;
  }, [yearData?.holidays, year, settings.federalState, settings.customHolidays]);

  const updateRow = (index: number, patch: Partial<EditableDayRow>) => {
    const touchesWorkOrShift =
      patch.startText !== undefined || patch.endText !== undefined || patch.workText !== undefined;
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== index) return r;
        const nextRow: EditableDayRow = { ...r, ...patch };
        if (
          settings.autoHolidayHoursEnabled &&
          touchesWorkOrShift &&
          patch.holidayText === undefined
        ) {
          const isHolidayToday = holidayDateSet.has(nextRow.date);
          const isHolidayTomorrow = holidayDateSet.has(nextIsoDate(nextRow.date));
          if (isHolidayToday || isHolidayTomorrow) {
            const startTrim = nextRow.startText.trim();
            const endTrim = nextRow.endText.trim();
            const workTrim = nextRow.workText.trim();
            const parsedStart = startTrim ? parseTimeOfDay(startTrim) : null;
            const parsedEnd = endTrim ? parseTimeOfDay(endTrim) : null;
            const parsedWork = workTrim ? parseDurationMinutes(workTrim) : 0;
            const inputsValid =
              (!startTrim || parsedStart !== null) &&
              (!endTrim || parsedEnd !== null) &&
              (!workTrim || parsedWork !== null);
            if (inputsValid) {
              const autoMin = calcAutoHolidayMinutes(
                parsedStart,
                parsedEnd,
                parsedWork ?? 0,
                isHolidayToday,
                isHolidayTomorrow,
              );
              nextRow.holidayText = autoMin > 0 ? formatMinutesAsHHMM(autoMin) : '';
            }
          }
        }
        return nextRow;
      }),
    );
    setDirty(true);
    setSaveMessage(null);
    setServerErrors([]);
  };

  const handleSave = useCallback(
    async (lockAfterSave?: boolean): Promise<boolean> => {
      if (!selectedEmployeeId || !yearData) return false;
      if (hasParseErrors) {
        setErrorBanner(t.validation.INVALID_TIME_OF_DAY);
        return false;
      }
      const nextLocked = lockAfterSave ?? isLocked;
      const parsedPayout = Number(payoutTarget.replace(',', '.')) || 0;
      if (nextLocked && !(parsedPayout > 0)) {
        setErrorBanner(ui.timesheet.lockRequiresPayout);
        return false;
      }
      setSaving(true);
      setErrorBanner(null);
      setServerErrors([]);
      setSaveMessage(null);
      try {
        const updated = await api.saveMonth(selectedEmployeeId, year, month, {
          payoutTargetHours: parsedPayout,
          kugHours: Number(kugHours.replace(',', '.')) || 0,
          bonusHours: Number(bonusHours.replace(',', '.')) || 0,
          isLocked: nextLocked,
          isFinalSettlement,
          days: entries,
        });
        setYearData(updated);
        setRows(buildEditableRows(updated, month));
        setDirty(false);
        setSaveMessage(ui.timesheet.savedOk);
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.issues) {
          setServerErrors(err.issues);
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          setErrorBanner(
            msg.includes('LOCK_REQUIRES_PAYOUT') ? ui.timesheet.lockRequiresPayout : msg,
          );
        }
        return false;
      } finally {
        setSaving(false);
      }
    },
    [
      selectedEmployeeId,
      yearData,
      hasParseErrors,
      t.validation.INVALID_TIME_OF_DAY,
      year,
      month,
      payoutTarget,
      kugHours,
      bonusHours,
      isLocked,
      isFinalSettlement,
      entries,
      ui.timesheet.savedOk,
      ui.timesheet.lockRequiresPayout,
    ],
  );

  useEffect(() => {
    onDirtyStateChange({ dirty: dirty && !readOnly, save: () => handleSave(false) });
  }, [dirty, readOnly, handleSave, onDirtyStateChange]);

  useEffect(() => {
    return () => onDirtyStateChange({ dirty: false, save: async () => true });
  }, [onDirtyStateChange]);

  const handleUnlock = async () => {
    if (!selectedEmployeeId) return;
    setSaving(true);
    try {
      const updated = await api.saveMonth(selectedEmployeeId, year, month, {
        payoutTargetHours: Number(payoutTarget.replace(',', '.')) || 0,
        kugHours: Number(kugHours.replace(',', '.')) || 0,
        bonusHours: Number(bonusHours.replace(',', '.')) || 0,
        isLocked: false,
        unlockOnly: true,
        days: entries,
      });
      setYearData(updated);
    } finally {
      setSaving(false);
    }
  };

  const handlePrintClick = () => {
    if (!liveMonth) return;
    if (isLocked) {
      window.print();
      return;
    }
    setPrintLockModalOpen(true);
  };

  const handleLockAndPrint = async () => {
    const ok = await handleSave(true);
    if (ok) {
      setPrintLockModalOpen(false);
      setTimeout(() => window.print(), 80);
    }
  };

  if (employees.length === 0) {
    return <div className="card">{ui.timesheet.noEmployees}</div>;
  }

  const holidaysByDate = new Map((yearData?.holidays ?? []).map((h) => [h.date, h]));
  const liveDaysByDate = new Map((liveMonth?.days ?? []).map((d) => [d.date, d]));
  const weekdays = locale === 'de' ? WEEKDAYS_DE : WEEKDAYS_EN;
  const activeIssues = serverErrors.length > 0 ? serverErrors : (liveMonth?.issues ?? []);
  const hardErrors = activeIssues.filter((i) => i.severity === 'error');
  const warnings = activeIssues.filter((i) => i.severity === 'warning');

  return (
    <div>
      {/* Screen UI */}
      <div className="no-print">
        <div className="card">
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <div className="toolbar-group">
              <select
                aria-label={ui.timesheet.selectEmployee}
                value={selectedEmployeeId ?? ''}
                onChange={(e) => {
                  const nextId = Number(e.target.value);
                  guardNavigation(() => onSelectEmployee(nextId));
                }}
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.personnelNumber} – {emp.lastName}, {emp.firstName}
                    {emp.active ? '' : ` (${ui.employees.inactive})`}
                  </option>
                ))}
              </select>

              <select
                aria-label={t.common.month}
                value={month}
                onChange={(e) => {
                  const nextMonth = Number(e.target.value);
                  guardNavigation(() => onChangeMonth(nextMonth));
                }}
              >
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {getMonthName(i + 1, locale)}
                  </option>
                ))}
              </select>

              <input
                type="number"
                aria-label={t.common.year}
                value={year}
                onChange={(e) => {
                  const nextYear = Number(e.target.value);
                  guardNavigation(() => onChangeYear(nextYear));
                }}
                style={{ width: 88 }}
              />

              {liveMonth && (
                <span className="field-hint" style={{ marginLeft: 6 }}>
                  {t.overview.targetHours}: <strong>{liveMonth.contract.targetHours} h</strong> ·{' '}
                  {t.overview.hourlyWage}:{' '}
                  <strong>
                    {formatCurrency(liveMonth.contract.hourlyWage, locale, settings.currency)}
                  </strong>{' '}
                  · {ui.timesheet.dailyFactorInfo}:{' '}
                  <strong>{formatMinutesAsHHMM(liveMonth.dailyFactorMinutes)}</strong>
                </span>
              )}
            </div>

            <div className="toolbar-group">
              {dirty && <span className="badge badge-warn">{ui.timesheet.unsavedChanges}</span>}
              {saveMessage && <span className="badge badge-ok">{saveMessage}</span>}
              {isAdmin && isLocked && (
                <button className="btn" onClick={handleUnlock} disabled={saving}>
                  {ui.timesheet.unlockMonth}
                </button>
              )}
              {isAdmin && !isLocked && (
                <>
                  <button
                    className="btn btn-primary"
                    onClick={() => handleSave(false)}
                    disabled={saving || hasParseErrors || hardErrors.length > 0}
                  >
                    {ui.timesheet.saveChanges}
                  </button>
                  <button
                    className="btn"
                    onClick={() => handleSave(true)}
                    disabled={saving || hasParseErrors || hardErrors.length > 0}
                  >
                    {ui.timesheet.lockMonth}
                  </button>
                </>
              )}
              <button
                className="btn"
                onClick={handlePrintClick}
                disabled={!liveMonth}
              >
                {ui.timesheet.printStatement}
              </button>
            </div>
          </div>
        </div>

        {isLocked && <div className="alert alert-info">{ui.timesheet.lockedBanner}</div>}
        {errorBanner && <div className="alert alert-error">{errorBanner}</div>}

        {hardErrors.length > 0 && (
          <div className="alert alert-error">
            {hardErrors.map((issue, idx) => (
              <div key={idx}>
                <strong>{issue.date ? `${issue.date}: ` : ''}</strong>
                {formatValidationIssue(issue, locale)}
              </div>
            ))}
          </div>
        )}

        {warnings.length > 0 && (
          <div className="alert alert-warning">
            {warnings.map((issue, idx) => (
              <div key={idx}>{formatValidationIssue(issue, locale)}</div>
            ))}
          </div>
        )}

        {/* Iconic Green Payroll Header Bar */}
        {yearData && liveMonth && (
          <div className="payroll-bar">
            <table>
              <thead>
                <tr>
                  <th>{t.common.personnelNumberShort}</th>
                  <th>{t.common.name}</th>
                  <th>{t.payroll.lohn}</th>
                  <th>{t.payroll.zeitkonto}</th>
                  <th>{t.payroll.night}</th>
                  <th>{t.payroll.sick}</th>
                  <th>{t.payroll.holiday}</th>
                  <th>{t.payroll.surchargesTotal}</th>
                  <th>{ui.payroll.accountBalance}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{yearData.employee.personnelNumber}</td>
                  <td>
                    {yearData.employee.lastName}, {yearData.employee.firstName}
                  </td>
                  <td>
                    {formatMinutesAsHHMM(decimalHoursToMinutes(liveMonth.payroll.lohnHours))}
                  </td>
                  <td>
                    {formatMinutesAsHHMM(decimalHoursToMinutes(liveMonth.payroll.zeitkontoHours))}
                  </td>
                  <td>
                    {formatMinutesAsHHMM(decimalHoursToMinutes(liveMonth.payroll.nightHours))}
                  </td>
                  <td>
                    {formatMinutesAsHHMM(decimalHoursToMinutes(liveMonth.payroll.sickHours))}
                  </td>
                  <td>
                    {formatMinutesAsHHMM(decimalHoursToMinutes(liveMonth.payroll.holidayHours))}
                  </td>
                  <td>
                    {formatCurrency(
                      liveMonth.payroll.totalBonusAmount,
                      locale,
                      settings.currency,
                    )}
                  </td>
                  <td>{formatDecimal(round2(liveMonth.totalAccountBalance), locale)} h</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* Daily Working-Time Table */}
        {yearData && liveMonth && (
          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t.common.date}</th>
                    <th className="center">{t.timesheet.start}</th>
                    <th className="center">{t.timesheet.end}</th>
                    <th className="center">{t.timesheet.pause}</th>
                    <th className="center">{t.timesheet.work}</th>
                    <th className="center">U / K</th>
                    <th className="center">{t.timesheet.vacation}</th>
                    <th className="center">{t.timesheet.sick}</th>
                    <th className="center">{t.timesheet.night}</th>
                    <th className="center">{t.timesheet.holiday}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, idx) => {
                    const dayNum = idx + 1;
                    const dow = new Date(Date.UTC(year, month - 1, dayNum)).getUTCDay();
                    const isWeekend = dow === 0 || dow === 6;
                    const hol = holidaysByDate.get(r.date);
                    const calc = liveDaysByDate.get(r.date);
                    const hasRowError = Boolean(
                      calc?.issues.some((i) => i.severity === 'error') ||
                        parseErrors[`${r.date}:start`] ||
                        parseErrors[`${r.date}:end`] ||
                        parseErrors[`${r.date}:work`] ||
                        parseErrors[`${r.date}:holiday`],
                    );

                    return (
                      <tr
                        key={r.date}
                        className={
                          hasRowError
                            ? 'row-error'
                            : hol
                              ? 'holiday-row'
                              : isWeekend
                                ? 'weekend'
                                : undefined
                        }
                      >
                        <td>
                          <strong>
                            {weekdays[dow]} {String(dayNum).padStart(2, '0')}
                          </strong>
                          {hol && (
                            <span className="badge badge-holiday">
                              {getHolidayName(hol.key, locale, hol.customName)}
                            </span>
                          )}
                        </td>
                        <td className="center">
                          <input
                            className={`cell-input ${parseErrors[`${r.date}:start`] ? 'invalid' : ''}`}
                            placeholder="HH:MM"
                            value={r.startText}
                            disabled={readOnly}
                            onChange={(e) => updateRow(idx, { startText: e.target.value })}
                          />
                        </td>
                        <td className="center">
                          <input
                            className={`cell-input ${parseErrors[`${r.date}:end`] ? 'invalid' : ''}`}
                            placeholder="HH:MM"
                            value={r.endText}
                            disabled={readOnly}
                            onChange={(e) => updateRow(idx, { endText: e.target.value })}
                          />
                        </td>
                        <td className="center">
                          {calc && calc.shiftDurationMinutes > 0 ? (
                            <span
                              style={{
                                color: calc.pauseMinutes < 0 ? 'var(--danger)' : undefined,
                                fontWeight: calc.pauseMinutes < 0 ? 700 : 400,
                              }}
                            >
                              {formatMinutesAsHHMM(calc.pauseMinutes)}
                            </span>
                          ) : (
                            '–'
                          )}
                        </td>
                        <td className="center">
                          <input
                            className={`cell-input ${parseErrors[`${r.date}:work`] ? 'invalid' : ''}`}
                            placeholder="H:MM"
                            value={r.workText}
                            disabled={readOnly}
                            onChange={(e) => updateRow(idx, { workText: e.target.value })}
                          />
                        </td>
                        <td className="center">
                          <button
                            type="button"
                            className={`flag-btn ${r.isVacation ? 'active-u' : ''}`}
                            disabled={readOnly}
                            onClick={() => updateRow(idx, { isVacation: !r.isVacation })}
                            style={{ marginRight: 4 }}
                          >
                            U
                          </button>
                          <button
                            type="button"
                            className={`flag-btn ${r.isSick ? 'active-k' : ''}`}
                            disabled={readOnly}
                            onClick={() => updateRow(idx, { isSick: !r.isSick })}
                          >
                            K
                          </button>
                        </td>
                        <td className="center">
                          {calc && calc.vacationMinutes > 0
                            ? formatMinutesAsHHMM(calc.vacationMinutes)
                            : '–'}
                        </td>
                        <td className="center">
                          {calc && calc.sickMinutes > 0
                            ? formatMinutesAsHHMM(calc.sickMinutes)
                            : '–'}
                        </td>
                        <td className="center">
                          {calc && calc.nightBonusMinutes > 0
                            ? formatMinutesAsHHMM(calc.nightBonusMinutes)
                            : '–'}
                        </td>
                        <td className="center">
                          <input
                            className={`cell-input ${parseErrors[`${r.date}:holiday`] ? 'invalid' : ''}`}
                            placeholder="H:MM"
                            value={r.holidayText}
                            disabled={readOnly}
                            onChange={(e) => updateRow(idx, { holidayText: e.target.value })}
                          />
                        </td>
                      </tr>
                    );
                  })}
                  <tr style={{ fontWeight: 700, background: '#eef2f6' }}>
                    <td colSpan={4}>{t.common.total}</td>
                    <td className="center">{formatMinutesAsHHMM(liveMonth.totals.workMinutes)}</td>
                    <td className="center field-hint">{t.timesheet.legend}</td>
                    <td className="center">
                      {formatMinutesAsHHMM(decimalHoursToMinutes(liveMonth.payout.vacationHours))}
                    </td>
                    <td className="center">
                      {formatMinutesAsHHMM(decimalHoursToMinutes(liveMonth.payout.sickHours))}
                    </td>
                    <td className="center">
                      {formatMinutesAsHHMM(liveMonth.totals.nightBonusMinutes)}
                    </td>
                    <td className="center">
                      {formatMinutesAsHHMM(liveMonth.totals.holidayMinutes)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {liveMonth.notices.length > 0 && (
              <div className="alert alert-warning" style={{ marginTop: 12 }}>
                {liveMonth.notices.map((n) => (
                  <div key={n.code}>{formatMonthNotice(n, locale)}</div>
                ))}
              </div>
            )}

            {/* Bottom Summary: Payout Waterfall + Vacation Account + Overtime Account */}
            <div className="summary-grid">
              <div className="summary-box pay">
                <h3>{t.timesheet.payoutSection}</h3>
                <div className="payout-header-block">
                  <div className="kv-row" style={{ fontWeight: 600 }}>
                    <span>{t.overview.paidHours}</span>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      style={{ width: 90, textAlign: 'right' }}
                      disabled={readOnly}
                      value={payoutTarget}
                      onChange={(e) => {
                        setPayoutTarget(e.target.value);
                        setDirty(true);
                      }}
                    />
                  </div>
                  {!readOnly && (
                    <div
                      className="kv-row"
                      style={{ justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap', paddingTop: 2 }}
                    >
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setIsFinalSettlement(false);
                          setPayoutTarget(String(liveMonth.contract.targetHours));
                          setDirty(true);
                        }}
                      >
                        {ui.timesheet.applyStandardPayout} ({liveMonth.contract.targetHours})
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          if (!yearData) return;
                          const prevMonth =
                            month > 1 ? yearData.calculation.months[month - 2] : null;
                          const carryIn = {
                            previousVacationHours: prevMonth
                              ? prevMonth.vacationAccount.closingBalance
                              : yearData.calculation.openingBalances.vacationHours,
                            previousOvertimeHours: prevMonth
                              ? prevMonth.overtimeAccount.closingBalance
                              : yearData.calculation.openingBalances.overtimeHours,
                            previousHourlyWage: prevMonth
                              ? prevMonth.contract.hourlyWage
                              : yearData.calculation.openingBalances.previousHourlyWage,
                            janFebVacationAccrual:
                              (yearData.calculation.months[0]?.vacationAccount.accrual ?? 0) +
                              (yearData.calculation.months[1]?.vacationAccount.accrual ?? 0),
                          };
                          const kugVal = Number(kugHours.replace(',', '.')) || 0;
                          const bonusVal = Number(bonusHours.replace(',', '.')) || 0;
                          const probe = calculateMonth(
                            {
                              year,
                              month,
                              contract: liveMonth.contract,
                              payoutTargetHours: Math.max(
                                liveMonth.contract.targetHours,
                                1,
                              ),
                              kugHours: kugVal,
                              bonusHours: bonusVal,
                              isFinalSettlement: true,
                              days: entries,
                            },
                            carryIn,
                            settings,
                          );
                          let exactPayout = round2(
                            probe.payout.targetHours + probe.totalAccountBalance,
                          );
                          if (exactPayout > 0) {
                            const verify = calculateMonth(
                              {
                                year,
                                month,
                                contract: liveMonth.contract,
                                payoutTargetHours: exactPayout,
                                kugHours: kugVal,
                                bonusHours: bonusVal,
                                isFinalSettlement: true,
                                days: entries,
                              },
                              carryIn,
                              settings,
                            );
                            if (Math.abs(verify.totalAccountBalance) > 0.005) {
                              exactPayout = round2(exactPayout + verify.totalAccountBalance);
                            }
                          }
                          setIsFinalSettlement(true);
                          setPayoutTarget(String(Math.max(0, exactPayout)));
                          setDirty(true);
                        }}
                      >
                        {ui.timesheet.applyFinalSettlement}
                      </button>
                    </div>
                  )}
                  {isFinalSettlement && (
                    <div className="kv-row">
                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 12.5,
                          color: 'var(--accent)',
                          cursor: readOnly ? 'default' : 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isFinalSettlement}
                          disabled={readOnly}
                          onChange={(e) => {
                            setIsFinalSettlement(e.target.checked);
                            setDirty(true);
                          }}
                        />
                        <span>{ui.timesheet.finalSettlementActiveLabel}</span>
                      </label>
                    </div>
                  )}
                </div>
                <div className="kv-row">
                  <span>{t.timesheet.kug}</span>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    style={{ width: 90, textAlign: 'right' }}
                    disabled={readOnly}
                    value={kugHours}
                    onChange={(e) => {
                      setKugHours(e.target.value);
                      setDirty(true);
                    }}
                  />
                </div>
                <div className="kv-row">
                  <span>{t.timesheet.workedHours}</span>
                  <span>{formatDecimal(round2(liveMonth.payout.workedHours), locale)} h</span>
                </div>
                <div className="kv-row">
                  <span>
                    {t.timesheet.sick}
                    {liveMonth.payout.sickDays > 0
                      ? ` (${liveMonth.payout.sickDays} ${t.common.days})`
                      : ''}
                  </span>
                  <span>{formatDecimal(round2(liveMonth.payout.sickHours), locale)} h</span>
                </div>
                <div className="kv-row">
                  <span>
                    {t.timesheet.vacation}
                    {liveMonth.payout.vacationDays > 0
                      ? ` (${liveMonth.payout.vacationDays} ${t.common.days})`
                      : ''}
                  </span>
                  <span>{formatDecimal(round2(liveMonth.payout.vacationHours), locale)} h</span>
                </div>
                <div className="kv-row">
                  <span>{t.timesheet.overtime}</span>
                  <span>{formatDecimal(round2(liveMonth.payout.overtimeHours), locale)} h</span>
                </div>
                {(() => {
                  const surchargeParts: string[] = [];
                  if (liveMonth.totals.nightBonusMinutes > 0) {
                    surchargeParts.push(
                      `${formatCompactHours(liveMonth.totals.nightBonusHours, locale)} h ${t.timesheet.night}`,
                    );
                  }
                  if (liveMonth.totals.holidayMinutes > 0) {
                    surchargeParts.push(
                      `${formatCompactHours(liveMonth.totals.holidayHours, locale)} h ${t.timesheet.holiday}`,
                    );
                  }
                  return (
                    <div className="kv-row" style={{ borderBottom: 'none' }}>
                      <span>
                        {t.timesheet.surchargesSection}
                        {surchargeParts.length > 0 && (
                          <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>
                            {' '}
                            ({surchargeParts.join(', ')})
                          </span>
                        )}
                      </span>
                      <span>
                        {formatCurrency(
                          liveMonth.surcharges.totalBonusAmount,
                          locale,
                          settings.currency,
                        )}
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div className="summary-box vac">
                <h3>{t.statement.vacationTitle}</h3>
                <div className="kv-row">
                  <span>{t.common.previousMonth}</span>
                  <span>
                    {formatDecimal(round2(liveMonth.vacationAccount.previousBalance), locale)} h
                  </span>
                </div>
                <div className="kv-row">
                  <span>{t.statement.accrual}</span>
                  <span>
                    {formatDecimal(round2(liveMonth.vacationAccount.accrual), locale)} h
                  </span>
                </div>
                <div className="kv-row">
                  <span>{t.statement.paidOut}</span>
                  <span>
                    {formatDecimal(round2(liveMonth.vacationAccount.hoursTaken), locale)} h
                  </span>
                </div>
                <div className="kv-row">
                  <span>{t.statement.accountAdjustment}</span>
                  <span>
                    {formatDecimal(
                      round2(liveMonth.vacationAccount.rolloverAdjustment),
                      locale,
                    )}{' '}
                    h
                  </span>
                </div>
                <div className="kv-row total">
                  <span>{t.common.total}</span>
                  <span>
                    {formatDecimal(round2(liveMonth.vacationAccount.closingBalance), locale)} h
                  </span>
                </div>
              </div>

              <div className="summary-box ot">
                <h3>{t.statement.overtimeTitle}</h3>
                <div className="kv-row">
                  <span>{t.common.previousMonth}</span>
                  <span>
                    {formatDecimal(round2(liveMonth.overtimeAccount.previousBalance), locale)} h
                  </span>
                </div>
                <div className="kv-row">
                  <span>{t.statement.earned}</span>
                  <span>
                    {formatDecimal(round2(liveMonth.overtimeAccount.earned), locale)} h
                  </span>
                </div>
                <div className="kv-row">
                  <span>{t.statement.paidOut}</span>
                  <span>
                    {formatDecimal(round2(liveMonth.overtimeAccount.paidOut), locale)} h
                  </span>
                </div>
                <div className="kv-row">
                  <span>{t.timesheet.bonus}</span>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    style={{ width: 90, textAlign: 'right' }}
                    disabled={readOnly}
                    value={bonusHours}
                    onChange={(e) => {
                      setBonusHours(e.target.value);
                      setDirty(true);
                    }}
                  />
                </div>
                <div className="kv-row">
                  <span>{t.statement.vacationRolloverIn}</span>
                  <span>
                    {formatDecimal(
                      round2(liveMonth.overtimeAccount.vacationRolloverIn),
                      locale,
                    )}{' '}
                    h
                  </span>
                </div>
                <div className="kv-row total">
                  <span>{t.common.total}</span>
                  <span>
                    {formatDecimal(round2(liveMonth.overtimeAccount.closingBalance), locale)} h
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
        {printLockModalOpen && yearData && (() => {
          const parsedPayout = Number(payoutTarget.replace(',', '.')) || 0;
          const missingPayout = !(parsedPayout > 0);
          return (
            <div className="modal-backdrop no-print" role="dialog" aria-modal="true">
              <div className="modal-card">
                <h3>{ui.timesheet.printUnlockedTitle}</h3>
                <p style={{ margin: '0 0 14px', color: 'var(--muted)' }}>
                  {(isAdmin
                    ? ui.timesheet.printUnlockedMessage
                    : ui.timesheet.printUnlockedViewerMessage
                  )
                    .replace('{month}', getMonthName(month, locale))
                    .replace('{year}', String(year))
                    .replace('{name}', `${yearData.employee.lastName}, ${yearData.employee.firstName}`)}
                </p>
                {(hasParseErrors || hardErrors.length > 0) && (
                  <div className="alert alert-error">{ui.timesheet.printUnlockedHasErrors}</div>
                )}
                {missingPayout && (
                  <div className="alert alert-error">{ui.timesheet.lockRequiresPayout}</div>
                )}
                <div className="modal-actions">
                  {isAdmin && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saving || hasParseErrors || hardErrors.length > 0 || missingPayout}
                      onClick={() => void handleLockAndPrint()}
                    >
                      {ui.timesheet.lockAndPrint}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn"
                    disabled={saving}
                    onClick={() => setPrintLockModalOpen(false)}
                  >
                    {t.common.cancel}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Hidden on screen, printed cleanly as 2 A4 pages */}
      {yearData && liveMonth && (
        <div className="print-only">
          <PrintStatement
            employee={yearData.employee}
            monthResult={liveMonth}
            settings={settings}
            holidays={yearData.holidays}
            locale={locale}
            reconciliationOk={yearData.calculation.reconciliation.isBalanced}
          />
        </div>
      )}
    </div>
  );
}
