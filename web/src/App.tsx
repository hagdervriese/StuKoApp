import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  DEFAULT_COMPANY_SETTINGS,
  type CompanySettings,
  type FederalState,
  type Locale,
} from '@stukoapp/core';
import { getTranslations } from '@stukoapp/i18n';
import { api, type AppStatus, type EmployeeItem, type WageGroupItem } from './api.js';
import { AnnualOverviewView } from './components/AnnualOverviewView.js';
import { EmployeesView } from './components/EmployeesView.js';
import { PayrollView } from './components/PayrollView.js';
import { SettingsView } from './components/SettingsView.js';
import { TimesheetView } from './components/TimesheetView.js';
import {
  UnsavedChangesModal,
  type DirtyController,
} from './components/UnsavedChangesModal.js';
import { getUiStrings } from './uiText.js';

type Tab = 'timesheet' | 'payroll' | 'overview' | 'employees' | 'settings';

function getInitialLocale(): Locale {
  const saved = localStorage.getItem('stukoapp_locale');
  if (saved === 'en' || saved === 'de') return saved;
  return navigator.language.toLowerCase().startsWith('en') ? 'en' : 'de';
}

export function buildTopbarStyle(bgColor?: string, bannerDataUrl?: string): CSSProperties {
  const color = bgColor || '#182334';
  if (bannerDataUrl && bannerDataUrl.trim().length > 0) {
    return {
      backgroundColor: color,
      backgroundImage: `linear-gradient(rgba(15, 23, 38, 0.58), rgba(15, 23, 38, 0.58)), url("${bannerDataUrl}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  return { backgroundColor: color };
}

function getLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function App() {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [settings, setSettings] = useState<CompanySettings>(DEFAULT_COMPANY_SETTINGS);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [wageGroups, setWageGroups] = useState<WageGroupItem[]>([]);
  const [tab, setTab] = useState<Tab>('employees');
  const [selectedEmpId, setSelectedEmpId] = useState<number | null>(null);
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [month, setMonth] = useState<number>(new Date().getMonth() + 1);

  // Global unsaved-changes guard
  const dirtyRef = useRef<DirtyController>({ dirty: false, save: async () => true });
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [modalSaving, setModalSaving] = useState(false);
  const [fridayBackupModalOpen, setFridayBackupModalOpen] = useState(false);

  const registerDirty = useCallback((controller: DirtyController) => {
    dirtyRef.current = controller;
    setHasUnsavedChanges(controller.dirty);
  }, []);

  const guardNavigation = useCallback((action: () => void) => {
    if (!dirtyRef.current.dirty) {
      action();
      return;
    }
    setPendingAction(() => action);
  }, []);

  // Browser tab close / F5 guard whenever any view has unsaved changes
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);

  const handleModalSaveAndLeave = async () => {
    if (!pendingAction) return;
    setModalSaving(true);
    try {
      const ok = await dirtyRef.current.save();
      const next = pendingAction;
      setPendingAction(null);
      if (ok) {
        dirtyRef.current = { dirty: false, save: async () => true };
        setHasUnsavedChanges(false);
        next();
      }
    } finally {
      setModalSaving(false);
    }
  };

  const handleModalDiscard = () => {
    const next = pendingAction;
    setPendingAction(null);
    dirtyRef.current = { dirty: false, save: async () => true };
    setHasUnsavedChanges(false);
    if (next) next();
  };

  // Setup & Login form states
  const [companyName, setCompanyName] = useState('Muster Taxi GmbH');
  const [federalState, setFederalState] = useState<FederalState>('NI');
  const [username, setUsername] = useState('admin');
  const [displayName, setDisplayName] = useState('Büro');
  const [password, setPassword] = useState('');
  const [seedDemo, setSeedDemo] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    localStorage.setItem('stukoapp_locale', next);
  };

  const t = getTranslations(locale);
  const ui = getUiStrings(locale);

  const loadAuthenticatedData = useCallback(async () => {
    const [settingsRes, empRes, wgRes] = await Promise.all([
      api.getSettings(),
      api.listEmployees(),
      api.listWageGroups(),
    ]);
    setSettings(settingsRes.settings);
    setEmployees(empRes.employees);
    setWageGroups(wgRes.wageGroups);
    setSelectedEmpId((prev) =>
      prev !== null && empRes.employees.some((e) => e.id === prev)
        ? prev
        : (empRes.employees[0]?.id ?? null),
    );
  }, []);

  const refreshStatus = useCallback(async () => {
    const st = await api.getStatus();
    setStatus(st);
    if (!localStorage.getItem('stukoapp_locale')) {
      setLocaleState(st.defaultLocale);
    }
    if (st.user) {
      await loadAuthenticatedData();
    }
  }, [loadAuthenticatedData]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  // Friday morning reminder after first admin login to download a manual backup
  useEffect(() => {
    if (!status?.user || status.user.role !== 'admin') return;
    const now = new Date();
    if (now.getDay() !== 5) return; // 5 = Friday
    const key = `stukoapp_friday_backup_seen_${getLocalDateKey()}`;
    if (!localStorage.getItem(key)) {
      setFridayBackupModalOpen(true);
    }
  }, [status?.user]);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      await api.setup({
        companyName,
        defaultLocale: locale,
        federalState,
        username,
        displayName,
        password,
        seedDemo,
        demoYear: year,
      });
      await refreshStatus();
      if (seedDemo) {
        setMonth(1);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      await api.login(username, password);
      setPassword('');
      await refreshStatus();
    } catch {
      setAuthError(ui.login.invalid);
    }
  };

  const handleLogout = () => {
    guardNavigation(() => {
      void (async () => {
        await api.logout();
        setEmployees([]);
        setSelectedEmpId(null);
        await refreshStatus();
      })();
    });
  };

  const switchTab = (nextTab: Tab) => {
    if (nextTab === tab) return;
    guardNavigation(() => {
      dirtyRef.current = { dirty: false, save: async () => true };
      setHasUnsavedChanges(false);
      setTab(nextTab);
    });
  };

  const LangToggle = ({ light }: { light?: boolean }) => (
    <div className={`lang-toggle ${light ? 'light' : ''}`}>
      <button type="button" className={locale === 'de' ? 'active' : ''} onClick={() => setLocale('de')}>
        DE
      </button>
      <button type="button" className={locale === 'en' ? 'active' : ''} onClick={() => setLocale('en')}>
        EN
      </button>
    </div>
  );

  if (!status) {
    return (
      <div className="auth-page">
        <div className="auth-card">Loading StuKoApp…</div>
      </div>
    );
  }

  // First-Run Setup Wizard
  if (status.needsSetup) {
    return (
      <div className="auth-page">
        <form className="auth-card" onSubmit={handleSetup}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0 }}>{ui.setup.title}</h2>
            <LangToggle light />
          </div>
          <p className="field-hint">{ui.setup.subtitle}</p>

          {authError && <div className="alert alert-error">{authError}</div>}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="field">
              <label>{t.settings.companyName}</label>
              <input
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
              />
            </div>
            <div className="field">
              <label>{t.settings.federalState}</label>
              <select
                value={federalState}
                onChange={(e) => setFederalState(e.target.value as FederalState)}
              >
                {Object.entries(t.federalStates).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>{ui.setup.adminUser}</label>
              <input required value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="field">
              <label>{ui.setup.displayName}</label>
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <div className="field">
              <label>{ui.setup.password}</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <span className="field-hint">{ui.setup.passwordHint}</span>
            </div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={seedDemo}
                onChange={(e) => setSeedDemo(e.target.checked)}
              />
              <span>
                <strong>{ui.setup.seedDemo}</strong>
                <div className="field-hint">{ui.setup.seedDemoHint}</div>
              </span>
            </label>
            <button type="submit" className="btn btn-primary" style={{ justifyContent: 'center' }}>
              {ui.setup.submit}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Login Screen
  if (!status.user) {
    return (
      <div className="auth-page">
        <form className="auth-card" onSubmit={handleLogin} style={{ padding: 0, overflow: 'hidden' }}>
          <div
            style={{
              ...buildTopbarStyle(status.headerBgColor, status.headerBannerDataUrl),
              color: '#fff',
              padding: '18px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <h2 style={{ margin: 0 }}>{t.app.name}</h2>
              <div style={{ fontSize: 13, opacity: 0.9 }}>
                {status.companyName || t.app.subtitle}
              </div>
            </div>
            <LangToggle />
          </div>

          <div style={{ padding: '22px 26px 26px' }}>
            <h3 style={{ marginTop: 0 }}>{ui.login.title}</h3>
            {authError && <div className="alert alert-error">{authError}</div>}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label>{ui.login.username}</label>
                <input required value={username} onChange={(e) => setUsername(e.target.value)} />
              </div>
              <div className="field">
                <label>{ui.login.password}</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" style={{ justifyContent: 'center' }}>
                {ui.login.submit}
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  const isAdmin = status.user.role === 'admin';

  return (
    <div>
      <header
        className="topbar no-print"
        style={buildTopbarStyle(settings.headerBgColor, settings.headerBannerDataUrl)}
      >
        <div className="topbar-brand">
          <span>{t.app.name}</span>
          <span className="topbar-company">{settings.companyName}</span>
        </div>

        <nav className="topbar-nav">
          <button
            className={`nav-btn ${tab === 'employees' ? 'active' : ''}`}
            onClick={() => switchTab('employees')}
          >
            {ui.nav.employees}
          </button>
          <button
            className={`nav-btn ${tab === 'timesheet' ? 'active' : ''}`}
            onClick={() => switchTab('timesheet')}
          >
            {ui.nav.timesheet}
          </button>
          <button
            className={`nav-btn ${tab === 'overview' ? 'active' : ''}`}
            onClick={() => switchTab('overview')}
          >
            {ui.nav.overview}
          </button>
          <button
            className={`nav-btn ${tab === 'payroll' ? 'active' : ''}`}
            onClick={() => switchTab('payroll')}
          >
            {ui.nav.payroll}
          </button>
          <button
            className={`nav-btn ${tab === 'settings' ? 'active' : ''}`}
            onClick={() => switchTab('settings')}
          >
            {ui.nav.settings}
          </button>
        </nav>

        <div className="topbar-right">
          <LangToggle />
          <span style={{ fontSize: 12.5, color: '#e2eaf5' }}>{status.user.displayName}</span>
          <button className="nav-btn" onClick={handleLogout}>
            {ui.nav.logout}
          </button>
        </div>
      </header>

      <main className="main-container">
        {tab === 'timesheet' && (
          <TimesheetView
            employees={employees}
            selectedEmployeeId={selectedEmpId}
            onSelectEmployee={setSelectedEmpId}
            year={year}
            month={month}
            onChangeYear={setYear}
            onChangeMonth={setMonth}
            settings={settings}
            locale={locale}
            isAdmin={isAdmin}
            onDirtyStateChange={registerDirty}
            guardNavigation={guardNavigation}
          />
        )}

        {tab === 'payroll' && (
          <PayrollView
            year={year}
            month={month}
            onChangeYear={setYear}
            onChangeMonth={setMonth}
            onOpenEmployeeTimesheet={(empId) => {
              guardNavigation(() => {
                setSelectedEmpId(empId);
                setTab('timesheet');
              });
            }}
            wageGroups={wageGroups}
            onRefreshWageGroups={loadAuthenticatedData}
            currency={settings.currency}
            isAdmin={isAdmin}
            locale={locale}
            onDirtyStateChange={registerDirty}
          />
        )}

        {tab === 'overview' && (
          <AnnualOverviewView
            employees={employees}
            selectedEmployeeId={selectedEmpId}
            onSelectEmployee={setSelectedEmpId}
            year={year}
            onChangeYear={setYear}
            settings={settings}
            locale={locale}
            isAdmin={isAdmin}
            onDirtyStateChange={registerDirty}
            guardNavigation={guardNavigation}
          />
        )}

        {tab === 'employees' && (
          <EmployeesView
            employees={employees}
            wageGroups={wageGroups}
            year={year}
            month={month}
            onChangeYear={setYear}
            onChangeMonth={setMonth}
            onRefresh={loadAuthenticatedData}
            onSelectEmployee={setSelectedEmpId}
            onOpenTimesheet={(empId) => {
              guardNavigation(() => {
                setSelectedEmpId(empId);
                setTab('timesheet');
              });
            }}
            onOpenOverview={(empId) => {
              guardNavigation(() => {
                setSelectedEmpId(empId);
                setTab('overview');
              });
            }}
            currency={settings.currency}
            locale={locale}
            isAdmin={isAdmin}
            onDirtyStateChange={registerDirty}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdated={(s, meta) => {
              setSettings(s);
              if (meta) {
                setStatus((prev) =>
                  prev
                    ? {
                        ...prev,
                        networkAlias: s.networkAlias ?? '',
                        aliasUrl: meta.aliasUrl ?? prev.aliasUrl,
                        mdnsActive: meta.mdnsActive ?? prev.mdnsActive,
                      }
                    : prev,
                );
              }
            }}
            lanUrls={status.lanUrls}
            aliasUrl={status.aliasUrl}
            mdnsActive={status.mdnsActive}
            appVersion={status.version}
            currentUser={status.user}
            locale={locale}
            onDirtyStateChange={registerDirty}
          />
        )}
      </main>

      <UnsavedChangesModal
        open={pendingAction !== null}
        saving={modalSaving}
        locale={locale}
        onSaveAndLeave={handleModalSaveAndLeave}
        onDiscard={handleModalDiscard}
        onStay={() => setPendingAction(null)}
      />

      {fridayBackupModalOpen && (
        <div className="modal-backdrop no-print" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h3>{ui.settings.fridayBackupTitle}</h3>
            <p style={{ margin: '0 0 18px', color: 'var(--muted)' }}>
              {ui.settings.fridayBackupMessage}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  localStorage.setItem(`stukoapp_friday_backup_seen_${getLocalDateKey()}`, '1');
                  setFridayBackupModalOpen(false);
                  window.location.assign('/api/backup/download');
                }}
              >
                {ui.settings.fridayBackupDownloadBtn}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  localStorage.setItem(`stukoapp_friday_backup_seen_${getLocalDateKey()}`, '1');
                  setFridayBackupModalOpen(false);
                }}
              >
                {ui.settings.fridayBackupDismissBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
