import { useCallback, useEffect, useState } from 'react';
import {
  formatTimeOfDay,
  parseTimeOfDay,
  type CompanySettings,
  type FederalState,
  type Locale,
} from '@stukoapp/core';
import { getTranslations } from '@stukoapp/i18n';
import {
  api,
  ApiError,
  type AutostartStatus,
  type UpdateApplyResult,
  type UpdateCheckResult,
  type UserInfo,
} from '../api.js';
import { buildTopbarStyle } from '../App.js';
import { getUiStrings } from '../uiText.js';
import type { DirtyController } from './UnsavedChangesModal.js';

interface SettingsViewProps {
  settings: CompanySettings;
  onUpdated: (
    s: CompanySettings,
    meta?: { aliasUrl?: string; mdnsActive?: boolean },
  ) => void;
  lanUrls: string[];
  aliasUrl: string;
  mdnsActive: boolean;
  appVersion: string;
  currentUser: UserInfo;
  locale: Locale;
  onDirtyStateChange: (controller: DirtyController) => void;
}

const STATES: FederalState[] = [
  'NI',
  'BW',
  'BY',
  'BE',
  'BB',
  'HB',
  'HH',
  'HE',
  'MV',
  'NW',
  'RP',
  'SL',
  'SN',
  'ST',
  'SH',
  'TH',
  'NONE',
];

const MAX_BANNER_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function SettingsView({
  settings,
  onUpdated,
  lanUrls,
  aliasUrl,
  mdnsActive,
  appVersion,
  currentUser,
  locale,
  onDirtyStateChange,
}: SettingsViewProps) {
  const t = getTranslations(locale);
  const ui = getUiStrings(locale);
  const isAdmin = currentUser.role === 'admin';

  const [draft, setDraft] = useState<CompanySettings>(settings);
  const [nightStartText, setNightStartText] = useState(
    formatTimeOfDay(settings.nightWindowStartMinutes),
  );
  const [nightEndText, setNightEndText] = useState(
    formatTimeOfDay(settings.nightWindowEndMinutes),
  );
  const [dirty, setDirty] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Autostart state
  const [autostart, setAutostart] = useState<AutostartStatus | null>(null);
  const [autostartBusy, setAutostartBusy] = useState(false);
  const [autostartErr, setAutostartErr] = useState<string | null>(null);

  // Software update state
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateResult, setUpdateResult] = useState<UpdateApplyResult | null>(null);
  const [updateErr, setUpdateErr] = useState<string | null>(null);

  // Backup restore state
  const [backups, setBackups] = useState<
    Array<{ filename: string; sizeBytes: number; modifiedAt: string }>
  >([]);
  const [retentionBusy, setRetentionBusy] = useState(false);
  const [retentionSaved, setRetentionSaved] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState<string | null>(null);
  const [restoreErr, setRestoreErr] = useState<string | null>(null);

  // Own password change state
  const [curPw, setCurPw] = useState('');
  const [newOwnPw, setNewOwnPw] = useState('');
  const [confirmOwnPw, setConfirmOwnPw] = useState('');
  const [ownPwOk, setOwnPwOk] = useState(false);
  const [ownPwErr, setOwnPwErr] = useState<string | null>(null);

  // User management
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [userError, setUserError] = useState<string | null>(null);
  const [userSavedOk, setUserSavedOk] = useState(false);
  const [editingUser, setEditingUser] = useState<UserInfo | null>(null);
  const [editDisplay, setEditDisplay] = useState('');
  const [editRole, setEditRole] = useState<'admin' | 'viewer'>('viewer');
  const [editPass, setEditPass] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newDisplay, setNewDisplay] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'viewer'>('viewer');

  useEffect(() => {
    setDraft(settings);
    setNightStartText(formatTimeOfDay(settings.nightWindowStartMinutes));
    setNightEndText(formatTimeOfDay(settings.nightWindowEndMinutes));
    setDirty(false);
  }, [settings]);

  useEffect(() => {
    if (!isAdmin) return;
    api.listUsers().then((r) => setUsers(r.users));
    api.listBackups().then((r) => setBackups(r.backups));
    api.getAutostartStatus().then(setAutostart).catch(() => setAutostart(null));
  }, [isAdmin]);

  const handleToggleAutostart = async (nextEnabled: boolean) => {
    setAutostartBusy(true);
    setAutostartErr(null);
    try {
      const updated = await api.setAutostartEnabled(nextEnabled);
      setAutostart(updated);
    } catch (err) {
      setAutostartErr(err instanceof Error ? err.message : String(err));
    } finally {
      setAutostartBusy(false);
    }
  };

  const handleCheckUpdate = async () => {
    setUpdateChecking(true);
    setUpdateErr(null);
    setUpdateResult(null);
    try {
      const res = await api.checkUpdate();
      setUpdateInfo(res);
    } catch {
      setUpdateErr(ui.settings.updateCheckFailed);
    } finally {
      setUpdateChecking(false);
    }
  };

  const handleApplyUpdate = async () => {
    if (!updateInfo?.latestVersion) return;
    const confirmed = window.confirm(
      ui.settings.updateInstallConfirm.replace('{latest}', updateInfo.latestVersion),
    );
    if (!confirmed) return;
    setUpdateInstalling(true);
    setUpdateErr(null);
    try {
      const res = await api.applyUpdate();
      setUpdateResult(res);
      const refreshedBackups = await api.listBackups();
      setBackups(refreshedBackups.backups);
    } catch (err) {
      setUpdateErr(err instanceof Error ? err.message : String(err));
    } finally {
      setUpdateInstalling(false);
    }
  };

  const updateDraft = (patch: Partial<CompanySettings>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setSavedOk(false);
  };

  const saveSettingsInternal = useCallback(async (): Promise<boolean> => {
    setError(null);
    const startMin = parseTimeOfDay(nightStartText);
    const endMin = parseTimeOfDay(nightEndText);
    if (startMin === null || endMin === null) {
      setError(t.validation.INVALID_TIME_OF_DAY);
      return false;
    }
    try {
      const res = await api.updateSettings({
        ...draft,
        nightWindowStartMinutes: startMin,
        nightWindowEndMinutes: endMin,
      });
      onUpdated(res.settings, { aliasUrl: res.aliasUrl, mdnsActive: res.mdnsActive });
      setDirty(false);
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    }
  }, [draft, nightStartText, nightEndText, onUpdated, t.validation.INVALID_TIME_OF_DAY]);

  useEffect(() => {
    onDirtyStateChange({ dirty: dirty && isAdmin, save: saveSettingsInternal });
  }, [dirty, isAdmin, saveSettingsInternal, onDirtyStateChange]);

  useEffect(() => {
    return () => onDirtyStateChange({ dirty: false, save: async () => true });
  }, [onDirtyStateChange]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettingsInternal();
  };

  const handleBannerUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ALLOWED_MIME.has(file.type) || file.size > MAX_BANNER_BYTES) {
      setError(ui.settings.invalidBannerFile);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setError(null);
        updateDraft({ headerBannerDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRestoreLocal = async (filename: string) => {
    if (!window.confirm(ui.settings.restoreConfirm.replace('{name}', filename))) return;
    setRestoreBusy(true);
    setRestoreErr(null);
    setRestoreMsg(null);
    try {
      await api.restoreBackup({ filename });
      setRestoreMsg(ui.settings.restoreSuccess);
      setTimeout(() => window.location.reload(), 1000);
    } catch {
      setRestoreErr(ui.settings.restoreInvalidFile);
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleRestoreUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!window.confirm(ui.settings.restoreConfirm.replace('{name}', file.name))) return;
    setRestoreBusy(true);
    setRestoreErr(null);
    setRestoreMsg(null);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        if (!base64) throw new Error('EMPTY_FILE');
        await api.restoreBackup({ fileBase64: base64 });
        setRestoreMsg(ui.settings.restoreSuccess);
        setTimeout(() => window.location.reload(), 1000);
      } catch {
        setRestoreErr(ui.settings.restoreInvalidFile);
      } finally {
        setRestoreBusy(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setOwnPwErr(null);
    setOwnPwOk(false);
    if (newOwnPw !== confirmOwnPw) {
      setOwnPwErr(ui.settings.passwordMismatch);
      return;
    }
    try {
      await api.changeOwnPassword(curPw, newOwnPw);
      setCurPw('');
      setNewOwnPw('');
      setConfirmOwnPw('');
      setOwnPwOk(true);
      setTimeout(() => setOwnPwOk(false), 3500);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INVALID_CURRENT_PASSWORD') {
        setOwnPwErr(ui.settings.invalidCurrentPassword);
      } else {
        setOwnPwErr(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const startEditUser = (u: UserInfo) => {
    setEditingUser(u);
    setEditDisplay(u.displayName);
    setEditRole(u.role);
    setEditPass('');
    setUserError(null);
    setUserSavedOk(false);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setUserError(null);
    try {
      await api.updateUser(editingUser.id, {
        displayName: editDisplay,
        role: editRole,
        password: editPass.length > 0 ? editPass : undefined,
      });
      setEditingUser(null);
      setEditPass('');
      setUserSavedOk(true);
      const res = await api.listUsers();
      setUsers(res.users);
      setTimeout(() => setUserSavedOk(false), 3000);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CANNOT_DEMOTE_LAST_ADMIN') {
        setUserError(ui.settings.cannotDemoteLastAdmin);
      } else {
        setUserError(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError(null);
    try {
      await api.createUser({
        username: newUsername,
        displayName: newDisplay || newUsername,
        role: newRole,
        password: newPass,
      });
      setNewUsername('');
      setNewDisplay('');
      setNewPass('');
      const res = await api.listUsers();
      setUsers(res.users);
    } catch (err) {
      setUserError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteUser = async (u: UserInfo) => {
    const confirmed = window.confirm(
      ui.settings.deleteUserConfirm.replace('{username}', u.username),
    );
    if (!confirmed) return;
    setUserError(null);
    try {
      await api.deleteUser(u.id);
      const res = await api.listUsers();
      setUsers(res.users);
    } catch (err) {
      setUserError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div>
      <form className="card" onSubmit={handleSaveSettings}>
        <div className="toolbar" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{t.settings.title}</h2>
          {dirty && <span className="badge badge-warn">{ui.timesheet.unsavedChanges}</span>}
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        {savedOk && <div className="alert alert-success">{ui.settings.savedOk}</div>}

        <div className="form-grid">
          <div className="field">
            <label>{t.settings.companyName}</label>
            <input
              disabled={!isAdmin}
              value={draft.companyName}
              onChange={(e) => updateDraft({ companyName: e.target.value })}
            />
          </div>
          <div className="field">
            <label>{t.settings.language}</label>
            <select
              disabled={!isAdmin}
              value={draft.defaultLocale}
              onChange={(e) =>
                updateDraft({ defaultLocale: e.target.value === 'en' ? 'en' : 'de' })
              }
            >
              <option value="de">Deutsch (DE)</option>
              <option value="en">English (EN)</option>
            </select>
          </div>
          <div className="field">
            <label>{t.settings.federalState}</label>
            <select
              disabled={!isAdmin}
              value={draft.federalState}
              onChange={(e) =>
                updateDraft({ federalState: e.target.value as FederalState })
              }
            >
              {STATES.map((st) => (
                <option key={st} value={st}>
                  {t.federalStates[st]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>{t.settings.nightBonusPercent}</label>
            <input
              type="number"
              step="0.5"
              disabled={!isAdmin}
              value={draft.nightBonusPercent}
              onChange={(e) => updateDraft({ nightBonusPercent: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>{t.settings.nightWindowStart}</label>
            <input
              disabled={!isAdmin}
              value={nightStartText}
              placeholder="22:00"
              onChange={(e) => {
                setNightStartText(e.target.value);
                setDirty(true);
              }}
            />
          </div>
          <div className="field">
            <label>{t.settings.nightWindowEnd}</label>
            <input
              disabled={!isAdmin}
              value={nightEndText}
              placeholder="06:00"
              onChange={(e) => {
                setNightEndText(e.target.value);
                setDirty(true);
              }}
            />
          </div>
          <div className="field">
            <label>{t.settings.holidayBonusPercent}</label>
            <input
              type="number"
              step="1"
              disabled={!isAdmin}
              value={draft.holidayBonusPercent}
              onChange={(e) => updateDraft({ holidayBonusPercent: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>{ui.settings.networkAliasLabel}</label>
            <input
              disabled={!isAdmin}
              value={draft.networkAlias ?? ''}
              placeholder={ui.settings.networkAliasPlaceholder}
              onChange={(e) => updateDraft({ networkAlias: e.target.value })}
            />
            <span className="field-hint">{ui.settings.networkAliasHint}</span>
          </div>
        </div>

        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={Boolean(draft.autoHolidayHoursEnabled)}
              onChange={(e) => updateDraft({ autoHolidayHoursEnabled: e.target.checked })}
            />
            <span>
              <strong>{ui.settings.autoHolidayHoursLabel}</strong>
              <div className="field-hint">{ui.settings.autoHolidayHoursHint}</div>
            </span>
          </label>

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={draft.aprilVacationRolloverEnabled}
              onChange={(e) => updateDraft({ aprilVacationRolloverEnabled: e.target.checked })}
            />
            <span>
              <strong>{t.settings.aprilVacationRollover}</strong>
              <div className="field-hint">{t.settings.aprilVacationRolloverHint}</div>
            </span>
          </label>

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={draft.overtimeWageAdjustmentEnabled}
              onChange={(e) => updateDraft({ overtimeWageAdjustmentEnabled: e.target.checked })}
            />
            <span>
              <strong>{t.settings.overtimeWageAdjustment}</strong>
              <div className="alert alert-warning" style={{ marginTop: 6, marginBottom: 0 }}>
                {t.settings.overtimeWageAdjustmentWarning}
              </div>
            </span>
          </label>
        </div>

        {/* Company Branding / Custom Topbar Banner */}
        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '20px 0 16px' }} />
        <h3>{ui.settings.brandingTitle}</h3>
        <p className="field-hint" style={{ marginTop: 0 }}>
          {ui.settings.brandingHint}
        </p>

        <div className="form-grid" style={{ alignItems: 'start' }}>
          <div className="field">
            <label>{ui.settings.headerColor}</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="color"
                disabled={!isAdmin}
                value={draft.headerBgColor || '#182334'}
                onChange={(e) => updateDraft({ headerBgColor: e.target.value })}
                style={{ width: 52, height: 36, padding: 2 }}
              />
              <code>{draft.headerBgColor || '#182334'}</code>
            </div>
          </div>

          <div className="field">
            <label>{ui.settings.bannerImage}</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={!isAdmin}
                onChange={handleBannerUpload}
              />
              {isAdmin && draft.headerBannerDataUrl && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => updateDraft({ headerBannerDataUrl: '' })}
                >
                  {ui.settings.removeBanner}
                </button>
              )}
            </div>
            <span className="field-hint">{ui.settings.bannerImageHint}</span>
          </div>
        </div>

        <div style={{ marginTop: 12 }}>
          <span className="field-hint">{ui.settings.previewLabel}:</span>
          <div
            className="topbar topbar-preview"
            style={buildTopbarStyle(draft.headerBgColor, draft.headerBannerDataUrl)}
          >
            <div className="topbar-brand">
              <span>{t.app.name}</span>
              <span className="topbar-company">{draft.companyName || 'Muster GmbH'}</span>
            </div>
            <span style={{ fontSize: 12.5, opacity: 0.9 }}>
              {ui.nav.timesheet} · {ui.nav.payroll} · {ui.nav.overview}
            </span>
          </div>
        </div>

        {isAdmin && (
          <div style={{ marginTop: 18 }}>
            <button type="submit" className="btn btn-primary">
              {t.common.save}
            </button>
          </div>
        )}
      </form>

      {/* Server, LAN URLs & 1-Click Backup Card */}
      <div className="card">
        <h2>{ui.settings.serverCardTitle}</h2>
        <p className="field-hint" style={{ marginTop: 0 }}>
          {ui.settings.serverCardHint}
        </p>
        {aliasUrl && (
          <div className="kv-row">
            <span>
              <strong>{ui.settings.aliasUrlLabel}</strong>{' '}
              {mdnsActive && (
                <span className="badge badge-ok" style={{ marginLeft: 6 }}>
                  {ui.settings.mdnsActiveBadge}
                </span>
              )}
            </span>
            <code>
              <strong>{aliasUrl}</strong>
            </code>
          </div>
        )}
        <div className="kv-row">
          <span>{ui.settings.localUrl}</span>
          <code>{window.location.origin}</code>
        </div>
        <div className="kv-row">
          <span>{ui.settings.lanUrls}</span>
          <div>
            {lanUrls.length > 0 ? (
              lanUrls.map((u) => (
                <div key={u}>
                  <code>{u}</code>
                </div>
              ))
            ) : (
              <code>{window.location.origin}</code>
            )}
          </div>
        </div>

        {/* Autostart with Server / PC Boot */}
        {isAdmin && autostart && (
          <div style={{ marginTop: 16 }}>
            <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '0 0 14px' }} />
            {autostartErr && <div className="alert alert-error">{autostartErr}</div>}
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
                cursor: autostart.supported ? 'pointer' : 'default',
              }}
            >
              <input
                type="checkbox"
                checked={autostart.enabled}
                disabled={!autostart.supported || autostartBusy}
                onChange={(e) => void handleToggleAutostart(e.target.checked)}
              />
              <span>
                <strong>{ui.settings.autostartLabel}</strong>{' '}
                <span
                  className={`badge ${autostart.enabled ? 'badge-ok' : 'badge-warn'}`}
                  style={{ marginLeft: 6 }}
                >
                  {autostart.enabled
                    ? ui.settings.autostartActiveBadge
                    : ui.settings.autostartInactiveBadge}
                </span>
                <div className="field-hint" style={{ marginTop: 3 }}>
                  {autostart.mode === 'windows-startup'
                    ? ui.settings.autostartHintWindows
                    : autostart.mode === 'linux-systemd-user'
                      ? ui.settings.autostartHintLinux
                      : autostart.mode === 'macos-launchagent'
                        ? ui.settings.autostartHintMac
                        : ui.settings.autostartHintDocker}
                </div>
                {autostart.enabled && autostart.targetPath && (
                  <div className="field-hint" style={{ marginTop: 2 }}>
                    {ui.settings.autostartPathLabel}: <code>{autostart.targetPath}</code>
                  </div>
                )}
              </span>
            </label>
          </div>
        )}

        {/* Software Update via GitHub */}
        {isAdmin && (
          <div style={{ marginTop: 16 }}>
            <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '0 0 14px' }} />
            <div className="toolbar" style={{ marginBottom: 8 }}>
              <div>
                <h3 style={{ margin: 0 }}>{ui.settings.updateTitle}</h3>
                <div className="field-hint">
                  {ui.settings.updateInstalledLabel}: <strong>v{appVersion}</strong>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={updateChecking || updateInstalling}
                onClick={() => void handleCheckUpdate()}
              >
                {updateChecking ? ui.settings.updateChecking : ui.settings.updateCheckBtn}
              </button>
            </div>

            {updateErr && <div className="alert alert-error">{updateErr}</div>}

            {updateResult && (
              <div className="alert alert-success">
                {ui.settings.updateInstalledSuccess.replace('{version}', updateResult.updatedTo)}
                {updateResult.preUpdateBackup && (
                  <div className="field-hint" style={{ marginTop: 4 }}>
                    Backup: <code>{updateResult.preUpdateBackup}</code>
                  </div>
                )}
              </div>
            )}

            {updateInfo && !updateResult && (
              updateInfo.updateAvailable && updateInfo.latestVersion ? (
                <div className="alert alert-info">
                  <div style={{ marginBottom: 8 }}>
                    <strong>
                      {ui.settings.updateAvailable
                        .replace('{latest}', updateInfo.latestVersion)
                        .replace('{current}', updateInfo.currentVersion)}
                    </strong>
                    {updateInfo.releaseUrl && (
                      <>
                        {' · '}
                        <a href={updateInfo.releaseUrl} target="_blank" rel="noreferrer">
                          {ui.settings.updateViewRelease}
                        </a>
                      </>
                    )}
                  </div>
                  {updateInfo.canAutoUpdate ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={updateInstalling}
                      onClick={() => void handleApplyUpdate()}
                    >
                      {updateInstalling
                        ? ui.settings.updateInstalling
                        : ui.settings.updateInstallBtn}
                    </button>
                  ) : (
                    <div className="field-hint">
                      {updateInfo.installKind === 'git'
                        ? ui.settings.updateGitHint
                        : ui.settings.updateDockerHint}
                    </div>
                  )}
                </div>
              ) : (
                <div className="alert alert-success">
                  {ui.settings.updateUpToDate.replace('{version}', updateInfo.currentVersion)}
                </div>
              )
            )}
          </div>
        )}
        {isAdmin && (
          <div style={{ marginTop: 14 }}>
            <div className="form-grid" style={{ alignItems: 'end' }}>
              <div className="field">
                <a
                  className="btn btn-primary"
                  href="/api/backup/download"
                  onClick={() => {
                    const now = new Date();
                    const key = `stukoapp_friday_backup_seen_${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                    localStorage.setItem(key, '1');
                  }}
                >
                  {ui.settings.downloadBackup}
                </a>
                <span className="field-hint">{ui.settings.backupHint}</span>
              </div>
              <div className="field">
                <label>{ui.settings.backupRetentionLabel}</label>
                <select
                  disabled={retentionBusy}
                  value={String(draft.backupRetentionDays ?? 28)}
                  onChange={async (e) => {
                    const days = Number(e.target.value) || 28;
                    setRetentionBusy(true);
                    setRetentionSaved(false);
                    try {
                      const res = await api.updateSettings({
                        ...settings,
                        backupRetentionDays: days,
                      });
                      setDraft((prev) => ({
                        ...prev,
                        backupRetentionDays: res.settings.backupRetentionDays,
                      }));
                      onUpdated(res.settings, {
                        aliasUrl: res.aliasUrl,
                        mdnsActive: res.mdnsActive,
                      });
                      const bRes = await api.listBackups();
                      setBackups(bRes.backups);
                      setRetentionSaved(true);
                      setTimeout(() => setRetentionSaved(false), 2500);
                    } finally {
                      setRetentionBusy(false);
                    }
                  }}
                >
                  <option value="7">{ui.settings.backupRetention7}</option>
                  <option value="14">{ui.settings.backupRetention14}</option>
                  <option value="28">{ui.settings.backupRetention28}</option>
                  <option value="60">{ui.settings.backupRetention60}</option>
                  <option value="90">{ui.settings.backupRetention90}</option>
                  <option value="180">{ui.settings.backupRetention180}</option>
                  <option value="365">{ui.settings.backupRetention365}</option>
                </select>
                <span className="field-hint">
                  {retentionSaved ? ui.settings.backupRetentionSaved : ui.settings.backupRetentionHint}
                </span>
              </div>
            </div>

            <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '18px 0 14px' }} />
            <h3>{ui.settings.restoreTitle}</h3>
            {restoreErr && <div className="alert alert-error">{restoreErr}</div>}
            {restoreMsg && <div className="alert alert-success">{restoreMsg}</div>}

            <div className="field" style={{ marginBottom: 14 }}>
              <label>{ui.settings.restoreUploadLabel}</label>
              <input
                type="file"
                accept=".db,application/x-sqlite3,application/octet-stream"
                disabled={restoreBusy}
                onChange={handleRestoreUpload}
              />
              <span className="field-hint">{ui.settings.restoreUploadHint}</span>
            </div>

            <div className="field">
              <label>
                {ui.settings.restoreLocalTitle}{' '}
                {backups.length > 4 && (
                  <span className="field-hint" style={{ fontWeight: 400 }}>
                    {ui.settings.restoreScrollHint.replace('{count}', String(backups.length))}
                  </span>
                )}
              </label>
              {backups.length === 0 ? (
                <span className="field-hint">{ui.settings.restoreNoLocal}</span>
              ) : (
                <div
                  className="table-wrap"
                  style={{
                    marginTop: 4,
                    maxHeight: 192,
                    overflowY: 'auto',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                  }}
                >
                  <table className="data-table">
                    <tbody>
                      {backups.map((b) => (
                        <tr key={b.filename}>
                          <td>
                            <code>{b.filename}</code>
                          </td>
                          <td className="num">{Math.max(1, Math.round(b.sizeBytes / 1024))} KB</td>
                          <td>
                            {new Date(b.modifiedAt).toLocaleString(
                              locale === 'de' ? 'de-DE' : 'en-US',
                            )}
                          </td>
                          <td className="num">
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={restoreBusy}
                              onClick={() => handleRestoreLocal(b.filename)}
                            >
                              {ui.settings.restoreButton}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Own Password Change (for every logged-in user) */}
      <form className="card" onSubmit={handleChangeOwnPassword}>
        <h2>{ui.settings.ownPasswordTitle}</h2>
        {ownPwErr && <div className="alert alert-error">{ownPwErr}</div>}
        {ownPwOk && <div className="alert alert-success">{ui.settings.passwordChangedOk}</div>}
        <div className="form-grid" style={{ alignItems: 'end' }}>
          <div className="field">
            <label>{ui.settings.currentPassword}</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
            />
          </div>
          <div className="field">
            <label>{ui.settings.newPassword}</label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={newOwnPw}
              onChange={(e) => setNewOwnPw(e.target.value)}
            />
          </div>
          <div className="field">
            <label>{ui.settings.confirmPassword}</label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmOwnPw}
              onChange={(e) => setConfirmOwnPw(e.target.value)}
            />
          </div>
          <div className="field">
            <button type="submit" className="btn btn-primary">
              {ui.settings.changePasswordBtn}
            </button>
          </div>
        </div>
      </form>

      {/* User Management */}
      {isAdmin && (
        <div className="card">
          <h2>{ui.settings.usersTitle}</h2>
          {userError && <div className="alert alert-error">{userError}</div>}
          {userSavedOk && <div className="alert alert-success">{ui.settings.userUpdatedOk}</div>}

          {editingUser && (
            <form
              onSubmit={handleSaveEditUser}
              className="card"
              style={{ background: '#f8fafc', marginBottom: 14 }}
            >
              <h3>
                {ui.settings.editUserTitle}: <code>{editingUser.username}</code>
              </h3>
              <div className="form-grid" style={{ alignItems: 'end' }}>
                <div className="field">
                  <label>{ui.setup.displayName}</label>
                  <input
                    required
                    value={editDisplay}
                    onChange={(e) => setEditDisplay(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Rolle / Role</label>
                  <select
                    value={editRole}
                    onChange={(e) =>
                      setEditRole(e.target.value === 'admin' ? 'admin' : 'viewer')
                    }
                  >
                    <option value="admin">{ui.settings.roleAdmin}</option>
                    <option value="viewer">{ui.settings.roleViewer}</option>
                  </select>
                </div>
                <div className="field">
                  <label>{ui.settings.newPasswordOptional}</label>
                  <input
                    type="password"
                    minLength={6}
                    autoComplete="new-password"
                    value={editPass}
                    onChange={(e) => setEditPass(e.target.value)}
                  />
                </div>
              </div>
              <div className="toolbar-group" style={{ marginTop: 12 }}>
                <button type="submit" className="btn btn-primary btn-sm">
                  {t.common.save}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setEditingUser(null)}
                >
                  {t.common.cancel}
                </button>
              </div>
            </form>
          )}

          <div className="table-wrap" style={{ marginBottom: 14 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{ui.login.username}</th>
                  <th>{ui.setup.displayName}</th>
                  <th>Rolle / Role</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.username}</td>
                    <td>{u.displayName}</td>
                    <td>{u.role === 'admin' ? ui.settings.roleAdmin : ui.settings.roleViewer}</td>
                    <td>
                      <div className="toolbar-group">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => startEditUser(u)}
                        >
                          {ui.settings.editUser}
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => handleDeleteUser(u)}
                          >
                            {ui.settings.deleteUser}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleCreateUser} className="form-grid" style={{ alignItems: 'end' }}>
            <div className="field">
              <label>{ui.login.username}</label>
              <input
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
              />
            </div>
            <div className="field">
              <label>{ui.setup.displayName}</label>
              <input value={newDisplay} onChange={(e) => setNewDisplay(e.target.value)} />
            </div>
            <div className="field">
              <label>{ui.setup.password}</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Rolle / Role</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value === 'admin' ? 'admin' : 'viewer')}
              >
                <option value="viewer">{ui.settings.roleViewer}</option>
                <option value="admin">{ui.settings.roleAdmin}</option>
              </select>
            </div>
            <div className="field">
              <button type="submit" className="btn btn-primary">
                + {ui.settings.addUser}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
