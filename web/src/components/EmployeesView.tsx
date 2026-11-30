import { useCallback, useEffect, useState } from 'react';
import {
  decimalHoursToMinutes,
  formatMinutesAsHHMM,
  round2,
  type Locale,
} from '@stukoapp/core';
import { formatCurrency, formatDecimal, getMonthName, getTranslations } from '@stukoapp/i18n';
import {
  ApiError,
  api,
  type ContractItem,
  type EmployeeItem,
  type PayrollRow,
  type WageGroupItem,
} from '../api.js';
import { getUiStrings } from '../uiText.js';
import { OdsImportPanel } from './OdsImportPanel.js';
import type { DirtyController } from './UnsavedChangesModal.js';

interface EmployeesViewProps {
  employees: EmployeeItem[];
  wageGroups: WageGroupItem[];
  year: number;
  month: number;
  onChangeYear: (y: number) => void;
  onChangeMonth: (m: number) => void;
  onRefresh: () => Promise<void>;
  onSelectEmployee: (id: number) => void;
  onOpenTimesheet: (id: number) => void;
  onOpenOverview: (id: number) => void;
  currency: string;
  locale: Locale;
  isAdmin: boolean;
  onDirtyStateChange: (controller: DirtyController) => void;
}

export function EmployeesView({
  employees,
  wageGroups,
  year,
  month,
  onChangeYear,
  onChangeMonth,
  onRefresh,
  onSelectEmployee,
  onOpenTimesheet,
  onOpenOverview,
  currency,
  locale,
  isAdmin,
  onDirtyStateChange,
}: EmployeesViewProps) {
  const t = getTranslations(locale);
  const ui = getUiStrings(locale);

  const [monthRows, setMonthRows] = useState<Map<number, PayrollRow>>(new Map());
  const [loadingStatus, setLoadingStatus] = useState(false);

  const loadMonthStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await api.getPayrollMonth(year, month);
      setMonthRows(new Map(res.rows.map((r) => [r.employeeId, r])));
    } finally {
      setLoadingStatus(false);
    }
  }, [year, month]);

  useEffect(() => {
    void loadMonthStatus();
  }, [loadMonthStatus, employees]);

  const [showNew, setShowNew] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showInactive, setShowInactive] = useState<boolean>(
    () => localStorage.getItem('stukoapp_show_inactive') === '1',
  );
  const [importSuccess, setImportSuccess] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeItem | null>(null);
  const [contractsEmp, setContractsEmp] = useState<EmployeeItem | null>(null);
  const [contractDraft, setContractDraft] = useState<ContractItem[]>([]);
  const [profileDirty, setProfileDirty] = useState(false);
  const [contractsDirty, setContractsDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [negativeExitPrompt, setNegativeExitPrompt] = useState<{
    year: number;
    totalHours: number;
  } | null>(null);
  const [negativeExitPassword, setNegativeExitPassword] = useState('');

  // New/Edit profile form state
  const currentYear = new Date().getFullYear();
  const [pnr, setPnr] = useState('');
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [active, setActive] = useState(true);
  const [entryDate, setEntryDate] = useState('');
  const [exitDate, setExitDate] = useState('');
  const [initTarget, setInitTarget] = useState('160');
  const [initDays, setInitDays] = useState('20');
  const [initDailyHours, setInitDailyHours] = useState('8');
  const [initAnnualVacDays, setInitAnnualVacDays] = useState('20');
  const [initWageGroupId, setInitWageGroupId] = useState<number | null>(null);
  const [initWage, setInitWage] = useState('13.5');
  const [initPayout, setInitPayout] = useState('160');

  const startCreate = () => {
    setEditingEmp(null);
    setPnr('');
    setLastName('');
    setFirstName('');
    setActive(true);
    setEntryDate('');
    setExitDate('');
    setInitTarget('160');
    setInitDays('20');
    setInitDailyHours('8');
    setInitAnnualVacDays('20');
    setInitWageGroupId(null);
    setInitWage('13.5');
    setInitPayout('160');
    setError(null);
    setShowNew(true);
  };

  const startEdit = (emp: EmployeeItem) => {
    setShowNew(false);
    setEditingEmp(emp);
    setPnr(emp.personnelNumber);
    setLastName(emp.lastName);
    setFirstName(emp.firstName);
    setActive(emp.active);
    setEntryDate(emp.entryDate ?? '');
    setExitDate(emp.exitDate ?? '');
    setNegativeExitPrompt(null);
    setNegativeExitPassword('');
    setError(null);
  };

  const openContracts = (emp: EmployeeItem) => {
    setContractsEmp(emp);
    setContractDraft(
      emp.contracts.length > 0
        ? emp.contracts.map((c) => ({
            ...c,
            dailyHours:
              c.dailyHours ?? (c.workdaysPerMonth > 0 ? round2(c.targetHours / c.workdaysPerMonth) : 8),
            annualVacationDays: c.annualVacationDays ?? c.workdaysPerMonth,
          }))
        : [
            {
              effectiveFrom: `${currentYear}-01`,
              targetHours: 160,
              workdaysPerMonth: 20,
              dailyHours: 8,
              annualVacationDays: 20,
              hourlyWage: 13.5,
              standardPayoutHours: 160,
            },
          ],
    );
    setError(null);
  };

  const saveProfileInternal = useCallback(
    async (overrideOpts?: { confirmNegativeBalanceExit?: boolean; adminPassword?: string }): Promise<boolean> => {
      setError(null);
      try {
        if (editingEmp) {
          await api.updateEmployee(editingEmp.id, {
            personnelNumber: pnr,
            lastName,
            firstName,
            active,
            entryDate: entryDate || null,
            exitDate: exitDate || null,
            confirmNegativeBalanceExit: overrideOpts?.confirmNegativeBalanceExit,
            adminPassword: overrideOpts?.adminPassword,
          });
          setEditingEmp(null);
          setNegativeExitPrompt(null);
          setNegativeExitPassword('');
        } else {
          await api.createEmployee({
            personnelNumber: pnr,
            lastName,
            firstName,
            active,
            entryDate: entryDate || null,
            exitDate: exitDate || null,
            initialContract: {
              effectiveFrom: `${currentYear}-01`,
              targetHours: Number(initTarget.replace(',', '.')) || 160,
              workdaysPerMonth: Number(initDays.replace(',', '.')) || 20,
              dailyHours: Number(initDailyHours.replace(',', '.')) || 8,
              annualVacationDays: Number(initAnnualVacDays.replace(',', '.')) || 20,
              hourlyWage: Number(initWage.replace(',', '.')) || 13.5,
              standardPayoutHours: Number(initPayout.replace(',', '.')) || 160,
              wageGroupId: initWageGroupId,
            },
          });
          setShowNew(false);
        }
        setProfileDirty(false);
        await onRefresh();
        return true;
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.code === 'OPEN_POSITIVE_BALANCE_ON_EXIT') {
            setNegativeExitPrompt(null);
            const yr = String(err.data?.year ?? currentYear);
            const total = formatDecimal(Number(err.data?.totalHours ?? 0), locale);
            const val = formatCurrency(Number(err.data?.totalValue ?? 0), locale, currency);
            setError(
              ui.employees.exitPositiveBalanceError
                .replace('{year}', yr)
                .replace('{total}', total)
                .replace('{value}', val),
            );
            return false;
          }
          if (err.code === 'NEGATIVE_BALANCE_ON_EXIT') {
            const yr = Number(err.data?.year ?? currentYear);
            const totalH = Number(err.data?.totalHours ?? 0);
            setNegativeExitPrompt({ year: yr, totalHours: totalH });
            setNegativeExitPassword('');
            return false;
          }
          if (err.code === 'INVALID_ADMIN_PASSWORD') {
            setError(ui.employees.deleteInvalidPassword);
            return false;
          }
        }
        setError(err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [
      editingEmp,
      pnr,
      lastName,
      firstName,
      active,
      entryDate,
      exitDate,
      currentYear,
      initTarget,
      initDays,
      initDailyHours,
      initAnnualVacDays,
      initWageGroupId,
      initWage,
      initPayout,
      onRefresh,
      locale,
      currency,
      ui.employees.exitPositiveBalanceError,
      ui.employees.deleteInvalidPassword,
    ],
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveProfileInternal();
  };

  const openDeleteModal = () => {
    if (!editingEmp) return;
    setDeletePassword('');
    setDeleteError(null);
    setDeleteModalOpen(true);
  };

  const handleConfirmDeleteEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp || !deletePassword) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      const targetId = editingEmp.id;
      await api.deleteEmployee(targetId, deletePassword);
      setDeleteModalOpen(false);
      setDeletePassword('');
      setEditingEmp(null);
      setProfileDirty(false);
      if (contractsEmp?.id === targetId) {
        setContractsEmp(null);
        setContractsDirty(false);
      }
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('INVALID_ADMIN_PASSWORD')) {
        setDeleteError(ui.employees.deleteInvalidPassword);
      } else {
        setDeleteError(msg);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveContracts = useCallback(async (): Promise<boolean> => {
    if (!contractsEmp) return false;
    setError(null);
    try {
      await api.saveContracts(contractsEmp.id, contractDraft);
      setContractsEmp(null);
      setContractsDirty(false);
      await onRefresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    }
  }, [contractsEmp, contractDraft, onRefresh]);

  useEffect(() => {
    const isDirty = (profileDirty && (showNew || editingEmp !== null)) || (contractsDirty && contractsEmp !== null);
    onDirtyStateChange({
      dirty: isDirty,
      save: async () => {
        if (profileDirty && (showNew || editingEmp)) {
          const ok = await saveProfileInternal();
          if (!ok) return false;
        }
        if (contractsDirty && contractsEmp) {
          return handleSaveContracts();
        }
        return true;
      },
    });
  }, [
    profileDirty,
    contractsDirty,
    showNew,
    editingEmp,
    contractsEmp,
    saveProfileInternal,
    handleSaveContracts,
    onDirtyStateChange,
  ]);

  useEffect(() => {
    return () => onDirtyStateChange({ dirty: false, save: async () => true });
  }, [onDirtyStateChange]);

  const activeEmployees = employees.filter((e) => e.active);
  const inactiveCount = employees.length - activeEmployees.length;
  const visibleEmployees = showInactive ? employees : activeEmployees;
  const doneCount = activeEmployees.filter((e) => monthRows.get(e.id)?.isLocked).length;
  const openCount = Math.max(0, activeEmployees.length - doneCount);

  return (
    <div>
      <div className="card">
        <div className="toolbar">
          <div>
            <h2 style={{ margin: 0 }}>{ui.employees.title}</h2>
            {(activeEmployees.length > 0 || inactiveCount > 0) && (
              <div style={{ marginTop: 6, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                {activeEmployees.length > 0 && (
                  <span className={`badge ${openCount === 0 ? 'badge-ok' : 'badge-warn'}`}>
                    {ui.employees.progressSummary
                      .replace('{done}', String(doneCount))
                      .replace('{total}', String(activeEmployees.length))
                      .replace('{open}', String(openCount))}
                  </span>
                )}
                {inactiveCount > 0 && (
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 13,
                      color: 'var(--muted)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={showInactive}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setShowInactive(next);
                        localStorage.setItem('stukoapp_show_inactive', next ? '1' : '0');
                      }}
                    />
                    <span>
                      {ui.employees.showInactiveToggle.replace('{count}', String(inactiveCount))}
                    </span>
                  </label>
                )}
              </div>
            )}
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
              className="btn"
              disabled={loadingStatus}
              onClick={() => {
                void onRefresh();
                void loadMonthStatus();
              }}
            >
              {ui.employees.refresh}
            </button>
            {isAdmin && (
              <>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setShowNew(false);
                    setEditingEmp(null);
                    setShowImport((v) => !v);
                  }}
                >
                  {ui.employees.importOdsButton}
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setShowImport(false);
                    startCreate();
                  }}
                >
                  + {ui.employees.addEmployee}
                </button>
              </>
            )}
          </div>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {importSuccess && <div className="alert alert-success">{ui.odsImport.successMessage}</div>}

        {showImport && isAdmin && (
          <OdsImportPanel
            wageGroups={wageGroups}
            currency={currency}
            locale={locale}
            onClose={() => setShowImport(false)}
            onImported={async (importedYear, employeeId) => {
              setShowImport(false);
              setImportSuccess(true);
              onSelectEmployee(employeeId);
              onChangeYear(importedYear);
              await onRefresh();
              await loadMonthStatus();
              setTimeout(() => setImportSuccess(false), 4000);
            }}
          />
        )}

        {(showNew || editingEmp) && (
          <form
            onSubmit={handleSaveProfile}
            onChange={() => setProfileDirty(true)}
            className="card"
            style={{ background: '#f8fafc', marginBottom: 16 }}
          >
            <h3>{editingEmp ? ui.employees.editEmployee : ui.employees.addEmployee}</h3>
            <div className="form-grid">
              <div className="field">
                <label>{t.common.personnelNumber}</label>
                <input required value={pnr} onChange={(e) => setPnr(e.target.value)} />
              </div>
              <div className="field">
                <label>{ui.employees.lastName}</label>
                <input required value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </div>
              <div className="field">
                <label>{ui.employees.firstName}</label>
                <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </div>
              <div className="field">
                <label>{ui.employees.entryDate}</label>
                <input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
              </div>
              <div className="field">
                <label>{ui.employees.exitDate}</label>
                <input type="date" value={exitDate} onChange={(e) => setExitDate(e.target.value)} />
              </div>
              <div className="field">
                <label>{t.common.status}</label>
                <select
                  value={active ? '1' : '0'}
                  onChange={(e) => setActive(e.target.value === '1')}
                >
                  <option value="1">{ui.employees.active}</option>
                  <option value="0">{ui.employees.inactive}</option>
                </select>
              </div>
            </div>

            {!editingEmp && (() => {
              const tVal = Number(initTarget.replace(',', '.')) || 0;
              const dVal = Number(initDays.replace(',', '.')) || 0;
              const dhVal = Number(initDailyHours.replace(',', '.')) || 0;
              const vVal = Number(initAnnualVacDays.replace(',', '.')) || 0;
              const expected = round2(dVal * dhVal);
              const hasMismatch = dVal > 0 && dhVal > 0 && Math.abs(tVal - expected) > 0.05;
              const vacBelowMin = dVal > 0 && vVal < dVal;
              const annualVacHours = round2(vVal * dhVal);
              const monthlyVacHours = round2(annualVacHours / 12);
              return (
                <>
                  <div className="form-grid" style={{ marginTop: 12 }}>
                    <div className="field">
                      <label>{t.overview.targetHours}</label>
                      <input value={initTarget} onChange={(e) => setInitTarget(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>{t.overview.workdaysPerMonth}</label>
                      <input value={initDays} onChange={(e) => setInitDays(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>{ui.employees.dailyHoursFull}</label>
                      <input
                        value={initDailyHours}
                        onChange={(e) => setInitDailyHours(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label>{ui.employees.annualVacationDays}</label>
                      <input
                        value={initAnnualVacDays}
                        onChange={(e) => setInitAnnualVacDays(e.target.value)}
                      />
                      <span className="field-hint">
                        {ui.employees.vacationAccrualHint
                          .replace('{yearHours}', formatDecimal(annualVacHours, locale))
                          .replace('{monthHours}', formatDecimal(monthlyVacHours, locale))}
                      </span>
                    </div>
                    <div className="field">
                      <label>{ui.employees.wageSource}</label>
                      <select
                        value={initWageGroupId === null ? '' : String(initWageGroupId)}
                        onChange={(e) =>
                          setInitWageGroupId(e.target.value === '' ? null : Number(e.target.value))
                        }
                      >
                        <option value="">{ui.employees.individualWage}</option>
                        {wageGroups.map((wg) => (
                          <option key={wg.id} value={wg.id}>
                            {wg.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>{t.overview.hourlyWage} ({currency})</label>
                      <input
                        disabled={initWageGroupId !== null}
                        placeholder={initWageGroupId !== null ? ui.employees.fromWageGroup : undefined}
                        value={initWageGroupId !== null ? '' : initWage}
                        onChange={(e) => setInitWage(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label>{t.overview.standardPayout}</label>
                      <input value={initPayout} onChange={(e) => setInitPayout(e.target.value)} />
                    </div>
                  </div>
                  {(hasMismatch || vacBelowMin) && (
                    <div className="alert alert-warning" style={{ marginTop: 10 }}>
                      {hasMismatch && (
                        <div>
                          {ui.employees.hoursMismatchWarning
                            .replace('{from}', `${currentYear}-01`)
                            .replace('{days}', formatDecimal(dVal, locale))
                            .replace('{daily}', formatDecimal(dhVal, locale))
                            .replace('{expected}', formatDecimal(expected, locale))
                            .replace('{target}', formatDecimal(tVal, locale))}
                        </div>
                      )}
                      {vacBelowMin && (
                        <div>
                          {ui.employees.vacationBelowMinWarning
                            .replace('{from}', `${currentYear}-01`)
                            .replace('{vacDays}', formatDecimal(vVal, locale))
                            .replaceAll('{minDays}', formatDecimal(dVal, locale))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              );
            })()}

            {negativeExitPrompt && editingEmp && !active && (
              <div className="alert alert-warning" style={{ marginTop: 12 }}>
                <div style={{ marginBottom: 10 }}>
                  {ui.employees.exitNegativeBalanceWarning
                    .replace('{year}', String(negativeExitPrompt.year))
                    .replace('{total}', formatDecimal(negativeExitPrompt.totalHours, locale))}
                </div>
                <div className="form-grid" style={{ alignItems: 'end' }}>
                  <div className="field">
                    <label>{ui.employees.exitNegativeOverrideLabel}</label>
                    <input
                      type="password"
                      value={negativeExitPassword}
                      onChange={(e) => setNegativeExitPassword(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={!negativeExitPassword}
                      onClick={() =>
                        void saveProfileInternal({
                          confirmNegativeBalanceExit: true,
                          adminPassword: negativeExitPassword,
                        })
                      }
                    >
                      {ui.employees.exitNegativeOverrideBtn}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="toolbar-group" style={{ marginTop: 14 }}>
              <button type="submit" className="btn btn-primary">
                {t.common.save}
              </button>
              {editingEmp && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={openDeleteModal}
                >
                  {ui.employees.deleteEmployee}
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setShowNew(false);
                  setEditingEmp(null);
                  setNegativeExitPrompt(null);
                  setNegativeExitPassword('');
                  setProfileDirty(false);
                }}
              >
                {t.common.cancel}
              </button>
            </div>
          </form>
        )}

        {deleteModalOpen && editingEmp && (
          <div className="modal-backdrop no-print" role="dialog" aria-modal="true">
            <form className="modal-card" onSubmit={handleConfirmDeleteEmployee}>
              <h3>{ui.employees.deleteEmployeeTitle}</h3>
              <p style={{ margin: '0 0 14px', color: 'var(--muted)' }}>
                {ui.employees.deleteEmployeeWarning
                  .replace('{name}', `${editingEmp.lastName}, ${editingEmp.firstName}`)
                  .replace('{pnr}', editingEmp.personnelNumber)}
              </p>
              {deleteError && <div className="alert alert-error">{deleteError}</div>}
              <div className="field" style={{ marginBottom: 16 }}>
                <label>{ui.employees.deleteAdminPasswordLabel}</label>
                <input
                  type="password"
                  autoFocus
                  required
                  value={deletePassword}
                  disabled={deleting}
                  onChange={(e) => setDeletePassword(e.target.value)}
                />
              </div>
              <div className="modal-actions">
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={deleting || !deletePassword}
                >
                  {ui.employees.deleteConfirmButton}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={deleting}
                  onClick={() => {
                    setDeleteModalOpen(false);
                    setDeletePassword('');
                    setDeleteError(null);
                  }}
                >
                  {t.common.cancel}
                </button>
              </div>
            </form>
          </div>
        )}

        {contractsEmp && (
          <div
            className="card"
            onChange={() => setContractsDirty(true)}
            style={{ background: '#f8fafc', marginBottom: 16 }}
          >
            <h3>
              {ui.employees.contractsTitle}: {contractsEmp.personnelNumber} – {contractsEmp.lastName},{' '}
              {contractsEmp.firstName}
            </h3>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{ui.employees.effectiveFrom}</th>
                    <th className="num">{t.overview.targetHours}</th>
                    <th className="num">{t.overview.workdaysPerMonth}</th>
                    <th className="num">{ui.employees.dailyHours}</th>
                    <th className="num">{ui.employees.annualVacationDays}</th>
                    <th>{ui.employees.wageSource}</th>
                    <th className="num">{t.overview.hourlyWage} ({currency})</th>
                    <th className="num">{t.overview.standardPayout}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {contractDraft.map((row, idx) => {
                    const usesGroup = row.wageGroupId != null;
                    const dailyH =
                      row.dailyHours ??
                      (row.workdaysPerMonth > 0 ? round2(row.targetHours / row.workdaysPerMonth) : 8);
                    const vacDays = row.annualVacationDays ?? row.workdaysPerMonth;
                    const annualVacH = round2(vacDays * dailyH);
                    const monthlyVacH = round2(annualVacH / 12);
                    return (
                      <tr key={idx}>
                        <td>
                          <input
                            value={row.effectiveFrom}
                            placeholder="2025-01"
                            style={{ width: 92 }}
                            onChange={(e) =>
                              setContractDraft((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, effectiveFrom: e.target.value } : c,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            step="0.5"
                            style={{ width: 82, textAlign: 'right' }}
                            value={row.targetHours}
                            onChange={(e) =>
                              setContractDraft((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, targetHours: Number(e.target.value) } : c,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            step="0.5"
                            style={{ width: 72, textAlign: 'right' }}
                            value={row.workdaysPerMonth}
                            onChange={(e) =>
                              setContractDraft((prev) =>
                                prev.map((c, i) =>
                                  i === idx
                                    ? { ...c, workdaysPerMonth: Number(e.target.value) }
                                    : c,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            step="0.25"
                            min="0.25"
                            style={{ width: 72, textAlign: 'right' }}
                            value={dailyH}
                            onChange={(e) =>
                              setContractDraft((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, dailyHours: Number(e.target.value) } : c,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            style={{ width: 72, textAlign: 'right' }}
                            value={vacDays}
                            onChange={(e) =>
                              setContractDraft((prev) =>
                                prev.map((c, i) =>
                                  i === idx
                                    ? { ...c, annualVacationDays: Number(e.target.value) }
                                    : c,
                                ),
                              )
                            }
                          />
                          <div className="field-hint" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>
                            {ui.employees.vacationAccrualHint
                              .replace('{yearHours}', formatDecimal(annualVacH, locale))
                              .replace('{monthHours}', formatDecimal(monthlyVacH, locale))}
                          </div>
                        </td>
                        <td>
                          <select
                            value={usesGroup ? String(row.wageGroupId) : ''}
                            onChange={(e) =>
                              setContractDraft((prev) =>
                                prev.map((c, i) =>
                                  i === idx
                                    ? {
                                        ...c,
                                        wageGroupId:
                                          e.target.value === '' ? null : Number(e.target.value),
                                      }
                                    : c,
                                ),
                              )
                            }
                          >
                            <option value="">{ui.employees.individualWage}</option>
                            {wageGroups.map((wg) => (
                              <option key={wg.id} value={wg.id}>
                                {wg.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="num">
                          {usesGroup ? (
                            <span className="field-hint">{ui.employees.fromWageGroup}</span>
                          ) : (
                            <input
                              type="number"
                              step="0.01"
                              style={{ width: 95, textAlign: 'right' }}
                              value={row.hourlyWage}
                              onChange={(e) =>
                                setContractDraft((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, hourlyWage: Number(e.target.value) } : c,
                                  ),
                                )
                              }
                            />
                          )}
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            step="0.5"
                            style={{ width: 90, textAlign: 'right' }}
                            value={row.standardPayoutHours}
                            onChange={(e) =>
                              setContractDraft((prev) =>
                                prev.map((c, i) =>
                                  i === idx
                                    ? { ...c, standardPayoutHours: Number(e.target.value) }
                                    : c,
                                ),
                              )
                            }
                          />
                        </td>
                        <td>
                          {contractDraft.length > 1 && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setContractDraft((prev) => prev.filter((_, i) => i !== idx));
                                setContractsDirty(true);
                              }}
                            >
                              {ui.employees.remove}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {(() => {
              const notices: string[] = [];
              for (const row of contractDraft) {
                const dailyH =
                  row.dailyHours ??
                  (row.workdaysPerMonth > 0 ? round2(row.targetHours / row.workdaysPerMonth) : 8);
                const vacDays = row.annualVacationDays ?? row.workdaysPerMonth;
                const expected = round2(row.workdaysPerMonth * dailyH);
                if (
                  row.workdaysPerMonth > 0 &&
                  dailyH > 0 &&
                  Math.abs(row.targetHours - expected) > 0.05
                ) {
                  notices.push(
                    ui.employees.hoursMismatchWarning
                      .replace('{from}', row.effectiveFrom || '–')
                      .replace('{days}', formatDecimal(row.workdaysPerMonth, locale))
                      .replace('{daily}', formatDecimal(dailyH, locale))
                      .replace('{expected}', formatDecimal(expected, locale))
                      .replace('{target}', formatDecimal(row.targetHours, locale)),
                  );
                }
                if (row.workdaysPerMonth > 0 && vacDays < row.workdaysPerMonth) {
                  notices.push(
                    ui.employees.vacationBelowMinWarning
                      .replace('{from}', row.effectiveFrom || '–')
                      .replace('{vacDays}', formatDecimal(vacDays, locale))
                      .replaceAll('{minDays}', formatDecimal(row.workdaysPerMonth, locale)),
                  );
                }
              }
              if (notices.length === 0) return null;
              return (
                <div className="alert alert-warning" style={{ marginTop: 10 }}>
                  {notices.map((msg, i) => (
                    <div key={i}>{msg}</div>
                  ))}
                </div>
              );
            })()}
            <div className="toolbar-group" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const last = contractDraft[contractDraft.length - 1];
                  setContractDraft((prev) => [
                    ...prev,
                    {
                      effectiveFrom: `${currentYear}-07`,
                      targetHours: last?.targetHours ?? 160,
                      workdaysPerMonth: last?.workdaysPerMonth ?? 20,
                      dailyHours: last?.dailyHours ?? 8,
                      annualVacationDays: last?.annualVacationDays ?? last?.workdaysPerMonth ?? 20,
                      hourlyWage: last?.hourlyWage ?? 13.5,
                      standardPayoutHours: last?.standardPayoutHours ?? 160,
                    },
                  ]);
                  setContractsDirty(true);
                }}
              >
                {ui.employees.addContractRow}
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSaveContracts}>
                {ui.employees.saveContracts}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setContractsEmp(null);
                  setContractsDirty(false);
                }}
              >
                {t.common.cancel}
              </button>
            </div>
          </div>
        )}

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t.common.personnelNumberShort}</th>
                <th>{t.common.name}</th>
                <th className="center">
                  {ui.employees.monthStatus} ({getMonthName(month, locale).slice(0, 3)} {year})
                </th>
                <th className="num">{t.payroll.lohn}</th>
                <th className="num">{ui.payroll.accountBalance}</th>
                <th className="num">{t.overview.hourlyWage}</th>
                <th className="center">{t.common.status}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visibleEmployees.map((emp) => {
                const latest = emp.contracts[emp.contracts.length - 1];
                const mRow = monthRows.get(emp.id);
                return (
                  <tr key={emp.id}>
                    <td><strong>{emp.personnelNumber}</strong></td>
                    <td>
                      {emp.lastName}, {emp.firstName}
                    </td>
                    <td className="center">
                      {!emp.active ? (
                        <span className="field-hint">–</span>
                      ) : mRow?.hasErrors ? (
                        <span className="badge badge-err">{t.common.error}</span>
                      ) : mRow?.isLocked ? (
                        <span className="badge badge-ok">{ui.payroll.locked}</span>
                      ) : (
                        <span className="badge badge-warn">{ui.payroll.open}</span>
                      )}
                    </td>
                    <td className="num">
                      {mRow
                        ? formatMinutesAsHHMM(decimalHoursToMinutes(mRow.payroll.lohnHours))
                        : '–'}
                    </td>
                    <td className="num">
                      {mRow
                        ? `${formatDecimal(round2(mRow.totalAccountBalance), locale)} h`
                        : '–'}
                    </td>
                    <td className="num">
                      {mRow
                        ? formatCurrency(mRow.hourlyWage, locale, currency)
                        : latest
                          ? formatCurrency(latest.hourlyWage, locale, currency)
                          : '–'}
                      {mRow?.wageGroupName && (
                        <div className="field-hint" style={{ fontSize: 11 }}>
                          {mRow.wageGroupName}
                        </div>
                      )}
                    </td>
                    <td className="center">
                      <span className={`badge ${emp.active ? 'badge-ok' : 'badge-warn'}`}>
                        {emp.active ? ui.employees.active : ui.employees.inactive}
                      </span>
                    </td>
                    <td>
                      <div className="toolbar-group">
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => onOpenTimesheet(emp.id)}
                        >
                          {ui.employees.openTimesheet}
                        </button>
                        <button
                          className="btn btn-sm"
                          onClick={() => onOpenOverview(emp.id)}
                        >
                          {ui.employees.openOverview}
                        </button>
                        {isAdmin && (
                          <>
                            <button className="btn btn-sm" onClick={() => openContracts(emp)}>
                              {t.overview.hourlyWage} / Soll
                            </button>
                            <button className="btn btn-sm" onClick={() => startEdit(emp)}>
                              {ui.employees.editEmployee}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
