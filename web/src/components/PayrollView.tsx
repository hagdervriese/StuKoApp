import { useCallback, useEffect, useState } from 'react';
import {
  decimalHoursToMinutes,
  formatMinutesAsHHMM,
  round2,
  type Locale,
} from '@stukoapp/core';
import { formatCurrency, formatDecimal, getMonthName, getTranslations } from '@stukoapp/i18n';
import {
  api,
  type BatchStatementData,
  type PayrollMonthData,
  type WageGroupItem,
} from '../api.js';
import { getUiStrings } from '../uiText.js';
import { PrintStatement } from './PrintStatement.js';
import type { DirtyController } from './UnsavedChangesModal.js';
import { WageGroupsBlock } from './WageGroupsBlock.js';

interface PayrollViewProps {
  year: number;
  month: number;
  onChangeYear: (y: number) => void;
  onChangeMonth: (m: number) => void;
  onOpenEmployeeTimesheet: (empId: number) => void;
  wageGroups: WageGroupItem[];
  onRefreshWageGroups: () => Promise<void>;
  currency: string;
  isAdmin: boolean;
  locale: Locale;
  onDirtyStateChange: (controller: DirtyController) => void;
}

export function PayrollView({
  year,
  month,
  onChangeYear,
  onChangeMonth,
  onOpenEmployeeTimesheet,
  wageGroups,
  onRefreshWageGroups,
  currency,
  isAdmin,
  locale,
  onDirtyStateChange,
}: PayrollViewProps) {
  const t = getTranslations(locale);
  const ui = getUiStrings(locale);

  const [data, setData] = useState<PayrollMonthData | null>(null);
  const [batchData, setBatchData] = useState<BatchStatementData | null>(null);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [unlockedWarningRows, setUnlockedWarningRows] = useState<PayrollMonthData['rows'] | null>(
    null,
  );

  const loadPayroll = useCallback(async (): Promise<PayrollMonthData> => {
    const res = await api.getPayrollMonth(year, month);
    setData(res);
    return res;
  }, [year, month]);

  useEffect(() => {
    setUnlockedWarningRows(null);
    void loadPayroll();
  }, [loadPayroll]);

  const verifyAllLockedBeforeOutput = async (): Promise<boolean> => {
    const latest = await loadPayroll();
    if (latest.rows.length === 0) return false;
    const unlocked = latest.rows.filter((r) => !r.isLocked);
    if (unlocked.length > 0) {
      setUnlockedWarningRows(unlocked);
      return false;
    }
    return true;
  };

  const handleExport = async (format: 'xlsx' | 'csv') => {
    setLoadingBatch(true);
    try {
      const ready = await verifyAllLockedBeforeOutput();
      if (!ready) return;
      window.location.assign(`/api/payroll/${year}/${month}/export.${format}?locale=${locale}`);
    } finally {
      setLoadingBatch(false);
    }
  };

  const handleBatchPrint = async () => {
    setLoadingBatch(true);
    try {
      const ready = await verifyAllLockedBeforeOutput();
      if (!ready) return;
      const batch = await api.getPayrollBatch(year, month);
      setBatchData(batch);
      setTimeout(() => window.print(), 120);
    } finally {
      setLoadingBatch(false);
    }
  };

  return (
    <div>
      <WageGroupsBlock
        wageGroups={wageGroups}
        currency={currency}
        locale={locale}
        isAdmin={isAdmin}
        onDirtyStateChange={onDirtyStateChange}
        onChanged={async () => {
          await onRefreshWageGroups();
          await loadPayroll();
        }}
      />

      <div className="no-print">
        <div className="card">
          <div className="toolbar">
            <div>
              <h2 style={{ marginBottom: 4 }}>{ui.payroll.title}</h2>
              <div className="field-hint">{ui.payroll.subtitle}</div>
            </div>
            <div className="toolbar-group">
              <select
                aria-label={t.common.month}
                value={month}
                onChange={(e) => onChangeMonth(Number(e.target.value))}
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
                onChange={(e) => onChangeYear(Number(e.target.value))}
                style={{ width: 88 }}
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleExport('xlsx')}
                disabled={loadingBatch || !data || data.rows.length === 0}
              >
                {t.common.exportExcel}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => void handleExport('csv')}
                disabled={loadingBatch || !data || data.rows.length === 0}
              >
                {t.common.exportCsv}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => void handleBatchPrint()}
                disabled={loadingBatch || !data || data.rows.length === 0}
              >
                {ui.payroll.batchPrint}
              </button>
            </div>
          </div>

          {!data || data.rows.length === 0 ? (
            <p className="field-hint">{ui.payroll.noRows}</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr style={{ background: 'var(--payroll-green)' }}>
                    <th style={{ background: 'var(--payroll-green)', color: 'var(--payroll-green-dark)' }}>
                      {t.common.personnelNumberShort}
                    </th>
                    <th style={{ background: 'var(--payroll-green)', color: 'var(--payroll-green-dark)' }}>
                      {t.common.name}
                    </th>
                    <th className="num" style={{ background: 'var(--payroll-green)', color: 'var(--payroll-green-dark)' }}>
                      {t.payroll.lohn} (hh:mm)
                    </th>
                    <th className="num" style={{ background: 'var(--payroll-green)', color: 'var(--payroll-green-dark)' }}>
                      {t.payroll.zeitkonto}
                    </th>
                    <th className="num" style={{ background: 'var(--payroll-green)', color: 'var(--payroll-green-dark)' }}>
                      {t.payroll.night}
                    </th>
                    <th className="num" style={{ background: 'var(--payroll-green)', color: 'var(--payroll-green-dark)' }}>
                      {t.payroll.sick}
                    </th>
                    <th className="num" style={{ background: 'var(--payroll-green)', color: 'var(--payroll-green-dark)' }}>
                      {t.payroll.holiday}
                    </th>
                    <th className="num" style={{ background: 'var(--payroll-green)', color: 'var(--payroll-green-dark)' }}>
                      {t.payroll.surchargesTotal}
                    </th>
                    <th className="num" style={{ background: 'var(--payroll-green)', color: 'var(--payroll-green-dark)' }}>
                      {ui.payroll.accountBalance}
                    </th>
                    <th className="center" style={{ background: 'var(--payroll-green)', color: 'var(--payroll-green-dark)' }}>
                      {t.common.status}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.employeeId}>
                      <td>{row.personnelNumber}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ border: 'none', padding: '2px 4px', fontWeight: 600 }}
                          onClick={() => onOpenEmployeeTimesheet(row.employeeId)}
                        >
                          {row.lastName}, {row.firstName}
                        </button>
                      </td>
                      <td className="num">
                        {formatMinutesAsHHMM(decimalHoursToMinutes(row.payroll.lohnHours))}
                      </td>
                      <td className="num">
                        {formatMinutesAsHHMM(decimalHoursToMinutes(row.payroll.zeitkontoHours))}
                      </td>
                      <td className="num">
                        {formatMinutesAsHHMM(decimalHoursToMinutes(row.payroll.nightHours))}
                      </td>
                      <td className="num">
                        {formatMinutesAsHHMM(decimalHoursToMinutes(row.payroll.sickHours))}
                      </td>
                      <td className="num">
                        {formatMinutesAsHHMM(decimalHoursToMinutes(row.payroll.holidayHours))}
                      </td>
                      <td className="num">
                        {formatCurrency(row.payroll.totalBonusAmount, locale, data.currency)}
                      </td>
                      <td className="num">
                        {formatDecimal(round2(row.totalAccountBalance), locale)} h
                      </td>
                      <td className="center">
                        {row.hasErrors ? (
                          <span className="badge badge-err">{t.common.error}</span>
                        ) : row.isLocked ? (
                          <span className="badge badge-ok">{ui.payroll.locked}</span>
                        ) : (
                          <span className="badge badge-warn">{ui.payroll.open}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr style={{ fontWeight: 700, background: '#eef2f6' }}>
                    <td colSpan={2}>{t.common.total}</td>
                    <td className="num">
                      {formatMinutesAsHHMM(decimalHoursToMinutes(data.totals.lohnHours))}
                    </td>
                    <td className="num">
                      {formatMinutesAsHHMM(decimalHoursToMinutes(data.totals.zeitkontoHours))}
                    </td>
                    <td className="num">
                      {formatMinutesAsHHMM(decimalHoursToMinutes(data.totals.nightHours))}
                    </td>
                    <td className="num">
                      {formatMinutesAsHHMM(decimalHoursToMinutes(data.totals.sickHours))}
                    </td>
                    <td className="num">
                      {formatMinutesAsHHMM(decimalHoursToMinutes(data.totals.holidayHours))}
                    </td>
                    <td className="num">
                      {formatCurrency(data.totals.totalBonusAmount, locale, data.currency)}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>

        {unlockedWarningRows && (
          <div className="modal-backdrop no-print" role="dialog" aria-modal="true">
            <div className="modal-card">
              <h3>{ui.payroll.unlockedModalTitle}</h3>
              <p style={{ margin: '0 0 12px', color: 'var(--muted)' }}>
                {ui.payroll.unlockedModalMessage
                  .replace('{month}', getMonthName(month, locale))
                  .replace('{year}', String(year))}
              </p>
              <ul style={{ margin: '0 0 12px', paddingLeft: 18 }}>
                {unlockedWarningRows.map((row) => (
                  <li key={row.employeeId} style={{ marginBottom: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ border: 'none', padding: '2px 4px', fontWeight: 600 }}
                      onClick={() => {
                        setUnlockedWarningRows(null);
                        onOpenEmployeeTimesheet(row.employeeId);
                      }}
                    >
                      {row.personnelNumber} – {row.lastName}, {row.firstName}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="field-hint" style={{ marginBottom: 16 }}>
                {ui.payroll.unlockedModalHint}
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setUnlockedWarningRows(null)}
                >
                  {ui.payroll.unlockedModalClose}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Batch print container (all active employees, 2 pages each) */}
      {batchData && (
        <div className="print-only">
          {batchData.statements.map((st) => (
            <PrintStatement
              key={st.employee.id}
              employee={st.employee}
              monthResult={st.monthResult}
              settings={batchData.settings}
              holidays={st.holidays}
              locale={locale}
              reconciliationOk={st.reconciliationOk}
            />
          ))}
        </div>
      )}
    </div>
  );
}
