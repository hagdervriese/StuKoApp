import { useCallback, useEffect, useState } from 'react';
import { round2, type CompanySettings, type Locale } from '@stukoapp/core';
import { formatCurrency, formatDecimal, getMonthName, getTranslations } from '@stukoapp/i18n';
import { api, type EmployeeItem, type EmployeeYearData } from '../api.js';
import { getUiStrings } from '../uiText.js';
import type { DirtyController } from './UnsavedChangesModal.js';

interface AnnualOverviewViewProps {
  employees: EmployeeItem[];
  selectedEmployeeId: number | null;
  onSelectEmployee: (id: number) => void;
  year: number;
  onChangeYear: (y: number) => void;
  settings: CompanySettings;
  locale: Locale;
  isAdmin: boolean;
  onDirtyStateChange: (controller: DirtyController) => void;
  guardNavigation: (action: () => void) => void;
}

export function AnnualOverviewView({
  employees,
  selectedEmployeeId,
  onSelectEmployee,
  year,
  onChangeYear,
  settings,
  locale,
  isAdmin,
  onDirtyStateChange,
  guardNavigation,
}: AnnualOverviewViewProps) {
  const t = getTranslations(locale);
  const ui = getUiStrings(locale);

  const [data, setData] = useState<EmployeeYearData | null>(null);
  const [openVac, setOpenVac] = useState('0');
  const [openOt, setOpenOt] = useState('0');
  const [openWage, setOpenWage] = useState('0');
  const [dirty, setDirty] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const load = useCallback((empId: number, yr: number) => {
    if (!Number.isInteger(yr) || yr < 2000 || yr > 2100) return;
    api.getEmployeeYear(empId, yr).then((res) => {
      setData(res);
      setOpenVac(String(round2(res.calculation.openingBalances.vacationHours)));
      setOpenOt(String(round2(res.calculation.openingBalances.overtimeHours)));
      setOpenWage(String(round2(res.calculation.openingBalances.previousHourlyWage)));
      setDirty(false);
    });
  }, []);

  useEffect(() => {
    if (!selectedEmployeeId) return;
    if (!Number.isInteger(year) || year < 2000 || year > 2100) return;
    let cancelled = false;
    api.getEmployeeYear(selectedEmployeeId, year).then((res) => {
      if (cancelled) return;
      setData(res);
      setOpenVac(String(round2(res.calculation.openingBalances.vacationHours)));
      setOpenOt(String(round2(res.calculation.openingBalances.overtimeHours)));
      setOpenWage(String(round2(res.calculation.openingBalances.previousHourlyWage)));
      setDirty(false);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedEmployeeId, year]);

  const handleResetOpeningToAuto = async () => {
    if (!selectedEmployeeId) return;
    await api.resetOpeningBalances(selectedEmployeeId, year);
    setDirty(false);
    load(selectedEmployeeId, year);
  };

  const handleSaveOpening = useCallback(async (): Promise<boolean> => {
    if (!selectedEmployeeId) return false;
    try {
      await api.saveOpeningBalances(selectedEmployeeId, year, {
        vacationHours: Number(openVac.replace(',', '.')) || 0,
        overtimeHours: Number(openOt.replace(',', '.')) || 0,
        previousHourlyWage: Number(openWage.replace(',', '.')) || 0,
      });
      setDirty(false);
      setSavedNotice(true);
      load(selectedEmployeeId, year);
      setTimeout(() => setSavedNotice(false), 2500);
      return true;
    } catch {
      return false;
    }
  }, [selectedEmployeeId, year, openVac, openOt, openWage, load]);

  useEffect(() => {
    onDirtyStateChange({ dirty: dirty && isAdmin, save: handleSaveOpening });
  }, [dirty, isAdmin, handleSaveOpening, onDirtyStateChange]);

  useEffect(() => {
    return () => onDirtyStateChange({ dirty: false, save: async () => true });
  }, [onDirtyStateChange]);

  if (employees.length === 0 || !data) {
    return <div className="card">{ui.timesheet.noEmployees}</div>;
  }

  const calc = data.calculation;
  const rec = calc.reconciliation;
  const fmt = (v: number) => (Math.abs(v) < 0.005 ? '–' : formatDecimal(round2(v), locale));

  return (
    <div>
      <style>{`@media print { @page { size: A4 landscape; margin: 8mm 10mm; } }`}</style>
      <div className="card no-print">
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div className="toolbar-group">
            <select
              value={selectedEmployeeId ?? ''}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                guardNavigation(() => onSelectEmployee(nextId));
              }}
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.personnelNumber} – {emp.lastName}, {emp.firstName}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={year}
              onChange={(e) => {
                const nextYear = Number(e.target.value);
                guardNavigation(() => onChangeYear(nextYear));
              }}
              style={{ width: 88 }}
            />
            <span className={`badge ${rec.isBalanced ? 'badge-ok' : 'badge-err'}`}>
              {rec.isBalanced ? t.overview.balancedOk : t.overview.balanceMismatch}
            </span>
            {dirty && <span className="badge badge-warn">{ui.timesheet.unsavedChanges}</span>}
          </div>
          <button className="btn" onClick={() => window.print()}>
            {ui.overview.printOverview}
          </button>
        </div>
      </div>

      {/* Opening Balances Editor */}
      {isAdmin && (
        <div className="card no-print">
          <h3>
            {ui.overview.openingSection}{' '}
            <span
              className={`badge ${data.openingSource === 'default' ? 'badge-warn' : 'badge-ok'}`}
              style={{ marginLeft: 8 }}
            >
              {data.openingSource === 'carried_over'
                ? ui.overview.openingAuto
                : data.openingSource === 'explicit'
                  ? ui.overview.openingExplicit
                  : ui.overview.openingDefault}
            </span>
          </h3>
          {data.hasPriorYearData && (
            <div className="field-hint" style={{ marginBottom: 10 }}>
              {ui.overview.openingReadOnlyHint}
            </div>
          )}
          <div className="form-grid" style={{ alignItems: 'end' }}>
            <div className="field">
              <label>{ui.overview.openingVacation}</label>
              <input
                disabled={data.hasPriorYearData}
                value={openVac}
                onChange={(e) => {
                  setOpenVac(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
            <div className="field">
              <label>{ui.overview.openingOvertime}</label>
              <input
                disabled={data.hasPriorYearData}
                value={openOt}
                onChange={(e) => {
                  setOpenOt(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
            <div className="field">
              <label>{ui.overview.openingWage}</label>
              <input
                disabled={data.hasPriorYearData}
                value={openWage}
                onChange={(e) => {
                  setOpenWage(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
            <div className="field">
              <div className="toolbar-group">
                {!data.hasPriorYearData && (
                  <button className="btn btn-primary" onClick={handleSaveOpening}>
                    {ui.overview.saveOpening}
                  </button>
                )}
                {data.openingSource === 'explicit' && data.hasPriorYearData && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void handleResetOpeningToAuto()}
                  >
                    {ui.overview.resetOpeningAuto}
                  </button>
                )}
              </div>
              {savedNotice && <span className="field-hint">{ui.timesheet.savedOk}</span>}
            </div>
          </div>
        </div>
      )}

      {/* Annual Matrix (also printable in A4 landscape) */}
      <div className="card annual-print-sheet">
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <h2 style={{ margin: 0 }}>
              {t.overview.title} {year}
            </h2>
            <div className="field-hint">
              {settings.companyName} · {t.common.personnelNumberShort}:{' '}
              {data.employee.personnelNumber} · {data.employee.lastName}, {data.employee.firstName}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <strong>
              {formatDecimal(round2(calc.closingTotalHours), locale)} h (
              {formatCurrency(calc.closingTotalValue, locale, settings.currency)})
            </strong>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t.common.month}</th>
                <th className="num">{t.common.previousYear}</th>
                {calc.months.map((m) => (
                  <th key={m.month} className="num">
                    {getMonthName(m.month, locale).slice(0, 3)}
                  </th>
                ))}
                <th className="num">{t.common.closing}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>{t.overview.paidHours}</strong></td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.payout.targetHours)}</td>
                ))}
                <td className="num"><strong>{fmt(rec.totalPaidOutHours)}</strong></td>
              </tr>
              <tr>
                <td>{t.overview.worked}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.payout.workedHours)}</td>
                ))}
                <td className="num">–</td>
              </tr>
              <tr>
                <td>{t.overview.wageReplacement}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.payout.kugHours + m.payout.sickHours)}</td>
                ))}
                <td className="num">{fmt(rec.totalKugHours + rec.totalSickHours)}</td>
              </tr>
              <tr>
                <td>{t.overview.vacation}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.payout.vacationHours)}</td>
                ))}
                <td className="num">–</td>
              </tr>
              <tr>
                <td>{t.overview.overtime}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.payout.overtimeHours)}</td>
                ))}
                <td className="num">–</td>
              </tr>

              {/* Vacation Account */}
              <tr style={{ background: 'var(--vac-blue-bg)', fontWeight: 700 }}>
                <td colSpan={15}>{t.overview.vacationAccount}</td>
              </tr>
              <tr>
                <td>{t.statement.accrual}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.vacationAccount.accrual)}</td>
                ))}
                <td className="num">{fmt(rec.totalVacationAccrual)}</td>
              </tr>
              <tr>
                <td>{t.overview.hoursTaken}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.vacationAccount.hoursTaken)}</td>
                ))}
                <td className="num">–</td>
              </tr>
              <tr>
                <td>{t.statement.accountAdjustment}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.vacationAccount.rolloverAdjustment)}</td>
                ))}
                <td className="num">–</td>
              </tr>
              <tr style={{ fontWeight: 700 }}>
                <td>{t.common.total}</td>
                <td className="num">{fmt(calc.openingBalances.vacationHours)}</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.vacationAccount.closingBalance)}</td>
                ))}
                <td className="num">{fmt(calc.closingVacationHours)}</td>
              </tr>

              {/* Overtime Account */}
              <tr style={{ background: 'var(--ot-green-bg)', fontWeight: 700 }}>
                <td colSpan={15}>{t.overview.overtimeAccount}</td>
              </tr>
              <tr>
                <td>{t.statement.earned}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.overtimeAccount.earned)}</td>
                ))}
                <td className="num">–</td>
              </tr>
              <tr>
                <td>{t.statement.paidOut}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.overtimeAccount.paidOut)}</td>
                ))}
                <td className="num">–</td>
              </tr>
              <tr>
                <td>{t.statement.bonus}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.overtimeAccount.bonus)}</td>
                ))}
                <td className="num">{fmt(rec.totalBonusHours)}</td>
              </tr>
              <tr>
                <td>{t.statement.vacationRolloverIn}</td>
                <td className="num">–</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.overtimeAccount.vacationRolloverIn)}</td>
                ))}
                <td className="num">–</td>
              </tr>
              <tr style={{ fontWeight: 700 }}>
                <td>{t.common.total}</td>
                <td className="num">{fmt(calc.openingBalances.overtimeHours)}</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.overtimeAccount.closingBalance)}</td>
                ))}
                <td className="num">{fmt(calc.closingOvertimeHours)}</td>
              </tr>

              {/* Wage */}
              <tr>
                <td><strong>{t.overview.hourlyWage} ({settings.currency})</strong></td>
                <td className="num">{fmt(calc.openingBalances.previousHourlyWage)}</td>
                {calc.months.map((m) => (
                  <td key={m.month} className="num">{fmt(m.contract.hourlyWage)}</td>
                ))}
                <td className="num">–</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Annual Reconciliation Summary */}
        <div className="summary-grid" style={{ marginTop: 14 }}>
          <div className="summary-box pay">
            <h3>{t.overview.reconciliationTitle}</h3>
            <div className="kv-row">
              <span>{t.overview.openingBalance}</span>
              <span>{formatDecimal(round2(rec.openingBalance), locale)} h</span>
            </div>
            <div className="kv-row">
              <span>{t.overview.workedTotal}</span>
              <span>{formatDecimal(round2(rec.totalWorkedHours), locale)} h</span>
            </div>
            <div className="kv-row">
              <span>{t.overview.vacationAccrualTotal}</span>
              <span>{formatDecimal(round2(rec.totalVacationAccrual), locale)} h</span>
            </div>
            <div className="kv-row">
              <span>{t.overview.paidOutTotal}</span>
              <span>-{formatDecimal(round2(rec.totalPaidOutHours), locale)} h</span>
            </div>
            <div className="kv-row total">
              <span>{t.overview.closingBalance}</span>
              <span>
                {formatDecimal(round2(rec.closingBalance), locale)} h ({rec.isBalanced ? t.overview.balancedOk : t.overview.balanceMismatch})
              </span>
            </div>
          </div>

          <div className="summary-box ot">
            <h3>{t.common.status}</h3>
            <div className="kv-row">
              <span>{t.overview.workdaysTotal}</span>
              <span>{rec.totalWorkdays}</span>
            </div>
            <div className="kv-row">
              <span>{t.overview.workdaysOver8Hours}</span>
              <span>{rec.totalWorkdaysOver8Hours}</span>
            </div>
            <div className="kv-row">
              <span>{t.overview.vacationAccount}</span>
              <span>
                {formatDecimal(round2(calc.closingVacationHours), locale)} h (
                {formatCurrency(calc.closingVacationValue, locale, settings.currency)})
              </span>
            </div>
            <div className="kv-row">
              <span>{t.overview.overtimeAccount}</span>
              <span>
                {formatDecimal(round2(calc.closingOvertimeHours), locale)} h (
                {formatCurrency(calc.closingOvertimeValue, locale, settings.currency)})
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
