import type { Locale } from '@stukoapp/core';

export interface UiStrings {
  nav: {
    timesheet: string;
    payroll: string;
    overview: string;
    employees: string;
    settings: string;
    logout: string;
  };
  setup: {
    title: string;
    subtitle: string;
    adminUser: string;
    displayName: string;
    password: string;
    passwordHint: string;
    seedDemo: string;
    seedDemoHint: string;
    submit: string;
  };
  login: {
    title: string;
    username: string;
    password: string;
    submit: string;
    invalid: string;
  };
  timesheet: {
    selectEmployee: string;
    noEmployees: string;
    lockedBanner: string;
    lockMonth: string;
    unlockMonth: string;
    savedOk: string;
    saveChanges: string;
    printStatement: string;
    unsavedChanges: string;
    applyStandardPayout: string;
    applyFinalSettlement: string;
    finalSettlementActiveLabel: string;
    dailyFactorInfo: string;
    printUnlockedTitle: string;
    printUnlockedMessage: string;
    printUnlockedViewerMessage: string;
    printUnlockedHasErrors: string;
    lockAndPrint: string;
    lockRequiresPayout: string;
  };
  payroll: {
    title: string;
    subtitle: string;
    batchPrint: string;
    noRows: string;
    accountBalance: string;
    locked: string;
    open: string;
    unlockedModalTitle: string;
    unlockedModalMessage: string;
    unlockedModalHint: string;
    unlockedModalClose: string;
  };
  overview: {
    openingSection: string;
    openingAuto: string;
    openingExplicit: string;
    openingDefault: string;
    openingReadOnlyHint: string;
    resetOpeningAuto: string;
    saveOpening: string;
    openingVacation: string;
    openingOvertime: string;
    openingWage: string;
    printOverview: string;
  };
  employees: {
    title: string;
    addEmployee: string;
    editEmployee: string;
    firstName: string;
    lastName: string;
    active: string;
    inactive: string;
    entryDate: string;
    exitDate: string;
    contractsTitle: string;
    effectiveFrom: string;
    addContractRow: string;
    remove: string;
    saveContracts: string;
    openTimesheet: string;
    openOverview: string;
    monthStatus: string;
    progressSummary: string;
    refresh: string;
    importOdsButton: string;
    wageSource: string;
    individualWage: string;
    fromWageGroup: string;
    deleteEmployee: string;
    deleteEmployeeTitle: string;
    deleteEmployeeWarning: string;
    deleteAdminPasswordLabel: string;
    deleteConfirmButton: string;
    deleteInvalidPassword: string;
    dailyHours: string;
    dailyHoursFull: string;
    annualVacationDays: string;
    hoursMismatchWarning: string;
    vacationBelowMinWarning: string;
    vacationAccrualHint: string;
    showInactiveToggle: string;
    exitPositiveBalanceError: string;
    exitNegativeBalanceWarning: string;
    exitNegativeOverrideLabel: string;
    exitNegativeOverrideBtn: string;
  };
  wageGroups: {
    title: string;
    subtitle: string;
    openButton: string;
    closeButton: string;
    addGroup: string;
    editGroup: string;
    groupName: string;
    groupNamePlaceholder: string;
    assignedCount: string;
    ratesTitle: string;
    addRateRow: string;
    deleteGroup: string;
    inUseHint: string;
    retroactiveConfirm: string;
    deleteConfirm: string;
    savedOk: string;
  };
  odsImport: {
    title: string;
    subtitle: string;
    chooseFile: string;
    parsing: string;
    detectedSummary: string;
    calcClosingLabel: string;
    appRecalcLabel: string;
    existingNotice: string;
    attachExisting: string;
    modeFullYear: string;
    modeFullYearHint: string;
    modeNextYear: string;
    modeNextYearHint: string;
    lockMonthsLabel: string;
    pinClosingLabel: string;
    pinClosingHint: string;
    warningsTitle: string;
    warningNegativePause: string;
    warningIncompleteShift: string;
    warningNegativeBonus: string;
    warningBalanceDiff: string;
    confirmImport: string;
    importing: string;
    successMessage: string;
    invalidFile: string;
    wageGroupSwitchLabel: string;
    wageGroupKeepCalc: string;
    wageGroupEffectiveFromLabel: string;
    wageGroupSwitchHint: string;
  };
  settings: {
    savedOk: string;
    autoHolidayHoursLabel: string;
    autoHolidayHoursHint: string;
    serverCardTitle: string;
    serverCardHint: string;
    localUrl: string;
    lanUrls: string;
    networkAliasLabel: string;
    networkAliasPlaceholder: string;
    networkAliasHint: string;
    aliasUrlLabel: string;
    mdnsActiveBadge: string;
    autostartLabel: string;
    autostartHintWindows: string;
    autostartHintLinux: string;
    autostartHintMac: string;
    autostartHintDocker: string;
    autostartActiveBadge: string;
    autostartInactiveBadge: string;
    autostartPathLabel: string;
    updateTitle: string;
    updateInstalledLabel: string;
    updateCheckBtn: string;
    updateChecking: string;
    updateUpToDate: string;
    updateAvailable: string;
    updateInstallBtn: string;
    updateInstalling: string;
    updateInstallConfirm: string;
    updateInstalledSuccess: string;
    updateGitHint: string;
    updateDockerHint: string;
    updateViewRelease: string;
    updateCheckFailed: string;
    downloadBackup: string;
    backupHint: string;
    backupRetentionLabel: string;
    backupRetentionHint: string;
    backupRetentionSaved: string;
    backupRetention7: string;
    backupRetention14: string;
    backupRetention28: string;
    backupRetention60: string;
    backupRetention90: string;
    backupRetention180: string;
    backupRetention365: string;
    restoreTitle: string;
    restoreUploadLabel: string;
    restoreUploadHint: string;
    restoreLocalTitle: string;
    restoreScrollHint: string;
    restoreNoLocal: string;
    fridayBackupTitle: string;
    fridayBackupMessage: string;
    fridayBackupDownloadBtn: string;
    fridayBackupDismissBtn: string;
    restoreButton: string;
    restoreConfirm: string;
    restoreSuccess: string;
    restoreInvalidFile: string;
    usersTitle: string;
    addUser: string;
    editUser: string;
    editUserTitle: string;
    newPasswordOptional: string;
    userUpdatedOk: string;
    ownPasswordTitle: string;
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    changePasswordBtn: string;
    passwordChangedOk: string;
    passwordMismatch: string;
    invalidCurrentPassword: string;
    cannotDemoteLastAdmin: string;
    roleAdmin: string;
    roleViewer: string;
    deleteUser: string;
    deleteUserConfirm: string;
    brandingTitle: string;
    brandingHint: string;
    headerColor: string;
    bannerImage: string;
    bannerImageHint: string;
    removeBanner: string;
    invalidBannerFile: string;
    previewLabel: string;
  };
  unsaved: {
    title: string;
    message: string;
    saveAndLeave: string;
    discard: string;
    stay: string;
  };
}

const DE: UiStrings = {
  nav: {
    timesheet: 'Monatserfassung',
    payroll: 'Lohnbuchhaltung',
    overview: 'Jahresübersicht',
    employees: 'Mitarbeiter',
    settings: 'Einstellungen',
    logout: 'Abmelden',
  },
  setup: {
    title: 'Willkommen bei StuKoApp',
    subtitle: 'Einmalige Ersteinrichtung für Ihren Betrieb (dauert weniger als 1 Minute).',
    adminUser: 'Admin-Benutzername',
    displayName: 'Anzeigename',
    password: 'Passwort (mind. 6 Zeichen)',
    passwordHint: 'Bitte gut aufbewahren – wird für die Anmeldung benötigt.',
    seedDemo: 'Mit anonymisierten Beispieldaten starten (3 Muster-Mitarbeiter)',
    seedDemoHint: 'Ideal zum Ausprobieren. Kann jederzeit geändert oder gelöscht werden.',
    submit: 'Einrichtung abschließen',
  },
  login: {
    title: 'Anmeldung',
    username: 'Benutzername',
    password: 'Passwort',
    submit: 'Anmelden',
    invalid: 'Benutzername oder Passwort ungültig.',
  },
  timesheet: {
    selectEmployee: 'Mitarbeiter wählen',
    noEmployees: 'Noch keine Mitarbeiter angelegt. Bitte zuerst unter „Mitarbeiter“ anlegen.',
    lockedBanner: 'Dieser Monat ist abgeschlossen (schreibgeschützt). Zum Bearbeiten erst entsperren.',
    lockMonth: 'Monat abschließen',
    unlockMonth: 'Entsperren',
    savedOk: 'Gespeichert',
    saveChanges: 'Speichern',
    printStatement: 'Abrechnung drucken (2 Seiten)',
    unsavedChanges: 'Ungespeicherte Änderungen',
    applyStandardPayout: 'Soll übernehmen',
    applyFinalSettlement: 'Konto leeren',
    finalSettlementActiveLabel: 'Schlussabrechnung aktiv (Resturlaub als Urlaubsabgeltung auszahlen)',
    dailyFactorInfo: 'Tagesfaktor Urlaub/Krank',
    printUnlockedTitle: 'Monat noch nicht abgeschlossen',
    printUnlockedMessage:
      'Der Monat {month} {year} ist für {name} noch nicht abgeschlossen. Soll der Monat jetzt gespeichert und abgeschlossen werden, bevor der Druck-Dialog geöffnet wird?',
    printUnlockedViewerMessage:
      'Der Monat {month} {year} ist für {name} noch nicht abgeschlossen. Bitte zuerst durch einen Administrator abschließen lassen.',
    printUnlockedHasErrors:
      'Der Monat enthält noch Eingabefehler und kann erst nach deren Behebung abgeschlossen werden.',
    lockAndPrint: 'Monat abschließen & drucken',
    lockRequiresPayout:
      'Monatsabschluss nicht möglich: Die ausgezahlten Stunden müssen größer als 0 sein.',
  },
  payroll: {
    title: 'Lohnbuchhaltung – Monatsübersicht',
    subtitle: 'Alle aktiven Mitarbeiter im kompakten Format („grüne Kopfzeile“) für die Lohnabrechnung.',
    batchPrint: 'Alle Abrechnungen drucken',
    noRows: 'Keine aktiven Mitarbeiter für diesen Monat gefunden.',
    accountBalance: 'Guthaben ges.',
    locked: 'Abgeschlossen',
    open: 'Offen',
    unlockedModalTitle: 'Export / Druck nicht möglich',
    unlockedModalMessage:
      'Bevor die Lohnliste für {month} {year} gedruckt oder exportiert werden kann, müssen zuerst für alle relevanten Mitarbeiter die Monate abgeschlossen sein. Folgende Mitarbeiter sind noch offen:',
    unlockedModalHint: 'Klicken Sie auf einen Namen, um direkt in die Monatserfassung zu wechseln.',
    unlockedModalClose: 'Schließen',
  },
  overview: {
    openingSection: 'Jahresanfangsbestände (Vorjahr)',
    openingAuto: 'Automatisch aus Vorjahr übernommen',
    openingExplicit: 'Manuell hinterlegt / fixiert',
    openingDefault: 'Kein Vorjahr vorhanden (Standard 0)',
    openingReadOnlyHint:
      'Schreibgeschützt: Da ein Vorjahr in StuKoApp vorliegt, werden die Anfangsbestände zur rechtssicheren Nachvollziehbarkeit automatisch übernommen und können nicht manuell überschrieben oder genullt werden.',
    resetOpeningAuto: 'Wieder automatisch aus Vorjahr übernehmen',
    saveOpening: 'Überträge speichern',
    openingVacation: 'Urlaub Vorjahr (h)',
    openingOvertime: 'Überstunden Vorjahr (h)',
    openingWage: 'Stundenlohn Vorjahr',
    printOverview: 'Jahresübersicht drucken',
  },
  employees: {
    title: 'Mitarbeiter & Vertragsverlauf',
    addEmployee: 'Neuer Mitarbeiter',
    editEmployee: 'Stammdaten bearbeiten',
    firstName: 'Vorname',
    lastName: 'Nachname',
    active: 'Aktiv',
    inactive: 'Ausgeschieden',
    entryDate: 'Eintritt',
    exitDate: 'Austritt',
    contractsTitle: 'Konditionen-Verlauf (Sollstunden & Stundenlohn)',
    effectiveFrom: 'Gültig ab (JJJJ-MM)',
    addContractRow: '+ Änderung hinzufügen',
    remove: 'Entfernen',
    saveContracts: 'Verlauf speichern',
    openTimesheet: 'Zeiten erfassen',
    openOverview: 'Jahr',
    monthStatus: 'Monatsstatus',
    progressSummary: '{done} von {total} abgeschlossen · {open} offen',
    refresh: 'Aktualisieren',
    importOdsButton: 'Aus Calc importieren (.ods)',
    wageSource: 'Lohngruppe / Lohnart',
    individualWage: 'Individueller Stundenlohn',
    fromWageGroup: 'über Lohngruppe',
    deleteEmployee: 'Löschen',
    deleteEmployeeTitle: 'Mitarbeiter endgültig löschen',
    deleteEmployeeWarning:
      'Soll „{name}“ (Pers.-Nr. {pnr}) wirklich unwiderruflich gelöscht werden? Alle Verträge, Monatsdaten, Tageszeiten und Überträge dieses Mitarbeiters werden dauerhaft entfernt.',
    deleteAdminPasswordLabel: 'Administrator-Passwort zur Freigabe',
    deleteConfirmButton: 'Endgültig löschen',
    deleteInvalidPassword: 'Das eingegebene Administrator-Passwort ist ungültig.',
    dailyHours: 'Std./Tag',
    dailyHoursFull: 'Arbeitsstunden pro Tag',
    annualVacationDays: 'Urlaub/Jahr (Tage)',
    hoursMismatchWarning:
      'Hinweis ({from}): Arbeitstage ({days}) × Arbeitsstunden/Tag ({daily} h) = {expected} h – weicht von den Sollstunden ({target} h) ab.',
    vacationBelowMinWarning:
      'Hinweis ({from}): {vacDays} Urlaubstage/Jahr unterschreiten den gesetzlichen Mindesturlaub von 4 Wochen ({minDays} Tage bei {minDays} Arbeitstagen/Monat).',
    vacationAccrualHint: '{yearHours} h/Jahr · {monthHours} h/Monat',
    showInactiveToggle: 'Ausgeschiedene anzeigen ({count})',
    exitPositiveBalanceError:
      'Ausscheiden nicht möglich: Der Mitarbeiter hat für {year} noch ein offenes Guthaben von {total} h ({value}). Bitte zuerst im letzten Monat über „Schlussabrechnung (Konto auf 0)“ vollständig auszahlen.',
    exitNegativeBalanceWarning:
      'Hinweis: Der Mitarbeiter hat für {year} noch {total} h Minusstunden. Empfehlung: Minusstunden im letzten Monat über das Feld „Bonus“ sauber dokumentiert auf 0,00 h ausgleichen, damit eine Lohnabrechnung nicht zu einer Forderung wird. Alternativ können Sie das Ausscheiden mit Minusstunden unten per Administrator-Passwort freigeben.',
    exitNegativeOverrideLabel: 'Administrator-Passwort zur Ausscheiden-Freigabe trotz Minusstunden',
    exitNegativeOverrideBtn: 'Trotz Minusstunden als ausgeschieden speichern',
  },
  wageGroups: {
    title: 'Lohngruppen',
    subtitle: 'Zentrale Lohnstaffeln (z. B. Mindestlohn, Fahrerlohn) – Änderungen gelten automatisch für alle zugeordneten Mitarbeiter.',
    openButton: 'Lohngruppen bearbeiten',
    closeButton: 'Zuklappen',
    addGroup: 'Neue Lohngruppe',
    editGroup: 'Bearbeiten',
    groupName: 'Bezeichnung der Lohngruppe',
    groupNamePlaceholder: 'z. B. Fahrerlohn oder Büro',
    assignedCount: '{count} Mitarbeiter',
    ratesTitle: 'Lohnstaffel (Gültig ab JJJJ-MM)',
    addRateRow: '+ Lohnerhöhung hinzufügen',
    deleteGroup: 'Löschen',
    inUseHint: 'Noch Mitarbeitern zugeordnet',
    retroactiveConfirm: 'Achtung: Diese Lohnänderung betrifft {count} bereits abgeschlossene Monate. Möchten Sie die Änderung trotzdem rückwirkend speichern?',
    deleteConfirm: 'Lohngruppe „{name}“ wirklich löschen?',
    savedOk: 'Lohngruppe gespeichert.',
  },
  odsImport: {
    title: 'Mitarbeiter aus LibreOffice Calc (.ods) importieren',
    subtitle: 'Liest eine Mitarbeiter-Tabelle (Format V24) ein und zeigt vor dem Speichern alle Daten, Kontenstände und Hinweise zur Prüfung.',
    chooseFile: 'Calc-Datei wählen (.ods)',
    parsing: 'Datei wird analysiert…',
    detectedSummary: 'Erkannt: Jahr {year} ({version}) · {months} ausgefüllte Monate · {days} Tageseinträge',
    calcClosingLabel: 'Endstand laut Calc-Tabelle',
    appRecalcLabel: 'Neuberechnung StuKoApp',
    existingNotice: 'Ein Mitarbeiter mit PNR {pnr} ({name}) existiert bereits.',
    attachExisting: 'Jahr zu diesem bestehenden Mitarbeiter hinzufügen (statt neu anzulegen)',
    modeFullYear: 'Komplettes Jahr {year} übernehmen (Stammdaten + alle Monate)',
    modeFullYearHint: 'Speichert den kompletten Jahresdatensatz als Verlauf. Bereits abgerechnete Monate bleiben geschützt.',
    modeNextYear: 'Nur Stammdaten & Endstände als Start für {nextYear}',
    modeNextYearHint: 'Übernimmt den Vertrag aus Dezember und setzt den Calc-Endstand exakt als Vorjahres-Übertrag für {nextYear}.',
    lockMonthsLabel: 'Ausgefüllte Monate direkt als „Abgeschlossen“ (schreibgeschützt) markieren',
    pinClosingLabel: 'Calc-Endstand ({total} h) exakt als Startwert für {nextYear} festschreiben',
    pinClosingHint: 'Empfohlen bei Abweichungen zu alten Abrechnungsregeln: Das Folgejahr startet exakt mit dem abgerechneten Stand aus Calc.',
    warningsTitle: 'Hinweise zur Datenbereinigung (keine Änderung alter Abrechnungen)',
    warningNegativePause: '{date}: Negative Pause ({pause}) erkannt – Schichtbeginn/-ende werden geleert, die Netto-Arbeitszeit ({work}) bleibt unverändert.',
    warningIncompleteShift: '{date}: Unvollständige Schichtzeit – Beginn/Ende geleert, Netto-Arbeitszeit bleibt unverändert.',
    warningNegativeBonus: 'Monat {month}: Negativer Bonus ({rawBonus} h) wurde auf 0 gesetzt.',
    warningBalanceDiff: 'Abweichung zum Calc-Endstand ({calcTotal} h vs. {appTotal} h, Differenz {diff} h) – z. B. durch frühere Lohnanpassung. Über „Calc-Endstand festschreiben“ startet das Folgejahr exakt mit {calcTotal} h.',
    confirmImport: 'Jetzt importieren',
    importing: 'Importiere…',
    successMessage: 'Mitarbeiter erfolgreich importiert!',
    invalidFile: 'Die Datei konnte nicht als gültige StuKo-Calc-Tabelle (.ods) gelesen werden.',
    wageGroupSwitchLabel: 'Lohngruppe ab neuem Monat',
    wageGroupKeepCalc: 'Beibehalten (individueller Stundenlohn aus Calc)',
    wageGroupEffectiveFromLabel: 'Gültig ab (JJJJ-MM)',
    wageGroupSwitchHint: 'Historische/abgeschlossene Monate behalten ihren Calc-Lohn; ab dem ersten offenen Monat gilt automatisch die gewählte Lohngruppe.',
  },
  settings: {
    savedOk: 'Einstellungen gespeichert.',
    autoHolidayHoursLabel: 'Feiertagsstunden automatisch berechnen (kalendertagsgenau 00:00–24:00)',
    autoHolidayHoursHint:
      'Trägt Feiertagsstunden in offenen Monaten bei der Zeiteingabe automatisch ein – auch anteilig bei Nachtschichten über Mitternacht (z. B. 30.04. 22:00–06:00 → 2:00 h Nacht + 6:00 h Feiertag). Es gilt immer der höherwertige Zuschlag (keine Doppelzuschläge). Manuelle Anpassungen (z. B. Heiligabend) bleiben jederzeit möglich; abgeschlossene Monate bleiben unverändert.',
    serverCardTitle: 'Server, Netzwerk & Datensicherung',
    serverCardHint: 'Andere PCs im selben Büronetzwerk öffnen StuKoApp einfach über diese Adresse im Browser:',
    localUrl: 'Dieser PC',
    lanUrls: 'Im Büronetzwerk (LAN)',
    networkAliasLabel: 'Netzwerk-Alias (Merkname)',
    networkAliasPlaceholder: 'z. B. buchhaltung',
    networkAliasHint: 'Wird automatisch im Büronetzwerk per mDNS bekanntgegeben (Windows 10/11, macOS, Linux). So reicht ein einfaches Wort statt einer IP-Adresse.',
    aliasUrlLabel: 'Alias-Adresse (Büro-LAN)',
    mdnsActiveBadge: 'mDNS aktiv',
    autostartLabel: 'Automatischer Start mit Serverstart',
    autostartHintWindows: 'Startet StuKoApp nach jedem Windows-Neustart automatisch unsichtbar im Hintergrund (Autostart-Ordner, keine Admin-Rechte nötig).',
    autostartHintLinux: 'Richtet einen systemd-Benutzerdienst (stukoapp.service) ein. Für Server ohne Desktop-Anmeldung einmalig „loginctl enable-linger $USER“ ausführen.',
    autostartHintMac: 'Richtet einen macOS-LaunchAgent zum automatischen Start bei der Anmeldung ein.',
    autostartHintDocker: 'Läuft im Docker-Container – automatischer Neustart wird über docker-compose.yml (restart: unless-stopped) gesteuert.',
    autostartActiveBadge: 'Autostart aktiv',
    autostartInactiveBadge: 'Autostart aus',
    autostartPathLabel: 'Eintrag',
    updateTitle: 'Software-Update (GitHub)',
    updateInstalledLabel: 'Installierte Version',
    updateCheckBtn: 'Nach Updates suchen',
    updateChecking: 'Suche auf GitHub…',
    updateUpToDate: 'StuKoApp ist auf dem neuesten Stand (v{version}).',
    updateAvailable: 'Neue Version v{latest} verfügbar (installiert: v{current}).',
    updateInstallBtn: 'Update herunterladen & installieren',
    updateInstalling: 'Lade Update herunter und aktualisiere Dateien…',
    updateInstallConfirm: 'Update auf v{latest} jetzt herunterladen und installieren? Vorher wird automatisch eine Datenbanksicherung in „backups“ angelegt.',
    updateInstalledSuccess: 'Update auf v{version} erfolgreich auf die Festplatte übertragen! Bitte den Server bzw. PC einmal neu starten (oder unter Linux: „systemctl --user restart stukoapp.service“), damit die neue Version aktiv wird.',
    updateGitHint: 'Git-Entwicklungsordner erkannt – hier bitte manuell per „git pull && npm run build“ aktualisieren.',
    updateDockerHint: 'Docker-Container erkannt – bitte per „docker compose pull && docker compose up -d“ aktualisieren.',
    updateViewRelease: 'Änderungen auf GitHub ansehen',
    updateCheckFailed: 'Update-Prüfung fehlgeschlagen (keine Internetverbindung oder GitHub nicht erreichbar).',
    downloadBackup: 'Datenbank-Backup herunterladen (.db)',
    backupHint: 'Zusätzlich legt StuKoApp beim Start automatisch tägliche Sicherungen im Ordner „backups“ an.',
    backupRetentionLabel: 'Aufbewahrungsdauer automatischer Backups',
    backupRetentionHint: 'Ältere automatische Tagessicherungen werden automatisch bereinigt (manuelle & Vorab-Sicherungen bleiben erhalten).',
    backupRetentionSaved: 'Aufbewahrungsdauer gespeichert.',
    backupRetention7: '1 Woche (7 Tage)',
    backupRetention14: '2 Wochen (14 Tage)',
    backupRetention28: '4 Wochen (28 Tage – Standard)',
    backupRetention60: '2 Monate (60 Tage)',
    backupRetention90: '3 Monate (90 Tage)',
    backupRetention180: '6 Monate (180 Tage)',
    backupRetention365: '1 Jahr (365 Tage)',
    restoreTitle: 'Backup wiederherstellen',
    restoreUploadLabel: 'Backup-Datei einspielen (.db)',
    restoreUploadHint: 'Vor dem Überschreiben wird automatisch eine Sicherheitskopie des aktuellen Stands im Ordner „backups“ angelegt.',
    restoreLocalTitle: 'Vorhandene Sicherungen auf dem Server',
    restoreScrollHint: '({count} Dateien · ältere Einträge per Scrollen erreichbar)',
    restoreNoLocal: 'Noch keine automatischen Sicherungen vorhanden.',
    fridayBackupTitle: 'Freitags-Erinnerung: Manuelles Backup',
    fridayBackupMessage:
      'Heute ist Freitag – bitte laden Sie eine aktuelle Sicherungskopie der Datenbank herunter und bewahren Sie diese sicher (z. B. auf einem USB-Stick oder Netzlaufwerk) auf.',
    fridayBackupDownloadBtn: 'Backup jetzt herunterladen (.db)',
    fridayBackupDismissBtn: 'Heute nicht mehr erinnern',
    restoreButton: 'Wiederherstellen',
    restoreConfirm: 'Aktuelle Datenbank wirklich mit „{name}“ überschreiben? Eine Sicherheitskopie des aktuellen Stands wird vorher automatisch erstellt.',
    restoreSuccess: 'Backup erfolgreich wiederhergestellt! Die Seite wird neu geladen…',
    restoreInvalidFile: 'Ungültige Backup-Datei. Bitte eine gültige StuKoApp-Datenbank (.db) wählen.',
    usersTitle: 'Benutzerkonten',
    addUser: 'Benutzer anlegen',
    editUser: 'Bearbeiten / Passwort',
    editUserTitle: 'Benutzer bearbeiten',
    newPasswordOptional: 'Neues Passwort (optional, leer = unverändert)',
    userUpdatedOk: 'Benutzer gespeichert.',
    ownPasswordTitle: 'Mein Passwort ändern',
    currentPassword: 'Aktuelles Passwort',
    newPassword: 'Neues Passwort (mind. 6 Zeichen)',
    confirmPassword: 'Neues Passwort wiederholen',
    changePasswordBtn: 'Passwort ändern',
    passwordChangedOk: 'Ihr Passwort wurde erfolgreich geändert.',
    passwordMismatch: 'Die neuen Passwörter stimmen nicht überein.',
    invalidCurrentPassword: 'Das aktuelle Passwort ist nicht korrekt.',
    cannotDemoteLastAdmin: 'Der letzte Administrator kann nicht herabgestuft werden.',
    roleAdmin: 'Administrator (Vollzugriff)',
    roleViewer: 'Nur Lesen (z. B. Lohnbüro)',
    deleteUser: 'Löschen',
    deleteUserConfirm: 'Benutzer „{username}“ wirklich unwiderruflich löschen?',
    brandingTitle: 'Erscheinungsbild & Firmen-Banner',
    brandingHint: 'Passen Sie die obere Navigationsleiste an Ihre Firmenfarben an oder hinterlegen Sie eine eigene Banner-Grafik.',
    headerColor: 'Hintergrundfarbe (Banner)',
    bannerImage: 'Banner-Grafik (PNG, JPG oder WebP, max. 2 MB)',
    bannerImageHint: 'Empfohlen: breites Querformat (z. B. 1600 × 120 px). Ein dezenter dunkler Schleier sorgt dafür, dass die Menüschrift gut lesbar bleibt.',
    removeBanner: 'Grafik entfernen',
    invalidBannerFile: 'Bitte eine gültige PNG-, JPG- oder WebP-Datei bis max. 2 MB wählen.',
    previewLabel: 'Vorschau Kopfzeile',
  },
  unsaved: {
    title: 'Ungespeicherte Änderungen',
    message: 'Auf dieser Seite gibt es ungespeicherte Änderungen. Möchten Sie diese speichern, bevor Sie wechseln?',
    saveAndLeave: 'Speichern & weiter',
    discard: 'Änderungen verwerfen',
    stay: 'Abbrechen (hier bleiben)',
  },
};

const EN: UiStrings = {
  nav: {
    timesheet: 'Monthly Timesheet',
    payroll: 'Payroll Summary',
    overview: 'Annual Overview',
    employees: 'Employees',
    settings: 'Settings',
    logout: 'Sign Out',
  },
  setup: {
    title: 'Welcome to StuKoApp',
    subtitle: 'One-time initial setup for your company (takes less than a minute).',
    adminUser: 'Admin Username',
    displayName: 'Display Name',
    password: 'Password (min. 6 characters)',
    passwordHint: 'Keep this safe – required to sign in.',
    seedDemo: 'Start with anonymized sample data (3 demo employees)',
    seedDemoHint: 'Great for exploring. Can be edited or removed anytime.',
    submit: 'Complete Setup',
  },
  login: {
    title: 'Sign In',
    username: 'Username',
    password: 'Password',
    submit: 'Sign In',
    invalid: 'Invalid username or password.',
  },
  timesheet: {
    selectEmployee: 'Select Employee',
    noEmployees: 'No employees yet. Please create an employee in the Employees tab first.',
    lockedBanner: 'This month is locked (read-only). Unlock it first to make changes.',
    lockMonth: 'Lock Month',
    unlockMonth: 'Unlock',
    savedOk: 'Saved',
    saveChanges: 'Save',
    printStatement: 'Print Statement (2 Pages)',
    unsavedChanges: 'Unsaved changes',
    applyStandardPayout: 'Apply target',
    applyFinalSettlement: 'Empty account',
    finalSettlementActiveLabel: 'Final settlement active (pay remaining vacation as vacation pay)',
    dailyFactorInfo: 'Daily credit (Vac./Sick)',
    printUnlockedTitle: 'Month Not Locked Yet',
    printUnlockedMessage:
      '{month} {year} is not locked yet for {name}. Save and lock this month now before opening the print dialog?',
    printUnlockedViewerMessage:
      '{month} {year} has not been locked yet for {name}. Please ask an administrator to lock it first.',
    printUnlockedHasErrors:
      'This month still has validation errors that must be resolved before locking.',
    lockAndPrint: 'Lock month & print',
    lockRequiresPayout:
      'Cannot lock month: Paid hours must be greater than 0.',
  },
  payroll: {
    title: 'Payroll – Monthly Summary',
    subtitle: 'All active employees in the compact green-bar payroll format ready for accounting.',
    batchPrint: 'Print All Statements',
    noRows: 'No active employees found for this month.',
    accountBalance: 'Total Balance',
    locked: 'Locked',
    open: 'Open',
    unlockedModalTitle: 'Export / Print Blocked',
    unlockedModalMessage:
      'Before printing or exporting the payroll list for {month} {year}, the month must be locked for all relevant employees first. The following employees are still open:',
    unlockedModalHint: 'Click a name to open their timesheet directly.',
    unlockedModalClose: 'Close',
  },
  overview: {
    openingSection: 'Opening Balances (Prior Year)',
    openingAuto: 'Automatically carried over from prior year',
    openingExplicit: 'Manually configured / pinned',
    openingDefault: 'No prior year data (default 0)',
    openingReadOnlyHint:
      'Read-only: Because prior-year data exists in StuKoApp, opening balances are carried over automatically for audit integrity and cannot be manually overwritten or zeroed.',
    resetOpeningAuto: 'Reset to automatic carry-over',
    saveOpening: 'Save Opening Balances',
    openingVacation: 'Prior Vacation (h)',
    openingOvertime: 'Prior Overtime (h)',
    openingWage: 'Prior Hourly Wage',
    printOverview: 'Print Annual Overview',
  },
  employees: {
    title: 'Employees & Contract History',
    addEmployee: 'New Employee',
    editEmployee: 'Edit Profile',
    firstName: 'First Name',
    lastName: 'Last Name',
    active: 'Active',
    inactive: 'Inactive',
    entryDate: 'Start Date',
    exitDate: 'End Date',
    contractsTitle: 'Contract & Wage History',
    effectiveFrom: 'Effective From (YYYY-MM)',
    addContractRow: '+ Add Change',
    remove: 'Remove',
    saveContracts: 'Save History',
    openTimesheet: 'Open Timesheet',
    openOverview: 'Year',
    monthStatus: 'Month Status',
    progressSummary: '{done} of {total} locked · {open} open',
    refresh: 'Refresh',
    importOdsButton: 'Import from Calc (.ods)',
    wageSource: 'Wage Group / Rate',
    individualWage: 'Individual Hourly Wage',
    fromWageGroup: 'via wage group',
    deleteEmployee: 'Delete',
    deleteEmployeeTitle: 'Permanently Delete Employee',
    deleteEmployeeWarning:
      'Permanently delete "{name}" (ID {pnr})? All contracts, monthly records, daily entries, and balances for this employee will be removed irreversibly.',
    deleteAdminPasswordLabel: 'Administrator password to confirm',
    deleteConfirmButton: 'Delete permanently',
    deleteInvalidPassword: 'The administrator password is invalid.',
    dailyHours: 'Hours/Day',
    dailyHoursFull: 'Working Hours per Day',
    annualVacationDays: 'Vacation/Year (Days)',
    hoursMismatchWarning:
      'Notice ({from}): Workdays ({days}) × Hours/day ({daily} h) = {expected} h — does not match target hours ({target} h).',
    vacationBelowMinWarning:
      'Notice ({from}): {vacDays} vacation days/year is below the statutory 4-week minimum ({minDays} days for {minDays} workdays/month).',
    vacationAccrualHint: '{yearHours} h/yr · {monthHours} h/mo',
    showInactiveToggle: 'Show inactive ({count})',
    exitPositiveBalanceError:
      'Cannot mark as inactive: This employee still has a positive balance of {total} h ({value}) in {year}. Please settle all remaining hours to 0.00 h via "Final settlement" in their last monthly timesheet first.',
    exitNegativeBalanceWarning:
      'Notice: This employee still has {total} h negative balance in {year}. Recommendation: Clear negative hours cleanly via the "Bonus" field in their final month so the final payslip does not create a claim. Alternatively, you may authorize exiting with negative hours below using your administrator password.',
    exitNegativeOverrideLabel: 'Administrator password to authorize exit with negative hours',
    exitNegativeOverrideBtn: 'Mark inactive despite negative hours',
  },
  wageGroups: {
    title: 'Wage Groups',
    subtitle: 'Central wage schedules (e.g. Minimum Wage, Drivers) – raises apply automatically to all assigned employees.',
    openButton: 'Manage Wage Groups',
    closeButton: 'Collapse',
    addGroup: 'New Wage Group',
    editGroup: 'Edit',
    groupName: 'Wage Group Name',
    groupNamePlaceholder: 'e.g. Drivers or Office',
    assignedCount: '{count} employees',
    ratesTitle: 'Rate Schedule (Effective From YYYY-MM)',
    addRateRow: '+ Add Rate Change',
    deleteGroup: 'Delete',
    inUseHint: 'Assigned to employees',
    retroactiveConfirm: 'Warning: This wage change affects {count} already locked months. Save retroactively anyway?',
    deleteConfirm: 'Delete wage group "{name}"?',
    savedOk: 'Wage group saved.',
  },
  odsImport: {
    title: 'Import Employee from LibreOffice Calc (.ods)',
    subtitle: 'Reads a V24 employee spreadsheet and shows all detected profile data, balances, and notices before saving.',
    chooseFile: 'Select Calc file (.ods)',
    parsing: 'Analyzing file…',
    detectedSummary: 'Detected: Year {year} ({version}) · {months} populated months · {days} daily entries',
    calcClosingLabel: 'Closing balance in Calc',
    appRecalcLabel: 'StuKoApp recalculation',
    existingNotice: 'An employee with ID {pnr} ({name}) already exists.',
    attachExisting: 'Attach this year to the existing employee (instead of creating a duplicate)',
    modeFullYear: 'Import complete year {year} (profile + all months)',
    modeFullYearHint: 'Imports the full historical year record while keeping already settled months locked.',
    modeNextYear: 'Profile & closing balances only (start fresh in {nextYear})',
    modeNextYearHint: 'Imports December contract terms and sets the Calc closing balance as opening balance for {nextYear}.',
    lockMonthsLabel: 'Mark populated months as "Locked" (read-only) immediately',
    pinClosingLabel: 'Pin Calc closing balance ({total} h) as opening balance for {nextYear}',
    pinClosingHint: 'Recommended when legacy rules differ: ensures the next year starts seamlessly from the signed-off Calc balance.',
    warningsTitle: 'Sanitization notices (no impact on already settled payroll)',
    warningNegativePause: '{date}: Negative break ({pause}) detected – shift start/end cleared, net work time ({work}) preserved unchanged.',
    warningIncompleteShift: '{date}: Incomplete shift timestamp – start/end cleared, net work time preserved.',
    warningNegativeBonus: 'Month {month}: Negative bonus ({rawBonus} h) clamped to 0.',
    warningBalanceDiff: 'Difference vs. Calc closing balance ({calcTotal} h vs. {appTotal} h, delta {diff} h) – e.g. from legacy wage adjustment. Keep "Pin Calc closing balance" checked so next year starts cleanly at {calcTotal} h.',
    confirmImport: 'Import Now',
    importing: 'Importing…',
    successMessage: 'Employee imported successfully!',
    invalidFile: 'Could not read this file as a valid StuKo Calc spreadsheet (.ods).',
    wageGroupSwitchLabel: 'Wage group from next open month',
    wageGroupKeepCalc: 'Keep individual hourly wage from Calc',
    wageGroupEffectiveFromLabel: 'Effective from (YYYY-MM)',
    wageGroupSwitchHint: 'Historical/locked months keep their Calc wage; from the first non-past open month onward, the selected wage group applies automatically.',
  },
  settings: {
    savedOk: 'Settings saved.',
    autoHolidayHoursLabel: 'Automatically calculate holiday hours (calendar-day exact 00:00–24:00)',
    autoHolidayHoursHint:
      'Automatically fills holiday hours when entering shifts in open months — including split overnight shifts crossing midnight (e.g. Apr 30 22:00–06:00 → 2:00 h night + 6:00 h holiday). Only the higher surcharge applies per hour (no double surcharges). Manual overrides remain possible; locked months are never modified.',
    serverCardTitle: 'Server, Network & Backup',
    serverCardHint: 'Other computers on the same office network can open StuKoApp directly in their browser:',
    localUrl: 'This Computer',
    lanUrls: 'Office Network (LAN)',
    networkAliasLabel: 'Network Alias (Friendly Name)',
    networkAliasPlaceholder: 'e.g. payroll or accounting',
    networkAliasHint: 'Announced automatically on your office LAN via mDNS (Windows 10/11, macOS, Linux) so staff can remember a simple word instead of an IP address.',
    aliasUrlLabel: 'Alias Address (Office LAN)',
    mdnsActiveBadge: 'mDNS active',
    autostartLabel: 'Start automatically with server/PC boot',
    autostartHintWindows: 'Automatically starts StuKoApp silently in the background after Windows boots (per-user Startup folder, no admin rights required).',
    autostartHintLinux: 'Installs a systemd user service (stukoapp.service). For headless servers without login, run "loginctl enable-linger $USER" once.',
    autostartHintMac: 'Installs a macOS LaunchAgent to start automatically at sign-in.',
    autostartHintDocker: 'Running in Docker – automatic restarts are managed by docker-compose.yml (restart: unless-stopped).',
    autostartActiveBadge: 'Autostart active',
    autostartInactiveBadge: 'Autostart off',
    autostartPathLabel: 'Entry',
    updateTitle: 'Software Update (GitHub)',
    updateInstalledLabel: 'Installed Version',
    updateCheckBtn: 'Check for Updates',
    updateChecking: 'Checking GitHub…',
    updateUpToDate: 'StuKoApp is up to date (v{version}).',
    updateAvailable: 'New version v{latest} available (installed: v{current}).',
    updateInstallBtn: 'Download & Install Update',
    updateInstalling: 'Downloading update and updating files on disk…',
    updateInstallConfirm: 'Download and install v{latest} now? A safety database backup will be saved in "backups" first.',
    updateInstalledSuccess: 'Update to v{version} installed on disk! Please restart the server/PC once (or on Linux: "systemctl --user restart stukoapp.service") to activate the new version.',
    updateGitHint: 'Git development folder detected – update manually via "git pull && npm run build".',
    updateDockerHint: 'Docker container detected – update via "docker compose pull && docker compose up -d".',
    updateViewRelease: 'View release notes on GitHub',
    updateCheckFailed: 'Update check failed (no internet connection or GitHub unreachable).',
    downloadBackup: 'Download Database Backup (.db)',
    backupHint: 'StuKoApp also creates automatic daily backups in the "backups" folder on startup.',
    backupRetentionLabel: 'Retention period for automatic backups',
    backupRetentionHint: 'Older automatic daily snapshots are cleaned up automatically (manual and pre-update/pre-restore backups are kept).',
    backupRetentionSaved: 'Retention period saved.',
    backupRetention7: '1 week (7 days)',
    backupRetention14: '2 weeks (14 days)',
    backupRetention28: '4 weeks (28 days – default)',
    backupRetention60: '2 months (60 days)',
    backupRetention90: '3 months (90 days)',
    backupRetention180: '6 months (180 days)',
    backupRetention365: '1 year (365 days)',
    restoreTitle: 'Restore Backup',
    restoreUploadLabel: 'Restore from backup file (.db)',
    restoreUploadHint: 'A safety snapshot of your current database is automatically saved in the "backups" folder before overwriting.',
    restoreLocalTitle: 'Existing Backups on Server',
    restoreScrollHint: '({count} files · scroll down for older entries)',
    restoreNoLocal: 'No automatic backups found yet.',
    fridayBackupTitle: 'Friday Reminder: Manual Backup',
    fridayBackupMessage:
      'It is Friday — please download a current database backup and store it in a safe external location (e.g. USB drive or network share).',
    fridayBackupDownloadBtn: 'Download Backup Now (.db)',
    fridayBackupDismissBtn: 'Dismiss for today',
    restoreButton: 'Restore',
    restoreConfirm: 'Overwrite the current database with "{name}"? A safety copy of your current data will be created automatically first.',
    restoreSuccess: 'Backup restored successfully! Reloading page…',
    restoreInvalidFile: 'Invalid backup file. Please choose a valid StuKoApp SQLite database (.db).',
    usersTitle: 'User Accounts',
    addUser: 'Create User',
    editUser: 'Edit / Password',
    editUserTitle: 'Edit User',
    newPasswordOptional: 'New Password (optional, blank = unchanged)',
    userUpdatedOk: 'User updated.',
    ownPasswordTitle: 'Change My Password',
    currentPassword: 'Current Password',
    newPassword: 'New Password (min. 6 characters)',
    confirmPassword: 'Confirm New Password',
    changePasswordBtn: 'Update Password',
    passwordChangedOk: 'Your password has been updated.',
    passwordMismatch: 'The new passwords do not match.',
    invalidCurrentPassword: 'Your current password is incorrect.',
    cannotDemoteLastAdmin: 'Cannot demote the last remaining administrator.',
    roleAdmin: 'Administrator (Full Access)',
    roleViewer: 'Read-Only (e.g. Payroll)',
    deleteUser: 'Delete',
    deleteUserConfirm: 'Permanently delete user "{username}"?',
    brandingTitle: 'Appearance & Company Banner',
    brandingHint: 'Customize the top navigation bar with your company color or upload your own background banner image.',
    headerColor: 'Header Background Color',
    bannerImage: 'Banner Image (PNG, JPG, or WebP, max. 2 MB)',
    bannerImageHint: 'Recommended: wide landscape image (e.g. 1600 × 120 px). A subtle dark overlay keeps navigation text crisp and legible.',
    removeBanner: 'Remove Banner',
    invalidBannerFile: 'Please select a valid PNG, JPG, or WebP image up to 2 MB.',
    previewLabel: 'Header Preview',
  },
  unsaved: {
    title: 'Unsaved Changes',
    message: 'You have unsaved changes on this page. Would you like to save them before leaving?',
    saveAndLeave: 'Save & Continue',
    discard: 'Discard Changes',
    stay: 'Cancel (Stay Here)',
  },
};

export function getUiStrings(locale: Locale): UiStrings {
  return locale === 'en' ? EN : DE;
}
