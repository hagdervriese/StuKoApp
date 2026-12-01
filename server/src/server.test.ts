import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type StuKoAppContext } from './app.js';
import { AutostartManager } from './autostart.js';
import { StuKoDatabase } from './db.js';
import { stopStuKoApp } from './stop.js';
import { applyGitHubUpdate, checkForGitHubUpdate, compareSemver } from './updater.js';

let ctx: StuKoAppContext | null = null;

afterEach(async () => {
  if (ctx) {
    await ctx.app.close();
    ctx = null;
  }
});

function extractSessionCookie(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) throw new Error('Missing Set-Cookie header');
  return raw.split(';')[0]!;
}

describe('@stukoapp/server API integration', () => {
  it('completes first-run setup with demo data, auth, payroll summary, and CSV/Excel/backup exports', async () => {
    ctx = await createApp({ dbPath: ':memory:' });
    const { app } = ctx;

    // 1) Initial status requires setup
    const status0 = await app.inject({ method: 'GET', url: '/api/status' });
    expect(status0.statusCode).toBe(200);
    expect(status0.json().needsSetup).toBe(true);

    // 2) Protected route rejects unauthenticated access
    const unauth = await app.inject({ method: 'GET', url: '/api/employees' });
    expect(unauth.statusCode).toBe(401);

    // 3) Run setup with anonymized demo data
    const setupRes = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: {
        companyName: 'Muster Taxi GmbH',
        defaultLocale: 'de',
        federalState: 'NI',
        username: 'admin',
        displayName: 'Büro Admin',
        password: 'secret-password',
        seedDemo: true,
        demoYear: 2025,
      },
    });
    expect(setupRes.statusCode).toBe(201);
    const cookie = extractSessionCookie(setupRes.headers['set-cookie']);

    // 4) List demo employees
    const empRes = await app.inject({
      method: 'GET',
      url: '/api/employees',
      headers: { cookie },
    });
    expect(empRes.statusCode).toBe(200);
    const employees = empRes.json().employees;
    expect(employees).toHaveLength(3);
    expect(employees[0].lastName).toBe('Mustermann');

    // 5) Compute full year for employee 1
    const yrRes = await app.inject({
      method: 'GET',
      url: `/api/employees/${employees[0].id}/years/2025`,
      headers: { cookie },
    });
    expect(yrRes.statusCode).toBe(200);
    expect(yrRes.json().calculation.reconciliation.isBalanced).toBe(true);

    // 6) Payroll summary ("green header" across all 3 employees)
    const payRes = await app.inject({
      method: 'GET',
      url: '/api/payroll/2025/1',
      headers: { cookie },
    });
    expect(payRes.statusCode).toBe(200);
    const payroll = payRes.json();
    expect(payroll.rows).toHaveLength(3);
    expect(payroll.totals.lohnHours).toBeGreaterThan(300);

    // 6b) Export & batch print must be blocked (409) while any relevant employee is still unlocked
    for (const blockedUrl of [
      '/api/payroll/2025/1/export.csv?locale=de',
      '/api/payroll/2025/1/export.xlsx?locale=de',
      '/api/payroll/2025/1/batch',
    ]) {
      const blockedRes = await app.inject({
        method: 'GET',
        url: blockedUrl,
        headers: { cookie },
      });
      expect(blockedRes.statusCode).toBe(409);
      expect(blockedRes.json().error).toBe('UNLOCKED_EMPLOYEES_EXIST');
      expect(blockedRes.json().unlockedEmployees.length).toBeGreaterThan(0);
    }

    // Lock remaining open employees for 2025/01 so payroll export & batch print are allowed
    for (const row of payroll.rows as Array<{ employeeId: number; isLocked: boolean }>) {
      if (row.isLocked) continue;
      const empYr = (
        await app.inject({
          method: 'GET',
          url: `/api/employees/${row.employeeId}/years/2025`,
          headers: { cookie },
        })
      ).json();
      const jan = empYr.calculation.months[0];
      const lockRes = await app.inject({
        method: 'PUT',
        url: `/api/employees/${row.employeeId}/months/2025/1`,
        headers: { cookie },
        payload: {
          payoutTargetHours: jan.payout.targetHours,
          kugHours: jan.payout.kugHours,
          bonusHours: jan.overtimeAccount.bonus,
          isLocked: true,
          days: jan.days.map((d: Record<string, unknown>) => ({
            date: d.date,
            shiftStartMinutes: d.shiftStartMinutes,
            shiftEndMinutes: d.shiftEndMinutes,
            workMinutes: d.workMinutes,
            isVacation: d.isVacation,
            isSick: d.isSick,
            holidayMinutes: d.holidayMinutes,
          })),
        },
      });
      expect(lockRes.statusCode).toBe(200);
    }

    // 7) CSV export (DE & EN), Excel export, and batch print succeed once all employees are locked
    const csvDe = await app.inject({
      method: 'GET',
      url: '/api/payroll/2025/1/export.csv?locale=de',
      headers: { cookie },
    });
    expect(csvDe.statusCode).toBe(200);
    expect(csvDe.body).toContain('Mustermann, Max');
    expect(csvDe.body).toContain('PNR;Name;Lohn');

    const csvEn = await app.inject({
      method: 'GET',
      url: '/api/payroll/2025/1/export.csv?locale=en',
      headers: { cookie },
    });
    expect(csvEn.statusCode).toBe(200);
    expect(csvEn.body).toContain('ID,Name,Regular Pay');

    // 8) Excel (.xlsx) export produces valid ZIP/OOXML bytes
    const xlsxRes = await app.inject({
      method: 'GET',
      url: '/api/payroll/2025/1/export.xlsx?locale=de',
      headers: { cookie },
    });
    expect(xlsxRes.statusCode).toBe(200);
    expect(xlsxRes.rawPayload.subarray(0, 2).toString('utf8')).toBe('PK');

    const batchOk = await app.inject({
      method: 'GET',
      url: '/api/payroll/2025/1/batch',
      headers: { cookie },
    });
    expect(batchOk.statusCode).toBe(200);
    expect(batchOk.json().statements).toHaveLength(3);

    // 9) Backup download produces valid SQLite header
    const backupRes = await app.inject({
      method: 'GET',
      url: '/api/backup/download',
      headers: { cookie },
    });
    expect(backupRes.statusCode).toBe(200);
    expect(backupRes.rawPayload.subarray(0, 15).toString('utf8')).toBe('SQLite format 3');
  });

  it('rejects negative breaks on save and enforces month lock protection', async () => {
    ctx = await createApp({ dbPath: ':memory:' });
    const { app } = ctx;

    const setupRes = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: {
        companyName: 'Test GmbH',
        username: 'admin',
        password: 'password123',
      },
    });
    const cookie = extractSessionCookie(setupRes.headers['set-cookie']);

    const createEmp = await app.inject({
      method: 'POST',
      url: '/api/employees',
      headers: { cookie },
      payload: {
        personnelNumber: '200',
        lastName: 'Testmann',
        firstName: 'Timo',
      },
    });
    expect(createEmp.statusCode).toBe(201);
    const empId = createEmp.json().employee.id;

    // Attempt to save negative pause -> must be rejected with 400
    const badSave = await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}/months/2025/3`,
      headers: { cookie },
      payload: {
        payoutTargetHours: 160,
        kugHours: 0,
        bonusHours: 0,
        isLocked: false,
        days: [
          {
            date: '2025-03-05',
            shiftStartMinutes: 8 * 60,
            shiftEndMinutes: 14 * 60, // 6h duration
            workMinutes: 8 * 60, // 8h net work -> -2h break!
            isVacation: false,
            isSick: false,
            holidayMinutes: 0,
          },
        ],
      },
    });
    expect(badSave.statusCode).toBe(400);
    expect(badSave.json().error).toBe('VALIDATION_FAILED');
    expect(badSave.json().issues[0].code).toBe('NEGATIVE_PAUSE');

    // Attempt to lock a month with 0 paid hours -> must be rejected with 400 LOCK_REQUIRES_PAYOUT
    const zeroPayoutLock = await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}/months/2025/3`,
      headers: { cookie },
      payload: {
        payoutTargetHours: 0,
        kugHours: 0,
        bonusHours: 0,
        isLocked: true,
        days: [],
      },
    });
    expect(zeroPayoutLock.statusCode).toBe(400);
    expect(zeroPayoutLock.json().error).toBe('LOCK_REQUIRES_PAYOUT');

    // Valid save + lock
    const goodSave = await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}/months/2025/3`,
      headers: { cookie },
      payload: {
        payoutTargetHours: 160,
        kugHours: 0,
        bonusHours: 0,
        isLocked: true,
        days: [
          {
            date: '2025-03-05',
            shiftStartMinutes: 8 * 60,
            shiftEndMinutes: 17 * 60,
            workMinutes: 8 * 60,
            isVacation: false,
            isSick: false,
            holidayMinutes: 0,
          },
        ],
      },
    });
    expect(goodSave.statusCode).toBe(200);
    expect(goodSave.json().monthLocks[3]).toBe(true);

    // Locked month rejects edits unless unlocked
    const lockedAttempt = await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}/months/2025/3`,
      headers: { cookie },
      payload: {
        payoutTargetHours: 150,
        kugHours: 0,
        bonusHours: 0,
        isLocked: true,
        days: [],
      },
    });
    expect(lockedAttempt.statusCode).toBe(409);
    expect(lockedAttempt.json().error).toBe('MONTH_LOCKED');
  });

  it('supports user creation/deletion and custom company banner validation', async () => {
    ctx = await createApp({ dbPath: ':memory:' });
    const { app } = ctx;

    const setupRes = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: {
        companyName: 'Banner GmbH',
        username: 'admin',
        password: 'password123',
      },
    });
    const cookie = extractSessionCookie(setupRes.headers['set-cookie']);
    const adminId = setupRes.json().user.id;

    // Create viewer user
    const createViewer = await app.inject({
      method: 'POST',
      url: '/api/users',
      headers: { cookie },
      payload: {
        username: 'lohnbuero',
        displayName: 'Lohnbüro',
        role: 'viewer',
        password: 'password123',
      },
    });
    expect(createViewer.statusCode).toBe(201);
    const viewerId = createViewer.json().user.id;

    // Cannot delete self
    const selfDel = await app.inject({
      method: 'DELETE',
      url: `/api/users/${adminId}`,
      headers: { cookie },
    });
    expect(selfDel.statusCode).toBe(400);

    // Cannot demote last remaining admin
    const demoteLast = await app.inject({
      method: 'PUT',
      url: `/api/users/${adminId}`,
      headers: { cookie },
      payload: { displayName: 'Admin', role: 'viewer' },
    });
    expect(demoteLast.statusCode).toBe(400);
    expect(demoteLast.json().error).toBe('CANNOT_DEMOTE_LAST_ADMIN');

    // Change own password: wrong current rejected, valid succeeds and new login works
    const badPwChange = await app.inject({
      method: 'PUT',
      url: '/api/auth/password',
      headers: { cookie },
      payload: { currentPassword: 'wrong', newPassword: 'new-strong-password' },
    });
    expect(badPwChange.statusCode).toBe(401);

    const okPwChange = await app.inject({
      method: 'PUT',
      url: '/api/auth/password',
      headers: { cookie },
      payload: { currentPassword: 'password123', newPassword: 'new-strong-password' },
    });
    expect(okPwChange.statusCode).toBe(200);

    const loginNew = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'new-strong-password' },
    });
    expect(loginNew.statusCode).toBe(200);

    // Admin edits viewer displayName & resets viewer password
    const editViewer = await app.inject({
      method: 'PUT',
      url: `/api/users/${viewerId}`,
      headers: { cookie },
      payload: { displayName: 'Lohnbüro Neu', role: 'viewer', password: 'viewer-new-pass' },
    });
    expect(editViewer.statusCode).toBe(200);
    expect(editViewer.json().user.displayName).toBe('Lohnbüro Neu');

    const viewerLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'lohnbuero', password: 'viewer-new-pass' },
    });
    expect(viewerLogin.statusCode).toBe(200);

    // Delete viewer without body (matches fixed client behavior)
    const delViewer = await app.inject({
      method: 'DELETE',
      url: `/api/users/${viewerId}`,
      headers: { cookie },
    });
    expect(delViewer.statusCode).toBe(200);
    expect(delViewer.json().ok).toBe(true);

    // Valid PNG data URL + color accepted
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const saveBanner = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      headers: { cookie },
      payload: {
        headerBgColor: '#2a4d69',
        headerBannerDataUrl: tinyPng,
      },
    });
    expect(saveBanner.statusCode).toBe(200);
    expect(saveBanner.json().settings.headerBgColor).toBe('#2a4d69');
    expect(saveBanner.json().settings.headerBannerDataUrl).toBe(tinyPng);

    // Exposed in /api/status for login screen branding
    const statusRes = await app.inject({ method: 'GET', url: '/api/status' });
    expect(statusRes.json().headerBgColor).toBe('#2a4d69');
    expect(statusRes.json().headerBannerDataUrl).toBe(tinyPng);

    // Reject SVG/malformed data URLs
    const badBanner = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      headers: { cookie },
      payload: {
        headerBannerDataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      },
    });
    expect(badBanner.statusCode).toBe(400);

    // Network alias sanitization + shortcut .url download
    const saveAlias = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      headers: { cookie },
      payload: {
        networkAlias: 'Buchhaltung Büro',
      },
    });
    expect(saveAlias.statusCode).toBe(200);
    expect(saveAlias.json().settings.networkAlias).toBe('buchhaltung-buero');
    expect(saveAlias.json().aliasUrl).toBe('http://buchhaltung-buero.local:8080');

    const shortcutRes = await app.inject({
      method: 'GET',
      url: '/api/network/shortcut.url',
      headers: { cookie },
    });
    expect(shortcutRes.statusCode).toBe(200);
    expect(shortcutRes.headers['content-type']).toContain('application/octet-stream');
    expect(shortcutRes.headers['content-disposition']).toContain('Buchhaltung-buero.url');
    expect(shortcutRes.body).toContain('URL=http://buchhaltung-buero.local:8080');
    expect(shortcutRes.body).toContain('IconFile=');
    expect(shortcutRes.body).toContain('IconIndex=0');
  });

  it('safely validates and restores a disk-backed SQLite backup while saving a pre-restore snapshot', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stukoapp-restore-test-'));
    const dbPath = path.join(tmpDir, 'data', 'stukoapp.db');
    const backupsDir = path.join(tmpDir, 'backups');

    try {
      ctx = await createApp({ dbPath, backupsDir });
      const { app } = ctx;

      const setupRes = await app.inject({
        method: 'POST',
        url: '/api/setup',
        payload: {
          companyName: 'Stand Alt GmbH',
          username: 'admin',
          password: 'password123',
        },
      });
      const cookie = extractSessionCookie(setupRes.headers['set-cookie']);

      // Download valid snapshot of "Stand Alt GmbH"
      const dl = await app.inject({
        method: 'GET',
        url: '/api/backup/download',
        headers: { cookie },
      });
      expect(dl.statusCode).toBe(200);
      const validBackupBase64 = dl.rawPayload.toString('base64');

      // Mutate live DB to "Stand Neu GmbH"
      await app.inject({
        method: 'PUT',
        url: '/api/settings',
        headers: { cookie },
        payload: { companyName: 'Stand Neu GmbH' },
      });
      const afterEdit = await app.inject({ method: 'GET', url: '/api/status' });
      expect(afterEdit.json().companyName).toBe('Stand Neu GmbH');

      // Reject corrupt / non-SQLite upload without touching live DB
      const badRestore = await app.inject({
        method: 'POST',
        url: '/api/backup/restore',
        headers: { cookie },
        payload: { fileBase64: Buffer.from('not a sqlite db').toString('base64') },
      });
      expect(badRestore.statusCode).toBe(400);
      expect((await app.inject({ method: 'GET', url: '/api/status' })).json().companyName).toBe(
        'Stand Neu GmbH',
      );

      // Restore valid snapshot -> reverts to "Stand Alt GmbH" and creates pre-restore safety backup
      const restoreRes = await app.inject({
        method: 'POST',
        url: '/api/backup/restore',
        headers: { cookie },
        payload: { fileBase64: validBackupBase64 },
      });
      expect(restoreRes.statusCode).toBe(200);
      expect(restoreRes.json().ok).toBe(true);
      expect(restoreRes.json().preRestoreBackup).toMatch(/^stukoapp-before-restore-/);

      const afterRestore = await app.inject({ method: 'GET', url: '/api/status' });
      expect(afterRestore.json().companyName).toBe('Stand Alt GmbH');

      // Verify safety backup exists in backupsDir
      const backupList = await app.inject({
        method: 'GET',
        url: '/api/backup/list',
        headers: { cookie },
      });
      expect(backupList.statusCode).toBe(200);
      expect(
        backupList
          .json()
          .backups.some((b: { filename: string }) =>
            b.filename.startsWith('stukoapp-before-restore-'),
          ),
      ).toBe(true);
    } finally {
      if (ctx) {
        await ctx.app.close();
        ctx = null;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('previews and imports an anonymized Calc V24.03 .ods file with negative-pause sanitization and closing pin', async () => {
    // Build a synthetic, 100% anonymized V24.03 ODS archive in memory
    const padRows = (n: number) =>
      n > 0 ? `<table:table-row table:number-rows-repeated="${n}"><table:table-cell/></table:table-row>` : '';
    const emptyCells = (n: number) =>
      n > 0 ? `<table:table-cell table:number-columns-repeated="${n}"/>` : '';

    const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
  <office:body><office:spreadsheet>
    <table:table table:name="Übersicht">
      <table:table-row>
        <table:table-cell><text:p>Jahr</text:p></table:table-cell>
        <table:table-cell office:date-value="2024-01-01"><text:p>2024</text:p></table:table-cell>
        ${emptyCells(1)}
        <table:table-cell><text:p>Personalnummer</text:p></table:table-cell>
        ${emptyCells(1)}
        <table:table-cell><text:p>305</text:p></table:table-cell>
        ${emptyCells(2)}
        <table:table-cell><text:p>Muster, Clara</text:p></table:table-cell>
        ${emptyCells(6)}
        <table:table-cell><text:p>V24.03</text:p></table:table-cell>
      </table:table-row>
      ${padRows(2)}
      <table:table-row>
        <table:table-cell><text:p>Sollstunden</text:p></table:table-cell>
        <table:table-cell office:value="160" table:number-columns-repeated="13"><text:p>160</text:p></table:table-cell>
      </table:table-row>
      ${padRows(9)}
      <table:table-row>
        <table:table-cell><text:p>Vormonat</text:p></table:table-cell>
        <table:table-cell office:value="50"><text:p>50,00</text:p></table:table-cell>
      </table:table-row>
      ${padRows(4)}
      <table:table-row>
        <table:table-cell><text:p>Gesamt</text:p></table:table-cell>
        ${emptyCells(13)}
        <table:table-cell office:value="42.5"><text:p>42,50</text:p></table:table-cell>
      </table:table-row>
      ${padRows(3)}
      <table:table-row>
        <table:table-cell><text:p>Vormonat</text:p></table:table-cell>
        <table:table-cell office:value="20"><text:p>20,00</text:p></table:table-cell>
      </table:table-row>
      ${padRows(4)}
      <table:table-row>
        <table:table-cell><text:p>Gesamt</text:p></table:table-cell>
        ${emptyCells(13)}
        <table:table-cell office:value="18.25"><text:p>18,25</text:p></table:table-cell>
      </table:table-row>
      ${padRows(1)}
      <table:table-row>
        <table:table-cell><text:p>Regel Auszahlung</text:p></table:table-cell>
        <table:table-cell office:value="160"><text:p>160</text:p></table:table-cell>
      </table:table-row>
      ${padRows(7)}
      <table:table-row>
        <table:table-cell><text:p>Stundenlohn (€)</text:p></table:table-cell>
        <table:table-cell office:value="13.5" table:number-columns-repeated="13"><text:p>13,50</text:p></table:table-cell>
      </table:table-row>
      ${padRows(6)}
      <table:table-row>
        <table:table-cell><text:p>Arbeitstage pro Monat</text:p></table:table-cell>
        ${emptyCells(1)}
        <table:table-cell office:value="20" table:number-columns-repeated="12"><text:p>20</text:p></table:table-cell>
      </table:table-row>
    </table:table>
    <table:table table:name="Januar">
      ${padRows(9)}
      <table:table-row>
        ${emptyCells(1)}
        <table:table-cell office:date-value="2024-01-02"><text:p>Di 02</text:p></table:table-cell>
        <table:table-cell office:time-value="PT07H00M00S"><text:p>7:00</text:p></table:table-cell>
        <table:table-cell office:time-value="PT16H00M00S"><text:p>16:00</text:p></table:table-cell>
        ${emptyCells(1)}
        <table:table-cell office:time-value="PT08H00M00S"><text:p>8:00</text:p></table:table-cell>
      </table:table-row>
      <table:table-row>
        ${emptyCells(1)}
        <table:table-cell office:date-value="2024-01-03"><text:p>Mi 03</text:p></table:table-cell>
        <table:table-cell office:time-value="PT08H00M00S"><text:p>8:00</text:p></table:table-cell>
        <table:table-cell office:time-value="PT12H00M00S"><text:p>12:00</text:p></table:table-cell>
        ${emptyCells(1)}
        <table:table-cell office:time-value="PT06H00M00S"><text:p>6:00</text:p></table:table-cell>
      </table:table-row>
      ${padRows(34)}
      <table:table-row>
        ${emptyCells(4)}
        <table:table-cell office:value="0"><text:p>0</text:p></table:table-cell>
      </table:table-row>
      ${padRows(3)}
      <table:table-row>
        ${emptyCells(4)}
        <table:table-cell office:value="160"><text:p>160</text:p></table:table-cell>
      </table:table-row>
    </table:table>
  </office:spreadsheet></office:body>
</office:document-content>`;

    const zip = new JSZip();
    zip.file('content.xml', contentXml);
    const odsBuf = await zip.generateAsync({ type: 'nodebuffer' });
    const fileBase64 = odsBuf.toString('base64');

    ctx = await createApp({ dbPath: ':memory:' });
    const { app } = ctx;

    const setupRes = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: { companyName: 'Import Test GmbH', username: 'admin', password: 'password123' },
    });
    const cookie = extractSessionCookie(setupRes.headers['set-cookie']);

    // Preview ODS
    const prevRes = await app.inject({
      method: 'POST',
      url: '/api/import/ods/preview',
      headers: { cookie },
      payload: { fileBase64 },
    });
    expect(prevRes.statusCode).toBe(200);
    const prevJson = prevRes.json();
    const preview = prevJson.preview;
    expect(prevJson.suggestedWageGroupId).toBeGreaterThan(0);
    expect(prevJson.suggestedWageGroupEffectiveFrom).toMatch(/^\d{4}-\d{2}$/);
    expect(preview.year).toBe(2024);
    expect(preview.personnelNumber).toBe('305');
    expect(preview.lastName).toBe('Muster');
    expect(preview.firstName).toBe('Clara');
    expect(preview.calcClosingBalances.vacationHours).toBe(42.5);
    expect(preview.calcClosingBalances.overtimeHours).toBe(18.25);
    expect(
      preview.warnings.some(
        (w: { code: string; date?: string }) =>
          w.code === 'NEGATIVE_PAUSE_SHIFT_CLEARED' && w.date === '2024-01-03',
      ),
    ).toBe(true);

    // Commit full_year with Calc closing pinned for 2025 + auto Mindestlohn switch from 2026-11
    const commitRes = await app.inject({
      method: 'POST',
      url: '/api/import/ods/commit',
      headers: { cookie },
      payload: {
        fileBase64,
        mode: 'full_year',
        personnelNumber: '305',
        lastName: 'Muster',
        firstName: 'Clara',
        lockImportedMonths: true,
        pinCalcClosingForNextYear: true,
        wageGroupId: prevJson.suggestedWageGroupId,
        wageGroupEffectiveFrom: '2026-11',
      },
    });
    expect(commitRes.statusCode).toBe(201);
    const empId = commitRes.json().employeeId;

    // 2024 January is locked, has 14h worked, and keeps historical Calc wage (13.50)
    const yr2024 = await app.inject({
      method: 'GET',
      url: `/api/employees/${empId}/years/2024`,
      headers: { cookie },
    });
    expect(yr2024.statusCode).toBe(200);
    expect(yr2024.json().monthLocks[1]).toBe(true);
    expect(yr2024.json().calculation.months[0].totals.workHours).toBe(14);
    expect(yr2024.json().calculation.months[0].contract.hourlyWage).toBe(13.5);
    expect(yr2024.json().calculation.hasErrors).toBe(false);

    // From 2026-11 onward, employee is automatically assigned to Mindestlohn (13.90 EUR)
    const payrollNov2026 = (
      await app.inject({
        method: 'GET',
        url: '/api/payroll/2026/11',
        headers: { cookie },
      })
    ).json();
    const rowNov = payrollNov2026.rows.find(
      (r: { employeeId: number }) => r.employeeId === empId,
    );
    expect(rowNov.wageGroupName).toBe('Mindestlohn');
    expect(rowNov.hourlyWage).toBe(13.9);

    // 2025 starts at exact pinned Calc closing balances (42.5h + 18.25h)
    const yr2025 = await app.inject({
      method: 'GET',
      url: `/api/employees/${empId}/years/2025`,
      headers: { cookie },
    });
    expect(yr2025.statusCode).toBe(200);
    expect(yr2025.json().openingSource).toBe('explicit');
    expect(yr2025.json().calculation.openingBalances.vacationHours).toBe(42.5);
    expect(yr2025.json().calculation.openingBalances.overtimeHours).toBe(18.25);

    // 2025 has prior year 2024 -> manual overwrite via PUT /opening must be blocked (409 PRIOR_YEAR_EXISTS)
    const blockedOverwrite = await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}/years/2025/opening`,
      headers: { cookie },
      payload: { vacationHours: 0, overtimeHours: 0, previousHourlyWage: 13.5 },
    });
    expect(blockedOverwrite.statusCode).toBe(409);
    expect(blockedOverwrite.json().error).toBe('PRIOR_YEAR_EXISTS');

    // Resetting explicit 2025 opening balances switches back to automatic carry-over from 2024
    const resetRes = await app.inject({
      method: 'DELETE',
      url: `/api/employees/${empId}/years/2025/opening`,
      headers: { cookie },
    });
    expect(resetRes.statusCode).toBe(200);

    const yr2025Auto = await app.inject({
      method: 'GET',
      url: `/api/employees/${empId}/years/2025`,
      headers: { cookie },
    });
    expect(yr2025Auto.json().openingSource).toBe('carried_over');
    expect(yr2025Auto.json().calculation.openingBalances.overtimeHours).toBeCloseTo(
      yr2024.json().calculation.closingOvertimeHours,
      2,
    );

    // Skipping an empty intermediate year (2025 has no rows) still carries over from 2024 into 2026!
    const yr2026 = await app.inject({
      method: 'GET',
      url: `/api/employees/${empId}/years/2026`,
      headers: { cookie },
    });
    expect(yr2026.statusCode).toBe(200);
    expect(yr2026.json().openingSource).toBe('carried_over');
    expect(yr2026.json().calculation.openingBalances.overtimeHours).toBeCloseTo(
      yr2024.json().calculation.closingOvertimeHours,
      2,
    );
  });

  it('toggles Windows and Linux autostart entries cleanly via API without touching host files', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stukoapp-autostart-test-'));
    try {
      // 1) Test Windows Startup .vbs generation & cleanup
      const winMgr = new AutostartManager({
        rootDir: path.join(tmpDir, 'StuKoApp'),
        port: 8080,
        platform: 'win32',
        appDataDir: path.join(tmpDir, 'AppData'),
        execPath: 'C:\\StuKoApp\\runtime\\node.exe',
        isDocker: false,
      });
      expect(winMgr.getStatus().enabled).toBe(false);
      const winEnabled = winMgr.setEnabled(true);
      expect(winEnabled.enabled).toBe(true);
      expect(winEnabled.mode).toBe('windows-startup');
      expect(fs.existsSync(winEnabled.targetPath!)).toBe(true);
      expect(fs.readFileSync(winEnabled.targetPath!, 'utf8')).toContain('WScript.Shell');
      expect(winMgr.setEnabled(false).enabled).toBe(false);
      expect(fs.existsSync(winEnabled.targetPath!)).toBe(false);

      // 2) Test Linux systemd user unit via REST API
      const linuxMgr = new AutostartManager({
        rootDir: path.join(tmpDir, 'StuKoApp'),
        port: 8080,
        platform: 'linux',
        homeDir: path.join(tmpDir, 'home'),
        execPath: '/usr/bin/node',
        isDocker: false,
        runSystemctl: false,
      });

      ctx = await createApp({ dbPath: ':memory:', autostartManager: linuxMgr });
      const { app } = ctx;
      const setupRes = await app.inject({
        method: 'POST',
        url: '/api/setup',
        payload: { companyName: 'Autostart GmbH', username: 'admin', password: 'password123' },
      });
      const cookie = extractSessionCookie(setupRes.headers['set-cookie']);

      const st0 = await app.inject({
        method: 'GET',
        url: '/api/system/autostart',
        headers: { cookie },
      });
      expect(st0.statusCode).toBe(200);
      expect(st0.json().enabled).toBe(false);
      expect(st0.json().mode).toBe('linux-systemd-user');

      const st1 = await app.inject({
        method: 'PUT',
        url: '/api/system/autostart',
        headers: { cookie },
        payload: { enabled: true },
      });
      expect(st1.statusCode).toBe(200);
      expect(st1.json().enabled).toBe(true);
      expect(fs.existsSync(st1.json().targetPath)).toBe(true);

      const st2 = await app.inject({
        method: 'PUT',
        url: '/api/system/autostart',
        headers: { cookie },
        payload: { enabled: false },
      });
      expect(st2.statusCode).toBe(200);
      expect(st2.json().enabled).toBe(false);
    } finally {
      if (ctx) {
        await ctx.app.close();
        ctx = null;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('pre-seeds Mindestlohn, resolves wage group raises dynamically, blocks in-use delete, and warns on locked months', async () => {
    ctx = await createApp({ dbPath: ':memory:' });
    const { app } = ctx;

    const setupRes = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: { companyName: 'Lohngruppen GmbH', username: 'admin', password: 'password123' },
    });
    const cookie = extractSessionCookie(setupRes.headers['set-cookie']);

    // 1) Pre-seeded Mindestlohn exists with 2024/2025/2026 German statutory rates
    const list0 = await app.inject({
      method: 'GET',
      url: '/api/wage-groups',
      headers: { cookie },
    });
    expect(list0.statusCode).toBe(200);
    const groups0 = list0.json().wageGroups;
    expect(groups0).toHaveLength(1);
    expect(groups0[0].name).toBe('Mindestlohn');
    expect(groups0[0].rates.map((r: { effectiveFrom: string; hourlyWage: number }) => `${r.effectiveFrom}:${r.hourlyWage}`)).toEqual([
      '2024-01:12.41',
      '2025-01:12.82',
      '2026-01:13.9',
    ]);

    // 2) Create custom wage group with mid-year raise
    const createGroup = await app.inject({
      method: 'POST',
      url: '/api/wage-groups',
      headers: { cookie },
      payload: {
        name: 'Fahrerlohn',
        rates: [
          { effectiveFrom: '2025-01', hourlyWage: 14.0 },
          { effectiveFrom: '2025-07', hourlyWage: 15.0 },
        ],
      },
    });
    expect(createGroup.statusCode).toBe(201);
    const driverGroupId = createGroup.json().wageGroup.id;

    // 3) Assign employee to Fahrerlohn
    const empRes = await app.inject({
      method: 'POST',
      url: '/api/employees',
      headers: { cookie },
      payload: {
        personnelNumber: '401',
        lastName: 'Fahrer',
        firstName: 'Frank',
        initialContract: {
          effectiveFrom: '2025-01',
          targetHours: 160,
          workdaysPerMonth: 20,
          hourlyWage: 0,
          standardPayoutHours: 160,
          wageGroupId: driverGroupId,
        },
      },
    });
    expect(empRes.statusCode).toBe(201);
    const empId = empRes.json().employee.id;

    // 4) Dynamic wage resolution across Jan (14.00) and Jul (15.00)
    const yr2025 = await app.inject({
      method: 'GET',
      url: `/api/employees/${empId}/years/2025`,
      headers: { cookie },
    });
    expect(yr2025.json().calculation.months[0].contract.hourlyWage).toBe(14.0);
    expect(yr2025.json().calculation.months[6].contract.hourlyWage).toBe(15.0);

    // 5) Deleting an in-use group is rejected with 409
    const delInUse = await app.inject({
      method: 'DELETE',
      url: `/api/wage-groups/${driverGroupId}`,
      headers: { cookie },
    });
    expect(delInUse.statusCode).toBe(409);
    expect(delInUse.json().error).toBe('WAGE_GROUP_IN_USE');

    // 6) Lock January, then attempt retroactive wage change -> 409 warning first, then confirm succeeds
    await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}/months/2025/1`,
      headers: { cookie },
      payload: { payoutTargetHours: 160, kugHours: 0, bonusHours: 0, isLocked: true, days: [] },
    });

    const warnRetro = await app.inject({
      method: 'PUT',
      url: `/api/wage-groups/${driverGroupId}`,
      headers: { cookie },
      payload: {
        name: 'Fahrerlohn',
        rates: [
          { effectiveFrom: '2025-01', hourlyWage: 14.5 },
          { effectiveFrom: '2025-07', hourlyWage: 15.5 },
        ],
      },
    });
    expect(warnRetro.statusCode).toBe(409);
    expect(warnRetro.json().error).toBe('LOCKED_MONTHS_AFFECTED');
    expect(warnRetro.json().affectedCount).toBe(1);

    const confirmRetro = await app.inject({
      method: 'PUT',
      url: `/api/wage-groups/${driverGroupId}`,
      headers: { cookie },
      payload: {
        name: 'Fahrerlohn',
        rates: [
          { effectiveFrom: '2025-01', hourlyWage: 14.5 },
          { effectiveFrom: '2025-07', hourlyWage: 15.5 },
        ],
        confirmRetroactive: true,
      },
    });
    expect(confirmRetro.statusCode).toBe(200);

    const yrUpdated = await app.inject({
      method: 'GET',
      url: `/api/employees/${empId}/years/2025`,
      headers: { cookie },
    });
    expect(yrUpdated.json().calculation.months[0].contract.hourlyWage).toBe(14.5);
    expect(yrUpdated.json().calculation.months[6].contract.hourlyWage).toBe(15.5);
  });

  it('checks GitHub releases and safely updates portable files on disk without touching data/', async () => {
    expect(compareSemver('0.2.0', '0.1.3')).toBeGreaterThan(0);
    expect(compareSemver('v0.1.3', '0.1.3')).toBe(0);
    expect(compareSemver('0.1.2', '0.1.3')).toBeLessThan(0);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stukoapp-updater-test-'));
    const installDir = path.join(tmpDir, 'install');
    const stageDir = path.join(tmpDir, 'stage');
    const archivePath = path.join(tmpDir, 'StuKoApp-Linux-x64.tar.gz');

    try {
      // Simulate existing portable installation (v0.1.2) with live SQLite DB
      fs.mkdirSync(path.join(installDir, 'server', 'dist'), { recursive: true });
      fs.mkdirSync(path.join(installDir, 'web', 'dist'), { recursive: true });
      fs.writeFileSync(path.join(installDir, 'package.json'), JSON.stringify({ version: '0.1.2' }));
      fs.writeFileSync(path.join(installDir, 'server', 'dist', 'main.js'), '// old server');
      fs.writeFileSync(path.join(installDir, 'web', 'dist', 'index.html'), 'old ui');

      const dbPath = path.join(installDir, 'data', 'stukoapp.db');
      const backupsDir = path.join(installDir, 'backups');
      const db = new StuKoDatabase(dbPath);
      db.updateSettings({ ...db.getSettings(), companyName: 'Bleibt Erhalten GmbH' });

      // Build a real tar.gz representing release v0.2.0
      fs.mkdirSync(path.join(stageDir, 'StuKoApp', 'server', 'dist'), { recursive: true });
      fs.mkdirSync(path.join(stageDir, 'StuKoApp', 'web', 'dist'), { recursive: true });
      fs.writeFileSync(
        path.join(stageDir, 'StuKoApp', 'package.json'),
        JSON.stringify({ version: '0.2.0' }),
      );
      fs.writeFileSync(path.join(stageDir, 'StuKoApp', 'server', 'dist', 'main.js'), '// new v0.2.0');
      fs.writeFileSync(path.join(stageDir, 'StuKoApp', 'web', 'dist', 'index.html'), 'new v0.2.0 ui');
      execFileSync('tar', ['-czf', archivePath, '-C', stageDir, 'StuKoApp']);
      const tarBytes = fs.readFileSync(archivePath);

      const mockFetch = (async (input: string | URL) => {
        const url = String(input);
        if (url.includes('/releases/latest')) {
          return new Response(
            JSON.stringify({
              tag_name: 'v0.2.0',
              html_url: 'https://github.com/hagdervriese/StuKoApp/releases/tag/v0.2.0',
              body: 'Release notes',
              assets: [
                {
                  name: 'StuKoApp-Linux-x64.tar.gz',
                  browser_download_url:
                    'https://github.com/hagdervriese/StuKoApp/releases/download/v0.2.0/StuKoApp-Linux-x64.tar.gz',
                  size: tarBytes.length,
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(tarBytes, { status: 200 });
      }) as unknown as typeof fetch;

      const check = await checkForGitHubUpdate({
        rootDir: installDir,
        currentVersion: '0.1.2',
        platform: 'linux',
        fetchImpl: mockFetch,
      });
      expect(check.updateAvailable).toBe(true);
      expect(check.canAutoUpdate).toBe(true);
      expect(check.latestVersion).toBe('0.2.0');

      const applied = await applyGitHubUpdate({
        rootDir: installDir,
        backupsDir,
        db,
        currentVersion: '0.1.2',
        platform: 'linux',
        fetchImpl: mockFetch,
      });
      expect(applied.ok).toBe(true);
      expect(applied.updatedTo).toBe('0.2.0');
      expect(applied.preUpdateBackup).toMatch(/^stukoapp-before-update-v0\.2\.0-/);

      // Verify disk files updated AND live database data completely untouched
      expect(JSON.parse(fs.readFileSync(path.join(installDir, 'package.json'), 'utf8')).version).toBe(
        '0.2.0',
      );
      expect(fs.readFileSync(path.join(installDir, 'web', 'dist', 'index.html'), 'utf8')).toBe(
        'new v0.2.0 ui',
      );
      expect(db.getSettings().companyName).toBe('Bleibt Erhalten GmbH');
      db.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('stops a running process via PID file and cleans up stukoapp.pid', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stukoapp-stop-test-'));
    const dataDir = path.join(tmpDir, 'data');
    fs.mkdirSync(dataDir, { recursive: true });

    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 10000);'], {
      stdio: 'ignore',
    });
    try {
      expect(child.pid).toBeTruthy();
      const pidPath = path.join(dataDir, 'stukoapp.pid');
      fs.writeFileSync(pidPath, `${child.pid}\n`, 'utf8');

      const res = await stopStuKoApp({
        rootDir: tmpDir,
        dataDir,
        checkSystemd: false,
        allowProcessScanFallback: false,
      });
      expect(res.stopped).toBe(true);
      expect(res.method).toBe('pidfile');
      expect(res.stoppedPids).toEqual([child.pid]);
      expect(fs.existsSync(pidPath)).toBe(false);

      // Calling stop again when nothing is running returns stopped: false cleanly
      const second = await stopStuKoApp({
        rootDir: tmpDir,
        dataDir,
        checkSystemd: false,
        allowProcessScanFallback: false,
      });
      expect(second.stopped).toBe(false);
      expect(second.method).toBe('none');
    } finally {
      try {
        if (child.pid) process.kill(child.pid, 'SIGKILL');
      } catch {
        // already terminated
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('requires valid admin password to permanently delete an employee and cascades data', async () => {
    ctx = await createApp({ dbPath: ':memory:' });
    const { app } = ctx;

    const setupRes = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: {
        companyName: 'Delete Test GmbH',
        username: 'admin',
        password: 'supersecret123',
        seedDemo: true,
        demoYear: 2025,
      },
    });
    const cookie = extractSessionCookie(setupRes.headers['set-cookie']);

    const listBefore = (
      await app.inject({ method: 'GET', url: '/api/employees', headers: { cookie } })
    ).json().employees;
    expect(listBefore.length).toBeGreaterThan(0);
    const targetId = listBefore[0].id as number;

    // Wrong password -> 403 INVALID_ADMIN_PASSWORD, employee remains
    const wrongRes = await app.inject({
      method: 'DELETE',
      url: `/api/employees/${targetId}`,
      headers: { cookie },
      payload: { adminPassword: 'wrong-password' },
    });
    expect(wrongRes.statusCode).toBe(403);
    expect(wrongRes.json().error).toBe('INVALID_ADMIN_PASSWORD');

    // Empty password -> 403
    const emptyRes = await app.inject({
      method: 'DELETE',
      url: `/api/employees/${targetId}`,
      headers: { cookie },
      payload: { adminPassword: '' },
    });
    expect(emptyRes.statusCode).toBe(403);

    // Valid admin password -> 200 and employee + year data removed
    const okRes = await app.inject({
      method: 'DELETE',
      url: `/api/employees/${targetId}`,
      headers: { cookie },
      payload: { adminPassword: 'supersecret123' },
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json().ok).toBe(true);

    const yrRes = await app.inject({
      method: 'GET',
      url: `/api/employees/${targetId}/years/2025`,
      headers: { cookie },
    });
    expect(yrRes.statusCode).toBe(404);
  });

  it('enforces exit balance rules (blocks positive balance, requires admin password for negative balance)', async () => {
    ctx = await createApp({ dbPath: ':memory:' });
    const { app } = ctx;

    const setupRes = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: {
        companyName: 'Exit Test GmbH',
        username: 'admin',
        password: 'adminpass123',
      },
    });
    const cookie = extractSessionCookie(setupRes.headers['set-cookie']);

    // Create employee with +25h positive opening balance in 2025
    const empRes = await app.inject({
      method: 'POST',
      url: '/api/employees',
      headers: { cookie },
      payload: {
        personnelNumber: '401',
        lastName: 'Austritt',
        firstName: 'Eva',
        openingBalances: {
          year: 2025,
          vacationHours: 10,
          overtimeHours: 15,
          previousHourlyWage: 14,
        },
      },
    });
    expect(empRes.statusCode).toBe(201);
    const empId = empRes.json().employee.id as number;

    // 1) Positive balance (+25h) -> hard block (409 OPEN_POSITIVE_BALANCE_ON_EXIT)
    const posBlock = await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}`,
      headers: { cookie },
      payload: {
        personnelNumber: '401',
        lastName: 'Austritt',
        firstName: 'Eva',
        active: false,
        exitDate: '2025-03-31',
      },
    });
    expect(posBlock.statusCode).toBe(409);
    expect(posBlock.json().error).toBe('OPEN_POSITIVE_BALANCE_ON_EXIT');
    expect(posBlock.json().totalHours).toBe(25);

    // 2) Set opening balance to negative (-10h) in first year (allowed since no prior year exists)
    const negOpen = await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}/years/2025/opening`,
      headers: { cookie },
      payload: { vacationHours: 0, overtimeHours: -10, previousHourlyWage: 14 },
    });
    expect(negOpen.statusCode).toBe(200);

    // Without override -> 409 NEGATIVE_BALANCE_ON_EXIT
    const negBlock = await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}`,
      headers: { cookie },
      payload: {
        personnelNumber: '401',
        lastName: 'Austritt',
        firstName: 'Eva',
        active: false,
        exitDate: '2025-03-31',
      },
    });
    expect(negBlock.statusCode).toBe(409);
    expect(negBlock.json().error).toBe('NEGATIVE_BALANCE_ON_EXIT');

    // With wrong password -> 403 INVALID_ADMIN_PASSWORD
    const negWrongPw = await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}`,
      headers: { cookie },
      payload: {
        personnelNumber: '401',
        lastName: 'Austritt',
        firstName: 'Eva',
        active: false,
        exitDate: '2025-03-31',
        confirmNegativeBalanceExit: true,
        adminPassword: 'wrong',
      },
    });
    expect(negWrongPw.statusCode).toBe(403);

    // With valid admin password -> 200 OK
    const negOk = await app.inject({
      method: 'PUT',
      url: `/api/employees/${empId}`,
      headers: { cookie },
      payload: {
        personnelNumber: '401',
        lastName: 'Austritt',
        firstName: 'Eva',
        active: false,
        exitDate: '2025-03-31',
        confirmNegativeBalanceExit: true,
        adminPassword: 'adminpass123',
      },
    });
    expect(negOk.statusCode).toBe(200);
    expect(negOk.json().employee.active).toBe(false);
  });

  it('prunes automatic backups older than backupRetentionDays while keeping recent and manual snapshots', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stukoapp-retention-test-'));
    const dbPath = path.join(tmpDir, 'data', 'stukoapp.db');
    const backupsDir = path.join(tmpDir, 'backups');
    try {
      const db = new StuKoDatabase(dbPath);
      expect(db.getSettings().backupRetentionDays).toBe(28);
      db.updateSettings({ ...db.getSettings(), backupRetentionDays: 14 });
      expect(db.getSettings().backupRetentionDays).toBe(14);

      fs.mkdirSync(backupsDir, { recursive: true });
      const today = new Date();
      const fmt = (daysAgo: number) =>
        new Date(today.getTime() - daysAgo * 86_400_000).toISOString().slice(0, 10);

      fs.writeFileSync(path.join(backupsDir, `stukoapp-auto-${fmt(0)}.db`), 'new');
      fs.writeFileSync(path.join(backupsDir, `stukoapp-auto-${fmt(10)}.db`), 'within14');
      fs.writeFileSync(path.join(backupsDir, `stukoapp-auto-${fmt(30)}.db`), 'old30');
      fs.writeFileSync(path.join(backupsDir, 'stukoapp-before-restore-2020-01-01.db'), 'safety');

      const removed = db.pruneAutoBackups(backupsDir, 14);
      expect(removed).toBe(1);
      const remaining = fs.readdirSync(backupsDir);
      expect(remaining).toContain(`stukoapp-auto-${fmt(0)}.db`);
      expect(remaining).toContain(`stukoapp-auto-${fmt(10)}.db`);
      expect(remaining).not.toContain(`stukoapp-auto-${fmt(30)}.db`);
      expect(remaining).toContain('stukoapp-before-restore-2020-01-01.db');
      db.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
