import ExcelJS from 'exceljs';
import { decimalHoursToMinutes, formatMinutesAsHHMM, round2, type Locale } from '@stukoapp/core';
import { formatDecimal, getMonthName, getTranslations } from '@stukoapp/i18n';
import type { PayrollMonthResponse } from './service.js';

function escapeCsvField(value: string, delimiter: string): string {
  if (value.includes(delimiter) || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Exports the monthly payroll summary ("green header") as UTF-8 BOM CSV
 * so Microsoft Excel on Windows displays umlauts correctly.
 */
export function buildPayrollCsv(data: PayrollMonthResponse, locale: Locale): string {
  const t = getTranslations(locale);
  const sep = locale === 'de' ? ';' : ',';

  const headers = [
    t.common.personnelNumberShort,
    t.common.name,
    `${t.payroll.lohn} (hh:mm)`,
    `${t.payroll.lohn} (h)`,
    `${t.payroll.zeitkonto} (hh:mm)`,
    `${t.payroll.zeitkonto} (h)`,
    `${t.payroll.night} (hh:mm)`,
    `${t.payroll.sick} (hh:mm)`,
    `${t.payroll.holiday} (hh:mm)`,
    `${t.payroll.surchargesTotal} (${data.currency})`,
  ];

  const lines = [headers.map((h) => escapeCsvField(h, sep)).join(sep)];

  for (const row of data.rows) {
    const p = row.payroll;
    const cols = [
      row.personnelNumber,
      `${row.lastName}, ${row.firstName}`,
      formatMinutesAsHHMM(decimalHoursToMinutes(p.lohnHours)),
      formatDecimal(round2(p.lohnHours), locale),
      formatMinutesAsHHMM(decimalHoursToMinutes(p.zeitkontoHours)),
      formatDecimal(round2(p.zeitkontoHours), locale),
      formatMinutesAsHHMM(decimalHoursToMinutes(p.nightHours)),
      formatMinutesAsHHMM(decimalHoursToMinutes(p.sickHours)),
      formatMinutesAsHHMM(decimalHoursToMinutes(p.holidayHours)),
      formatDecimal(p.totalBonusAmount, locale),
    ];
    lines.push(cols.map((c) => escapeCsvField(c, sep)).join(sep));
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Exports the monthly payroll summary as a formatted Excel workbook (.xlsx)
 * with the iconic green payroll header bar (#BBE33D).
 */
export async function buildPayrollExcelBuffer(
  data: PayrollMonthResponse,
  locale: Locale,
): Promise<Buffer> {
  const t = getTranslations(locale);
  const monthLabel = `${getMonthName(data.month, locale)} ${data.year}`;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'StuKoApp';
  wb.created = new Date();

  const sheet = wb.addWorksheet(`${t.payroll.sectionTitle} ${data.month}-${data.year}`);

  // Title row
  sheet.mergeCells('A1:J1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = `${data.companyName || 'StuKoApp'} — ${t.payroll.sectionTitle} (${monthLabel})`;
  titleCell.font = { bold: true, size: 13 };
  sheet.getRow(1).height = 24;

  // Green header row matching original Calc color (#BBE33D)
  const headerRow = sheet.getRow(3);
  headerRow.values = [
    t.common.personnelNumberShort,
    t.common.name,
    `${t.payroll.lohn} (hh:mm)`,
    `${t.payroll.lohn} (h)`,
    `${t.payroll.zeitkonto} (hh:mm)`,
    `${t.payroll.zeitkonto} (h)`,
    `${t.payroll.night} (hh:mm)`,
    `${t.payroll.sick} (hh:mm)`,
    `${t.payroll.holiday} (hh:mm)`,
    `${t.payroll.surchargesTotal} (${data.currency})`,
  ];
  headerRow.font = { bold: true };
  headerRow.height = 20;
  headerRow.eachCell((cell, colNumber) => {
    cell.alignment = {
      horizontal: colNumber <= 2 ? 'left' : 'right',
      vertical: 'middle',
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFBBE33D' },
    };
    cell.border = {
      top: { style: 'thin' },
      bottom: { style: 'thin' },
      left: { style: 'thin' },
      right: { style: 'thin' },
    };
  });

  for (const row of data.rows) {
    const p = row.payroll;
    const r = sheet.addRow([
      row.personnelNumber,
      `${row.lastName}, ${row.firstName}`,
      formatMinutesAsHHMM(decimalHoursToMinutes(p.lohnHours)),
      round2(p.lohnHours),
      formatMinutesAsHHMM(decimalHoursToMinutes(p.zeitkontoHours)),
      round2(p.zeitkontoHours),
      formatMinutesAsHHMM(decimalHoursToMinutes(p.nightHours)),
      formatMinutesAsHHMM(decimalHoursToMinutes(p.sickHours)),
      formatMinutesAsHHMM(decimalHoursToMinutes(p.holidayHours)),
      p.totalBonusAmount,
    ]);
    r.eachCell((cell, colNumber) => {
      cell.alignment = {
        horizontal: colNumber <= 2 ? 'left' : 'right',
        vertical: 'middle',
      };
    });
    r.getCell(4).numFmt = '0.00';
    r.getCell(6).numFmt = '0.00';
    r.getCell(10).numFmt = '#,##0.00';
  }

  // Totals row
  const tot = data.totals;
  const totalRow = sheet.addRow([
    '',
    t.common.total,
    formatMinutesAsHHMM(decimalHoursToMinutes(tot.lohnHours)),
    round2(tot.lohnHours),
    formatMinutesAsHHMM(decimalHoursToMinutes(tot.zeitkontoHours)),
    round2(tot.zeitkontoHours),
    formatMinutesAsHHMM(decimalHoursToMinutes(tot.nightHours)),
    formatMinutesAsHHMM(decimalHoursToMinutes(tot.sickHours)),
    formatMinutesAsHHMM(decimalHoursToMinutes(tot.holidayHours)),
    tot.totalBonusAmount,
  ]);
  totalRow.font = { bold: true };
  totalRow.height = 20;
  totalRow.getCell(4).numFmt = '0.00';
  totalRow.getCell(6).numFmt = '0.00';
  totalRow.getCell(10).numFmt = '#,##0.00';
  totalRow.eachCell((cell, colNumber) => {
    cell.alignment = {
      horizontal: colNumber <= 2 ? 'left' : 'right',
      vertical: 'middle',
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFEEEEEE' },
    };
    cell.border = { top: { style: 'double' }, bottom: { style: 'thin' } };
  });

  sheet.columns = [
    { width: 10 },
    { width: 28 },
    { width: 14 },
    { width: 12 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 15 },
    { width: 18 },
  ];

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
