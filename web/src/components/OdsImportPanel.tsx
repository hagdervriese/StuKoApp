import { useState } from 'react';
import { formatMinutesAsHHMM, type Locale } from '@stukoapp/core';
import { formatCurrency, formatDecimal, getTranslations } from '@stukoapp/i18n';
import {
  api,
  type OdsImportWarning,
  type OdsPreviewResponse,
  type WageGroupItem,
} from '../api.js';
import { getUiStrings } from '../uiText.js';

interface OdsImportPanelProps {
  wageGroups: WageGroupItem[];
  currency: string;
  locale: Locale;
  onImported: (importedYear: number, employeeId: number) => Promise<void>;
  onClose: () => void;
}

export function OdsImportPanel({
  wageGroups,
  currency,
  locale,
  onImported,
  onClose,
}: OdsImportPanelProps) {
  const t = getTranslations(locale);
  const ui = getUiStrings(locale);
  const o = ui.odsImport;

  const [fileBase64, setFileBase64] = useState<string>('');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<OdsPreviewResponse | null>(null);

  // Editable import confirmation fields
  const [pnr, setPnr] = useState('');
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [attachExisting, setAttachExisting] = useState(false);
  const [mode, setMode] = useState<'full_year' | 'opening_next_year'>('full_year');
  const [lockMonths, setLockMonths] = useState(true);
  const [pinClosing, setPinClosing] = useState(true);
  const [wageGroupId, setWageGroupId] = useState<number | null>(null);
  const [wageGroupEffectiveFrom, setWageGroupEffectiveFrom] = useState('');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setParsing(true);
    setPreviewData(null);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        if (!base64) throw new Error('EMPTY_FILE');
        const res = await api.previewOdsImport(base64);
        setFileBase64(base64);
        setPreviewData(res);
        setPnr(res.preview.personnelNumber);
        setLastName(res.preview.lastName);
        setFirstName(res.preview.firstName);
        setAttachExisting(Boolean(res.existingEmployee));
        setMode(res.preview.filledMonthsCount > 0 ? 'full_year' : 'opening_next_year');
        setLockMonths(true);
        setPinClosing(Math.abs(res.preview.balanceDifferenceHours) >= 0.01);
        setWageGroupId(res.suggestedWageGroupId ?? null);
        setWageGroupEffectiveFrom(res.suggestedWageGroupEffectiveFrom ?? '');
      } catch {
        setError(o.invalidFile);
      } finally {
        setParsing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const formatWarning = (w: OdsImportWarning): string => {
    const p = w.params ?? {};
    if (w.code === 'NEGATIVE_PAUSE_SHIFT_CLEARED') {
      return o.warningNegativePause
        .replace('{date}', w.date ?? '')
        .replace('{pause}', formatMinutesAsHHMM(Number(p.pauseMinutes ?? 0)))
        .replace('{work}', formatMinutesAsHHMM(Number(p.workMinutes ?? 0)));
    }
    if (w.code === 'INCOMPLETE_SHIFT_CLEARED') {
      return o.warningIncompleteShift.replace('{date}', w.date ?? '');
    }
    if (w.code === 'NEGATIVE_BONUS_CLAMPED') {
      return o.warningNegativeBonus
        .replace('{month}', String(w.month ?? ''))
        .replace('{rawBonus}', formatDecimal(Number(p.rawBonus ?? 0), locale));
    }
    if (w.code === 'BALANCE_DIFFERENCE_LEGACY_RULES') {
      return o.warningBalanceDiff
        .replaceAll('{calcTotal}', formatDecimal(Number(p.calcTotal ?? 0), locale))
        .replace('{appTotal}', formatDecimal(Number(p.appTotal ?? 0), locale))
        .replace('{diff}', formatDecimal(Number(p.diff ?? 0), locale));
    }
    return w.code;
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewData || !fileBase64) return;
    setError(null);
    setImporting(true);
    try {
      const res = await api.commitOdsImport({
        fileBase64,
        mode,
        personnelNumber: pnr,
        lastName,
        firstName,
        attachToEmployeeId: attachExisting ? (previewData.existingEmployee?.id ?? null) : null,
        lockImportedMonths: lockMonths,
        pinCalcClosingForNextYear: pinClosing,
        wageGroupId,
        wageGroupEffectiveFrom: wageGroupId !== null ? wageGroupEffectiveFrom : undefined,
      });
      await onImported(res.importedYear, res.employeeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  const prev = previewData?.preview;

  return (
    <div className="card" style={{ background: '#f8fafc', marginBottom: 16 }}>
      <div className="toolbar" style={{ marginBottom: 8 }}>
        <div>
          <h3 style={{ margin: 0 }}>{o.title}</h3>
          <div className="field-hint">{o.subtitle}</div>
        </div>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          {t.common.cancel}
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="field" style={{ marginBottom: 14 }}>
        <label>{o.chooseFile}</label>
        <input
          type="file"
          accept=".ods,application/vnd.oasis.opendocument.spreadsheet"
          disabled={parsing || importing}
          onChange={handleFileChange}
        />
        {parsing && <span className="field-hint">{o.parsing}</span>}
      </div>

      {prev && previewData && (
        <form onSubmit={handleCommit}>
          <div className="alert alert-info">
            {o.detectedSummary
              .replace('{year}', String(prev.year))
              .replace('{version}', prev.templateVersion)
              .replace('{months}', String(prev.filledMonthsCount))
              .replace('{days}', String(prev.totalDaysImported))}
          </div>

          {previewData.existingEmployee && (
            <div className="alert alert-warning">
              <div style={{ marginBottom: 6 }}>
                <strong>
                  {o.existingNotice
                    .replace('{pnr}', previewData.existingEmployee.personnelNumber)
                    .replace(
                      '{name}',
                      `${previewData.existingEmployee.lastName}, ${previewData.existingEmployee.firstName}`,
                    )}
                </strong>
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={attachExisting}
                  onChange={(e) => setAttachExisting(e.target.checked)}
                />
                <span>{o.attachExisting}</span>
              </label>
            </div>
          )}

          {/* Editable employee profile fields */}
          {!attachExisting && (
            <div className="form-grid" style={{ marginBottom: 14 }}>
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
                <input value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </div>
            </div>
          )}

          {/* Side-by-side balance comparison */}
          <div className="summary-grid" style={{ marginTop: 0, marginBottom: 14 }}>
            <div className="summary-box pay">
              <h3>{o.calcClosingLabel}</h3>
              <div className="kv-row">
                <span>{t.overview.vacationAccount}</span>
                <span>{formatDecimal(prev.calcClosingBalances.vacationHours, locale)} h</span>
              </div>
              <div className="kv-row">
                <span>{t.overview.overtimeAccount}</span>
                <span>{formatDecimal(prev.calcClosingBalances.overtimeHours, locale)} h</span>
              </div>
              <div className="kv-row">
                <span>{t.overview.hourlyWage}</span>
                <span>
                  {formatCurrency(prev.calcClosingBalances.decemberHourlyWage, locale, currency)}
                </span>
              </div>
              <div className="kv-row total">
                <span>{t.common.total}</span>
                <span>{formatDecimal(prev.calcClosingBalances.totalHours, locale)} h</span>
              </div>
            </div>

            <div className="summary-box ot">
              <h3>{o.appRecalcLabel}</h3>
              <div className="kv-row">
                <span>{t.overview.vacationAccount}</span>
                <span>{formatDecimal(prev.recalculatedBalances.vacationHours, locale)} h</span>
              </div>
              <div className="kv-row">
                <span>{t.overview.overtimeAccount}</span>
                <span>{formatDecimal(prev.recalculatedBalances.overtimeHours, locale)} h</span>
              </div>
              <div className="kv-row">
                <span>{t.overview.targetHours}</span>
                <span>{prev.nextYearContract.targetHours} h</span>
              </div>
              <div className="kv-row total">
                <span>{t.common.total}</span>
                <span>{formatDecimal(prev.recalculatedBalances.totalHours, locale)} h</span>
              </div>
            </div>
          </div>

          {/* Warnings / Sanitization log */}
          {prev.warnings.length > 0 && (
            <div className="alert alert-warning">
              <strong>{o.warningsTitle}</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {prev.warnings.map((w, idx) => (
                  <li key={idx}>{formatWarning(w)}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Import Mode selection */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
              <input
                type="radio"
                name="odsMode"
                checked={mode === 'full_year'}
                onChange={() => setMode('full_year')}
              />
              <span>
                <strong>{o.modeFullYear.replace('{year}', String(prev.year))}</strong>
                <div className="field-hint">{o.modeFullYearHint}</div>
              </span>
            </label>

            {mode === 'full_year' && (
              <div style={{ paddingLeft: 26, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={lockMonths}
                    onChange={(e) => setLockMonths(e.target.checked)}
                  />
                  <span>{o.lockMonthsLabel}</span>
                </label>

                <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={pinClosing}
                    onChange={(e) => setPinClosing(e.target.checked)}
                  />
                  <span>
                    <strong>
                      {o.pinClosingLabel
                        .replace('{total}', formatDecimal(prev.calcClosingBalances.totalHours, locale))
                        .replace('{nextYear}', String(prev.year + 1))}
                    </strong>
                    <div className="field-hint">{o.pinClosingHint}</div>
                  </span>
                </label>
              </div>
            )}

            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
              <input
                type="radio"
                name="odsMode"
                checked={mode === 'opening_next_year'}
                onChange={() => setMode('opening_next_year')}
              />
              <span>
                <strong>{o.modeNextYear.replace('{nextYear}', String(prev.year + 1))}</strong>
                <div className="field-hint">
                  {o.modeNextYearHint.replace('{nextYear}', String(prev.year + 1))}
                </div>
              </span>
            </label>
          </div>

          {wageGroups.length > 0 && (
            <div
              className="card"
              style={{ background: '#ffffff', marginBottom: 14, padding: 12 }}
            >
              <div className="form-grid" style={{ alignItems: 'end' }}>
                <div className="field">
                  <label>{o.wageGroupSwitchLabel}</label>
                  <select
                    value={wageGroupId === null ? '' : String(wageGroupId)}
                    onChange={(e) =>
                      setWageGroupId(e.target.value === '' ? null : Number(e.target.value))
                    }
                  >
                    <option value="">{o.wageGroupKeepCalc}</option>
                    {wageGroups.map((wg) => (
                      <option key={wg.id} value={wg.id}>
                        {wg.name}
                      </option>
                    ))}
                  </select>
                </div>
                {wageGroupId !== null && (
                  <div className="field">
                    <label>{o.wageGroupEffectiveFromLabel}</label>
                    <input
                      required
                      pattern="\d{4}-\d{2}"
                      placeholder="2026-11"
                      style={{ width: 120 }}
                      value={wageGroupEffectiveFrom}
                      onChange={(e) => setWageGroupEffectiveFrom(e.target.value)}
                    />
                  </div>
                )}
              </div>
              <div className="field-hint" style={{ marginTop: 6 }}>
                {o.wageGroupSwitchHint}
              </div>
            </div>
          )}

          <div className="toolbar-group">
            <button type="submit" className="btn btn-primary" disabled={importing}>
              {importing ? o.importing : o.confirmImport}
            </button>
            <button type="button" className="btn" onClick={onClose} disabled={importing}>
              {t.common.cancel}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
