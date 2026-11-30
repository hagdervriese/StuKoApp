<p align="left">
  <img src="assets/stukoapp.png" width="84" alt="StuKoApp" align="left" style="margin-right: 16px;" />
</p>

# StuKoApp

**Open-source working-time & wage-hour account management (*Stundenkonto-Verwaltung*) for small businesses (20–50 employees).**

<br clear="left"/>

Runs as a lightweight self-hosted server with a clean web frontend on **Windows** and **Linux** (single-PC or office LAN), with full **German (`de`)** and **English (`en`)** support.

---

## Features

- **Core Calculation Engine (`@stukoapp/core`)**
  - Daily shift tracking (`Start`, `End`, net working time → automatic break calculation with hard negative-break validation)
  - Automatic vacation (`U`) and sick-leave (`K`) daily credit calculation (`K` overrides `U`)
  - Configurable night bonus window (e.g. `22:00–06:00` or `22:00–05:59`, overnight shifts supported, suppressed on worked holiday hours)
  - Holiday surcharge calculation + automatic German public holiday calendar for all 16 federal states (plus custom calendars)
  - Monthly payout waterfall (`KUG` → worked hours → sick pay capped by contractual target → vacation → overtime account)
  - Dual accounts (**Vacation** & **Overtime**) with optional April 1st rollover (prior-year excess vacation → overtime account)
  - Legally compliant wage-change handling (vacation hours are never reduced per § 11 BUrlG; optional opt-in value-account adjustment for overtime)
  - Automatic annual balance reconciliation (*Verified.* / *Geprüft.*)
- **Central Wage Groups (*Lohngruppen*)**
  - Pre-seeded with German statutory minimum wage (`Mindestlohn`: `2024–2026`), plus unlimited custom groups (e.g. Drivers, Office) with scheduled raises (`YYYY-MM`)
  - Employees can use either a **Wage Group** or an **Individual Hourly Wage** per contract period
  - Retroactive warning if a rate change affects already-locked months; deletion protection while in use
- **Multilingual (`@stukoapp/i18n`)** — Complete German (`de`) and English (`en`) UI, exports, notices, and A4 printouts
- **Server & SQLite Storage (`@stukoapp/server`)**
  - Zero-config SQLite database (`node:sqlite`, single file, automatic daily backups + 1-click `.db` download **and safe in-browser restore** with integrity check & pre-restore safety snapshot)
  - First-run setup wizard (with optional anonymized demo data) & role-based login (`admin` / `viewer`)
  - Multi-employee monthly **Payroll Summary ("green header")** with formatted **Excel (`.xlsx`)** and **CSV** export
  - Single-employee **LibreOffice Calc (`.ods`, V24) Migration Importer** with preview, non-destructive sanitization, and optional closing-balance pinning
  - Friendly **Network Alias** with automatic **mDNS** (`http://<alias>.local:8080`) and 1-click Windows desktop shortcut (`.url`)
  - **Autostart on Boot** toggle in Settings (Windows Startup `.vbs` without admin rights, Linux `systemd --user`, macOS `LaunchAgent`, Docker)
- **Web Frontend (`@stukoapp/web`)**
  - Employee overview as start page with live monthly completion status (`Locked` / `Open` / `Error!`)
  - Calc-like monthly timesheet with live instant recalculation & global unsaved-changes protection across all views
  - Customizable company header color & banner image
  - Printable **A4 portrait 2-page employee statement** (Working-Time Statement + Account Statement), **batch print** for all employees, and **A4 landscape Annual Overview**
- **Easy Deployment for Small Offices**
  - Ready-to-run **Windows ZIP bundle** via GitHub Releases (no Node/Docker install required — see [docs/INSTALLATION.md](./docs/INSTALLATION.md))
  - **Docker Compose** setup for Linux servers & office NAS

---

## Kurzbeschreibung (Deutsch)

**StuKoApp** ist eine schlanke Open-Source-Lösung zur Verwaltung von Arbeitszeiten, Urlaubskonten und Überstundenkonten für kleine Betriebe (ca. 20–50 Mitarbeiter).

- Betrieb als lokaler Server mit Webfrontend (Einzelplatz unter Windows/Linux oder Mehrplatz im Büronetzwerk)
- Mitarbeiter-Startseite mit Live-Bearbeitungsstatus (*Offen* / *Abgeschlossen*)
- Kompakte Monatsübersicht für die Lohnbuchhaltung (alle Mitarbeiter auf einen Blick, formatierter Excel- & CSV-Export) + zentrale **Lohngruppen** (inkl. vorbelegtem `Mindestlohn`)
- Druckfertige **2-Seiten-Monatsabrechnung** (Arbeitszeitnachweis + Kontoauszug), **Stapeldruck** und **A4-Querformat-Jahresübersicht**
- Einrichtungs-Assistent, 1-Klick-Backup & -Wiederherstellung, Autostart beim Hochfahren, Netzwerk-Alias (mDNS), Firmen-Banner und Calc-Einzel-Import (`.ods`)
- Mehrsprachig (**Deutsch** & **Englisch**)

Siehe [docs/INSTALLATION.md](./docs/INSTALLATION.md) für die Schritt-für-Schritt-Anleitung (Windows & Docker).

---

## Quick Start (Development / Local Run)

Requires **Node.js >= 22.12**.

```bash
npm install
npm run build
npm test
npm start
```

Then open `http://localhost:8080` in your browser.

## License & Disclaimer

StuKoApp is free, open-source software licensed under the **[GNU Affero General Public License v3.0 (AGPL-3.0-or-later)](./LICENSE)**.
You are free to use, study, share, and improve it — and any modified version distributed or offered as a network service must remain free and open source under the same license.

### No Warranty / Haftungsausschluss

- **English:** This software is provided **"AS IS"**, free of charge and **without any warranty of any kind**, express or implied (see Sections 15–16 of the [AGPL-3.0 License](./LICENSE)). StuKoApp is a working-time tracking tool and does **not** constitute legal, labor-law, or tax advice. Employers and payroll accountants remain solely responsible for verifying all calculations, payroll figures, and compliance with applicable labor, social-security, and tax regulations.
- **Deutsch:** Diese Software wird kostenlos und **ohne jegliche Gewährleistung** („AS IS“, siehe Abschnitte 15–16 der [AGPL-3.0-Lizenz](./LICENSE)) zur Verfügung gestellt. StuKoApp ist ein Hilfsmittel zur Arbeitszeit- und Stundenkontoverwaltung und stellt **keine** Rechts-, Arbeitsrechts- oder Steuerberatung dar. Die Verantwortung für die Prüfung aller Berechnungen, Lohnabrechnungen sowie die Einhaltung geltender arbeits-, sozialversicherungs- und steuerrechtlicher Vorschriften verbleibt vollständig beim jeweiligen Arbeitgeber bzw. der Lohnbuchhaltung.
