import { useCallback, useEffect, useState } from 'react';
import type { Locale } from '@stukoapp/core';
import { formatCurrency, getTranslations } from '@stukoapp/i18n';
import { api, ApiError, type WageGroupItem, type WageGroupRateItem } from '../api.js';
import { getUiStrings } from '../uiText.js';
import type { DirtyController } from './UnsavedChangesModal.js';

interface WageGroupsBlockProps {
  wageGroups: WageGroupItem[];
  currency: string;
  locale: Locale;
  isAdmin: boolean;
  onChanged: () => Promise<void>;
  onDirtyStateChange: (controller: DirtyController) => void;
}

export function WageGroupsBlock({
  wageGroups,
  currency,
  locale,
  isAdmin,
  onChanged,
  onDirtyStateChange,
}: WageGroupsBlockProps) {
  const t = getTranslations(locale);
  const ui = getUiStrings(locale);
  const wg = ui.wageGroups;

  const [expanded, setExpanded] = useState(false);
  const [editingId, setEditingId] = useState<number | 'new' | null>(null);
  const [name, setName] = useState('');
  const [rates, setRates] = useState<WageGroupRateItem[]>([]);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const currentYear = new Date().getFullYear();

  const startCreate = () => {
    setEditingId('new');
    setName('');
    setRates([{ effectiveFrom: `${currentYear}-01`, hourlyWage: 14.0 }]);
    setDirty(true);
    setError(null);
    setSavedNotice(false);
  };

  const startEdit = (group: WageGroupItem) => {
    setEditingId(group.id);
    setName(group.name);
    setRates(group.rates.map((r) => ({ effectiveFrom: r.effectiveFrom, hourlyWage: r.hourlyWage })));
    setDirty(false);
    setError(null);
    setSavedNotice(false);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDirty(false);
    setError(null);
  };

  const saveCurrent = useCallback(
    async (confirmRetroactive = false): Promise<boolean> => {
      if (editingId === null) return true;
      setError(null);
      try {
        if (editingId === 'new') {
          await api.createWageGroup({ name, rates });
        } else {
          await api.updateWageGroup(editingId, { name, rates, confirmRetroactive });
        }
        setEditingId(null);
        setDirty(false);
        setSavedNotice(true);
        await onChanged();
        setTimeout(() => setSavedNotice(false), 2500);
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.code === 'LOCKED_MONTHS_AFFECTED') {
          const confirmed = window.confirm(
            wg.retroactiveConfirm.replace('{count}', String(err.affectedCount ?? 1)),
          );
          if (confirmed) {
            return saveCurrent(true);
          }
          return false;
        }
        setError(err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [editingId, name, rates, onChanged, wg.retroactiveConfirm],
  );

  useEffect(() => {
    onDirtyStateChange({
      dirty: dirty && editingId !== null && isAdmin,
      save: () => saveCurrent(false),
    });
  }, [dirty, editingId, isAdmin, saveCurrent, onDirtyStateChange]);

  useEffect(() => {
    return () => onDirtyStateChange({ dirty: false, save: async () => true });
  }, [onDirtyStateChange]);

  const handleDelete = async (group: WageGroupItem) => {
    if (!window.confirm(wg.deleteConfirm.replace('{name}', group.name))) return;
    setError(null);
    try {
      await api.deleteWageGroup(group.id);
      if (editingId === group.id) cancelEdit();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const summaryNames = wageGroups.map((g) => g.name).join(', ');

  return (
    <div className="card no-print">
      <div className="toolbar" style={{ marginBottom: expanded ? 12 : 0 }}>
        <div>
          <h3 style={{ margin: 0 }}>
            {wg.title}{' '}
            <span className="badge badge-ok" style={{ marginLeft: 6 }}>
              {wageGroups.length}
            </span>
          </h3>
          <div className="field-hint">
            {expanded ? wg.subtitle : summaryNames || wg.subtitle}
          </div>
        </div>
        <div className="toolbar-group">
          {savedNotice && <span className="badge badge-ok">{wg.savedOk}</span>}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? wg.closeButton : wg.openButton}
          </button>
        </div>
      </div>

      {expanded && (
        <div>
          {error && <div className="alert alert-error">{error}</div>}

          {isAdmin && editingId === null && (
            <div style={{ marginBottom: 12 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={startCreate}>
                + {wg.addGroup}
              </button>
            </div>
          )}

          {editingId !== null && isAdmin && (
            <form
              className="card"
              style={{ background: '#f8fafc', marginBottom: 14 }}
              onSubmit={(e) => {
                e.preventDefault();
                void saveCurrent(false);
              }}
            >
              <div className="field" style={{ maxWidth: 320, marginBottom: 12 }}>
                <label>{wg.groupName}</label>
                <input
                  required
                  placeholder={wg.groupNamePlaceholder}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setDirty(true);
                  }}
                />
              </div>

              <div className="field" style={{ marginBottom: 10 }}>
                <label>{wg.ratesTitle}</label>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{ui.employees.effectiveFrom}</th>
                        <th className="num">
                          {t.overview.hourlyWage} ({currency})
                        </th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {rates.map((r, idx) => (
                        <tr key={idx}>
                          <td>
                            <input
                              required
                              placeholder="2026-01"
                              style={{ width: 110 }}
                              value={r.effectiveFrom}
                              onChange={(e) => {
                                setRates((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, effectiveFrom: e.target.value } : item,
                                  ),
                                );
                                setDirty(true);
                              }}
                            />
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              required
                              style={{ width: 105, textAlign: 'right' }}
                              value={r.hourlyWage}
                              onChange={(e) => {
                                setRates((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, hourlyWage: Number(e.target.value) }
                                      : item,
                                  ),
                                );
                                setDirty(true);
                              }}
                            />
                          </td>
                          <td>
                            {rates.length > 1 && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => {
                                  setRates((prev) => prev.filter((_, i) => i !== idx));
                                  setDirty(true);
                                }}
                              >
                                {ui.employees.remove}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="toolbar-group">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const last = rates[rates.length - 1];
                    const nextYear = last ? Number(last.effectiveFrom.slice(0, 4)) + 1 : currentYear;
                    setRates((prev) => [
                      ...prev,
                      {
                        effectiveFrom: `${nextYear}-01`,
                        hourlyWage: last?.hourlyWage ?? 14.0,
                      },
                    ]);
                    setDirty(true);
                  }}
                >
                  {wg.addRateRow}
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  {t.common.save}
                </button>
                <button type="button" className="btn btn-sm" onClick={cancelEdit}>
                  {t.common.cancel}
                </button>
              </div>
            </form>
          )}

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{wg.groupName}</th>
                  <th>{wg.ratesTitle}</th>
                  <th className="center">{t.common.employee}</th>
                  {isAdmin && <th />}
                </tr>
              </thead>
              <tbody>
                {wageGroups.map((group) => (
                  <tr key={group.id}>
                    <td>
                      <strong>{group.name}</strong>
                    </td>
                    <td style={{ whiteSpace: 'normal' }}>
                      {group.rates
                        .map(
                          (r) =>
                            `${r.effectiveFrom}: ${formatCurrency(r.hourlyWage, locale, currency)}`,
                        )
                        .join('  ·  ')}
                    </td>
                    <td className="center">
                      {wg.assignedCount.replace('{count}', String(group.employeeCount))}
                    </td>
                    {isAdmin && (
                      <td>
                        <div className="toolbar-group">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => startEdit(group)}
                          >
                            {wg.editGroup}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={group.employeeCount > 0}
                            title={group.employeeCount > 0 ? wg.inUseHint : undefined}
                            onClick={() => void handleDelete(group)}
                          >
                            {wg.deleteGroup}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
