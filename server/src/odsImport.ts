import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import {
  calcShiftDurationMinutes,
  calculateYear,
  parseDurationMinutes,
  parseTimeOfDay,
  round2,
  type CompanySettings,
  type DailyEntryInput,
  type MonthInput,
  type MonthlyContractTerms,
  type YearOpeningBalances,
} from '@stukoapp/core';

const MONTH_SHEETS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
] as const;

interface RawCell {
  value?: string;
  dateValue?: string;
  timeValue?: string;
  text: string;
}

type SheetGrid = Map<number, Map<number, RawCell>>;

export type ImportWarningCode =
  | 'NEGATIVE_PAUSE_SHIFT_CLEARED'
  | 'INCOMPLETE_SHIFT_CLEARED'
  | 'NEGATIVE_BONUS_CLAMPED'
  | 'BALANCE_DIFFERENCE_LEGACY_RULES';

export interface OdsImportWarning {
  code: ImportWarningCode;
  date?: string;
  month?: number;
  params?: Record<string, string | number>;
}

export interface ParsedOdsMonth {
  month: number;
  payoutTargetHours: number;
  kugHours: number;
  bonusHours: number;
  hasActivity: boolean;
  days: DailyEntryInput[];
}

export interface ParsedOdsEmployeeData {
  templateVersion: string;
  year: number;
  personnelNumber: string;
  lastName: string;
  firstName: string;
  openingBalances: YearOpeningBalances;
  calcClosingBalances: {
    vacationHours: number;
    overtimeHours: number;
    totalHours: number;
    decemberHourlyWage: number;
  };
  recalculatedBalances: {
    vacationHours: number;
    overtimeHours: number;
    totalHours: number;
  };
  balanceDifferenceHours: number;
  contracts: Array<MonthlyContractTerms & { effectiveFrom: string }>;
  nextYearContract: MonthlyContractTerms & { effectiveFrom: string };
  months: ParsedOdsMonth[];
  filledMonthsCount: number;
  totalDaysImported: number;
  warnings: OdsImportWarning[];
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function extractCellText(cell: Record<string, unknown>): string {
  const p = cell['text:p'];
  if (p === undefined || p === null) return '';
  const collect = (node: unknown): string => {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(collect).join(' ');
    if (node && typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      const parts: string[] = [];
      if ('#text' in obj) parts.push(String(obj['#text']));
      for (const [k, v] of Object.entries(obj)) {
        if (!k.startsWith('@_') && k !== '#text') {
          parts.push(collect(v));
        }
      }
      return parts.join('');
    }
    return '';
  };
  return asArray(p).map(collect).join(' ').trim();
}

function parseSheetGrid(tableNode: Record<string, unknown>, maxRows: number, maxCols: number): SheetGrid {
  const grid: SheetGrid = new Map();
  const rows = asArray(tableNode['table:table-row'] as Record<string, unknown> | Record<string, unknown>[]);
  let rIdx = 0;

  for (const row of rows) {
    if (rIdx >= maxRows) break;
    const rRep = Number(row['@_table:number-rows-repeated'] ?? 1);
    const cells = asArray(row['table:table-cell'] as Record<string, unknown> | Record<string, unknown>[]);
    // Also handle covered-table-cell interleaving? In Calc V24.03 our target cells are standard cells,
    // but using preserveOrder gives exact column indices even when merged/covered cells exist!
    let cIdx = 0;
    const rowMap = new Map<number, RawCell>();

    for (const cell of cells) {
      if (cIdx >= maxCols) break;
      const cRep = Number(cell['@_table:number-columns-repeated'] ?? 1);
      const val = cell['@_office:value'] !== undefined ? String(cell['@_office:value']) : undefined;
      const dateVal =
        cell['@_office:date-value'] !== undefined ? String(cell['@_office:date-value']) : undefined;
      const timeVal =
        cell['@_office:time-value'] !== undefined ? String(cell['@_office:time-value']) : undefined;
      const text = extractCellText(cell);

      if (val !== undefined || dateVal !== undefined || timeVal !== undefined || text.length > 0) {
        const limit = Math.min(cRep, maxCols - cIdx, 16);
        for (let k = 0; k < limit; k++) {
          rowMap.set(cIdx + k, { value: val, dateValue: dateVal, timeValue: timeVal, text });
        }
      }
      cIdx += cRep;
    }

    if (rowMap.size > 0) {
      const limit = Math.min(rRep, maxRows - rIdx, 5);
      for (let k = 0; k < limit; k++) {
        grid.set(rIdx + 1 + k, rowMap);
      }
    }
    rIdx += rRep;
  }

  return grid;
}

/**
 * Parses ordered XML nodes so covered-table-cell elements advance the exact column cursor.
 */
function parseOrderedSheetGrid(
  tableChildren: Array<Record<string, unknown>>,
  maxRows: number,
  maxCols: number,
): SheetGrid {
  const grid: SheetGrid = new Map();
  let rIdx = 0;

  const extractOrderedText = (nodes: unknown): string => {
    if (!Array.isArray(nodes)) return '';
    const out: string[] = [];
    for (const item of nodes) {
      if (typeof item === 'string' || typeof item === 'number') {
        out.push(String(item));
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        if ('#text' in obj) out.push(String(obj['#text']));
        for (const [k, v] of Object.entries(obj)) {
          if (k !== ':@' && k !== '#text') {
            out.push(extractOrderedText(v));
          }
        }
      }
    }
    return out.join('').trim();
  };

  for (const node of tableChildren) {
    if (!('table:table-row' in node)) continue;
    if (rIdx >= maxRows) break;
    const rowAttrs = (node[':@'] as Record<string, string> | undefined) ?? {};
    const rRep = Number(rowAttrs['@_table:number-rows-repeated'] ?? 1);
    const rowChildren = (node['table:table-row'] as Array<Record<string, unknown>>) ?? [];

    let cIdx = 0;
    const rowMap = new Map<number, RawCell>();

    for (const cellNode of rowChildren) {
      if (cIdx >= maxCols) break;
      const isCovered = 'table:covered-table-cell' in cellNode;
      const isCell = 'table:table-cell' in cellNode;
      if (!isCell && !isCovered) continue;

      const attrs = (cellNode[':@'] as Record<string, string> | undefined) ?? {};
      const cRep = Number(attrs['@_table:number-columns-repeated'] ?? 1);

      if (isCell) {
        const val = attrs['@_office:value'];
        const dateVal = attrs['@_office:date-value'];
        const timeVal = attrs['@_office:time-value'];
        const text = extractOrderedText(cellNode['table:table-cell']);

        if (val !== undefined || dateVal !== undefined || timeVal !== undefined || text.length > 0) {
          const limit = Math.min(cRep, maxCols - cIdx, 16);
          for (let k = 0; k < limit; k++) {
            rowMap.set(cIdx + k, { value: val, dateValue: dateVal, timeValue: timeVal, text });
          }
        }
      }
      cIdx += cRep;
    }

    if (rowMap.size > 0) {
      const limit = Math.min(rRep, maxRows - rIdx, 5);
      for (let k = 0; k < limit; k++) {
        grid.set(rIdx + 1 + k, rowMap);
      }
    }
    rIdx += rRep;
  }

  return grid;
}

function getCell(grid: SheetGrid, row: number, col: number): RawCell | undefined {
  return grid.get(row)?.get(col);
}

function getOptionalNumber(grid: SheetGrid, row: number, col: number): number | null {
  const c = getCell(grid, row, col);
  if (!c) return null;
  if (c.value !== undefined && c.value.trim() !== '') {
    const n = Number(c.value);
    if (!Number.isNaN(n)) return n;
  }
  const normalized = c.text.replace(/[€\s.]/g, '').replace(',', '.');
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

function getNumber(grid: SheetGrid, row: number, col: number, fallback = 0): number {
  return getOptionalNumber(grid, row, col) ?? fallback;
}

interface OverviewRowMap {
  sollRow: number;
  vacOpeningRow: number;
  vacClosingRow: number;
  otOpeningRow: number;
  otClosingRow: number;
  standardPayoutRow: number;
  wageRow: number;
  workdaysRow: number;
}

function findOverviewRows(overview: SheetGrid): OverviewRowMap {
  let sollRow: number | null = null;
  let vacStartRow: number | null = null;
  let otStartRow: number | null = null;
  let vacOpeningRow: number | null = null;
  let vacClosingRow: number | null = null;
  let otOpeningRow: number | null = null;
  let otClosingRow: number | null = null;
  let standardPayoutRow: number | null = null;
  let wageRow: number | null = null;
  let workdaysRow: number | null = null;

  for (let r = 2; r <= 55; r++) {
    const label = (getCell(overview, r, 0)?.text ?? '').toLowerCase();
    if (!label) continue;
    if (sollRow === null && label.includes('sollstunden')) sollRow = r;
    if (vacStartRow === null && label.includes('urlaubskonto')) vacStartRow = r;
    if (otStartRow === null && (label.includes('überstundenkonto') || label.includes('ueberstundenkonto'))) {
      otStartRow = r;
    }
    if (standardPayoutRow === null && label.includes('regel auszahlung')) standardPayoutRow = r;
    if (wageRow === null && label.includes('stundenlohn')) wageRow = r;
    if (workdaysRow === null && label.includes('arbeitstage pro monat')) workdaysRow = r;
  }

  if (vacStartRow !== null) {
    const end = otStartRow ?? vacStartRow + 10;
    for (let r = vacStartRow + 1; r < end; r++) {
      const label = (getCell(overview, r, 0)?.text ?? '').toLowerCase();
      if (vacOpeningRow === null && label.includes('vormonat')) vacOpeningRow = r;
      if (vacClosingRow === null && label.includes('gesamt')) vacClosingRow = r;
    }
  }

  if (otStartRow !== null) {
    const end = Math.min(55, otStartRow + 10);
    for (let r = otStartRow + 1; r <= end; r++) {
      const label = (getCell(overview, r, 0)?.text ?? '').toLowerCase();
      if (otOpeningRow === null && label.includes('vormonat')) otOpeningRow = r;
      if (otClosingRow === null && label.includes('gesamt')) otClosingRow = r;
    }
  }

  return {
    sollRow: sollRow ?? 4,
    vacOpeningRow: vacOpeningRow ?? 14,
    vacClosingRow: vacClosingRow ?? 19,
    otOpeningRow: otOpeningRow ?? 23,
    otClosingRow: otClosingRow ?? 28,
    standardPayoutRow: standardPayoutRow ?? 30,
    wageRow: wageRow ?? 38,
    workdaysRow: workdaysRow ?? 45,
  };
}

function parseIsoTimeToMinutes(raw?: string): number | null {
  if (!raw) return null;
  const match = /^(-)?PT(\d+)H(\d+)M(?:(\d+(?:\.\d+)?)S)?$/.exec(raw.trim());
  if (!match) return null;
  const sign = match[1] ? -1 : 1;
  const hours = Number(match[2]);
  const mins = Number(match[3]);
  const secs = match[4] ? Number(match[4]) : 0;
  return sign * Math.round(hours * 60 + mins + secs / 60);
}

function getTimeOfDayMinutes(grid: SheetGrid, row: number, col: number): number | null {
  const c = getCell(grid, row, col);
  if (!c) return null;
  const fromIso = parseIsoTimeToMinutes(c.timeValue);
  if (fromIso !== null && fromIso >= 0 && fromIso < 24 * 60) {
    return fromIso;
  }
  if (c.text) {
    return parseTimeOfDay(c.text);
  }
  return null;
}

function getDurationMinutes(grid: SheetGrid, row: number, col: number): number {
  const c = getCell(grid, row, col);
  if (!c) return 0;
  const fromIso = parseIsoTimeToMinutes(c.timeValue);
  if (fromIso !== null) return Math.max(0, fromIso);
  if (c.text) {
    const parsed = parseDurationMinutes(c.text);
    if (parsed !== null) return Math.max(0, parsed);
  }
  return 0;
}

function splitEmployeeName(rawName: string): { lastName: string; firstName: string } {
  const trimmed = rawName.trim();
  if (!trimmed) return { lastName: '', firstName: '' };
  if (trimmed.includes(',')) {
    const [last, ...rest] = trimmed.split(',');
    return {
      lastName: (last ?? '').trim(),
      firstName: rest.join(',').trim(),
    };
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) {
    return { lastName: parts[0]!, firstName: '' };
  }
  return {
    firstName: parts.slice(0, -1).join(' '),
    lastName: parts[parts.length - 1]!,
  };
}

function extractYear(grid: SheetGrid): number | null {
  const cell = getCell(grid, 1, 1); // B1
  if (!cell) return null;
  if (cell.dateValue) {
    const y = Number(cell.dateValue.slice(0, 4));
    if (y >= 2000 && y <= 2100) return y;
  }
  const fromText = Number(cell.text.trim());
  if (fromText >= 2000 && fromText <= 2100) return fromText;
  if (cell.value) {
    const n = Number(cell.value);
    if (n >= 2000 && n <= 2100) return Math.round(n);
  }
  return null;
}

/**
 * Parses a LibreOffice Calc StuKo spreadsheet (.ods, V24.03 layout) from a Buffer.
 * Performs non-payroll-affecting sanitization (e.g. clearing shift start/end on
 * negative-pause rows while keeping net work hours identical) and compares Calc's
 * closing balances with StuKoApp's calculation.
 */
export async function parseStuKoOds(
  buffer: Buffer,
  settings: CompanySettings,
): Promise<ParsedOdsEmployeeData> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('INVALID_ODS_ARCHIVE');
  }

  const contentFile = zip.file('content.xml');
  if (!contentFile) {
    throw new Error('INVALID_ODS_ARCHIVE');
  }
  const xmlText = await contentFile.async('string');

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    preserveOrder: true,
    trimValues: false,
    parseTagValue: false,
  });

  const orderedDoc = parser.parse(xmlText) as Array<Record<string, unknown>>;
  const sheets = new Map<string, SheetGrid>();

  const findTables = (nodes: unknown): void => {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      const obj = node as Record<string, unknown>;
      if ('table:table' in obj) {
        const attrs = (obj[':@'] as Record<string, string> | undefined) ?? {};
        const name = attrs['@_table:name'];
        if (name === 'Übersicht' || (MONTH_SHEETS as readonly string[]).includes(name ?? '')) {
          const maxRows = name === 'Übersicht' ? 50 : 65;
          sheets.set(
            name!,
            parseOrderedSheetGrid(obj['table:table'] as Array<Record<string, unknown>>, maxRows, 17),
          );
        }
      } else {
        for (const [k, v] of Object.entries(obj)) {
          if (k !== ':@' && k !== '#text') findTables(v);
        }
      }
    }
  };

  findTables(orderedDoc);

  // Fallback unused helper reference avoided — keep module clean
  void parseSheetGrid;

  const overview = sheets.get('Übersicht');
  if (!overview) {
    throw new Error('UNSUPPORTED_ODS_FORMAT');
  }

  // Verify recognizable V24.03 overview labels
  const a1 = (getCell(overview, 1, 0)?.text ?? '').toLowerCase();
  const d1 = (getCell(overview, 1, 3)?.text ?? '').toLowerCase();
  if (!a1.includes('jahr') && !d1.includes('personalnummer')) {
    throw new Error('UNSUPPORTED_ODS_FORMAT');
  }

  const year = extractYear(overview);
  if (!year) {
    throw new Error('MISSING_YEAR_IN_ODS');
  }

  const personnelNumber = (getCell(overview, 1, 5)?.text ?? '').trim();
  const rawName = (getCell(overview, 1, 8)?.text ?? '').trim();
  const { lastName, firstName } = splitEmployeeName(rawName);
  const templateVersion = (getCell(overview, 1, 15)?.text ?? '').trim() || 'V24';

  const rows = findOverviewRows(overview);
  const standardPayout = getNumber(
    overview,
    rows.standardPayoutRow,
    1,
    getNumber(overview, rows.sollRow, 1, 160),
  );
  const openingBalances: YearOpeningBalances = {
    vacationHours: round2(getNumber(overview, rows.vacOpeningRow, 1, 0)),
    overtimeHours: round2(getNumber(overview, rows.otOpeningRow, 1, 0)),
    previousHourlyWage: round2(getNumber(overview, rows.wageRow, 1, 0)),
  };

  // Extract monthly contract parameters (Jan..Dec -> cols 2..13) and deduplicate into history
  const monthlyContracts: MonthlyContractTerms[] = [];
  const contracts: Array<MonthlyContractTerms & { effectiveFrom: string }> = [];

  for (let m = 1; m <= 12; m++) {
    const col = m + 1; // C=2 for Jan .. N=13 for Dec
    const targetHours = round2(
      getNumber(overview, rows.sollRow, col, getNumber(overview, rows.sollRow, 1, 160)),
    );
    const workdaysPerMonth = round2(getNumber(overview, rows.workdaysRow, col, 20)) || 20;
    const hourlyWage = round2(
      getNumber(overview, rows.wageRow, col, openingBalances.previousHourlyWage),
    );
    const terms: MonthlyContractTerms = {
      targetHours,
      workdaysPerMonth,
      hourlyWage,
      standardPayoutHours: round2(standardPayout || targetHours),
    };
    monthlyContracts.push(terms);

    const prev = contracts[contracts.length - 1];
    if (
      !prev ||
      prev.targetHours !== terms.targetHours ||
      prev.workdaysPerMonth !== terms.workdaysPerMonth ||
      prev.hourlyWage !== terms.hourlyWage
    ) {
      contracts.push({
        ...terms,
        effectiveFrom: `${year}-${String(m).padStart(2, '0')}`,
      });
    }
  }

  const decContract = monthlyContracts[11]!;
  const nextYearContract = {
    ...decContract,
    effectiveFrom: `${year + 1}-01`,
  };

  const rawCalcClosingVacation =
    getOptionalNumber(overview, rows.vacClosingRow, 14) ??
    getOptionalNumber(overview, rows.vacClosingRow, 13);
  const rawCalcClosingOvertime =
    getOptionalNumber(overview, rows.otClosingRow, 14) ??
    getOptionalNumber(overview, rows.otClosingRow, 13);

  // Parse all 12 monthly sheets
  const warnings: OdsImportWarning[] = [];
  const months: ParsedOdsMonth[] = [];
  const monthInputsForCalc: MonthInput[] = [];
  let filledMonthsCount = 0;
  let totalDaysImported = 0;

  for (let m = 1; m <= 12; m++) {
    const sheet = sheets.get(MONTH_SHEETS[m - 1]!);
    const days: DailyEntryInput[] = [];
    let payoutTargetHours = 0;
    let kugHours = 0;
    let bonusHours = 0;

    if (sheet) {
      payoutTargetHours = round2(Math.max(0, getNumber(sheet, 50, 4, 0)));
      kugHours = round2(Math.max(0, getNumber(sheet, 46, 4, 0)));
      const rawBonus = getNumber(sheet, 59, 4, 0);
      if (rawBonus < 0) {
        warnings.push({
          code: 'NEGATIVE_BONUS_CLAMPED',
          month: m,
          params: { rawBonus: round2(rawBonus) },
        });
        bonusHours = 0;
      } else {
        bonusHours = round2(rawBonus);
      }

      for (let r = 10; r <= 40; r++) {
        const dateCell = getCell(sheet, r, 1);
        const isoDate = dateCell?.dateValue;
        if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) continue;

        let startMin = getTimeOfDayMinutes(sheet, r, 2);
        let endMin = getTimeOfDayMinutes(sheet, r, 3);
        const workMin = getDurationMinutes(sheet, r, 5);
        const isVacation = (getCell(sheet, r, 7)?.text ?? '').trim().toUpperCase() === 'U';
        const isSick = (getCell(sheet, r, 9)?.text ?? '').trim().toUpperCase() === 'K';
        const holidayMin = getDurationMinutes(sheet, r, 11);

        // Non-payroll-affecting sanitization of faulty timestamps
        if ((startMin !== null) !== (endMin !== null)) {
          warnings.push({
            code: 'INCOMPLETE_SHIFT_CLEARED',
            date: isoDate,
            month: m,
          });
          startMin = null;
          endMin = null;
        } else if (startMin !== null && endMin !== null) {
          const dur = calcShiftDurationMinutes(startMin, endMin);
          if (workMin > dur) {
            warnings.push({
              code: 'NEGATIVE_PAUSE_SHIFT_CLEARED',
              date: isoDate,
              month: m,
              params: {
                pauseMinutes: dur - workMin,
                workMinutes: workMin,
              },
            });
            startMin = null;
            endMin = null;
          }
        }

        if (
          startMin !== null ||
          endMin !== null ||
          workMin > 0 ||
          isVacation ||
          isSick ||
          holidayMin > 0
        ) {
          days.push({
            date: isoDate,
            shiftStartMinutes: startMin,
            shiftEndMinutes: endMin,
            workMinutes: workMin,
            isVacation,
            isSick,
            holidayMinutes: holidayMin,
          });
          totalDaysImported += 1;
        }
      }
    }

    const hasActivity = payoutTargetHours > 0 || kugHours > 0 || bonusHours > 0 || days.length > 0;
    if (hasActivity) filledMonthsCount += 1;

    months.push({
      month: m,
      payoutTargetHours,
      kugHours,
      bonusHours,
      hasActivity,
      days,
    });

    monthInputsForCalc.push({
      year,
      month: m,
      contract: monthlyContracts[m - 1]!,
      payoutTargetHours,
      kugHours,
      bonusHours,
      days,
    });
  }

  // Run StuKoApp calculation engine to compare balances transparently
  const recalculated = calculateYear(year, openingBalances, monthInputsForCalc, settings);
  const recalculatedBalances = {
    vacationHours: round2(recalculated.closingVacationHours),
    overtimeHours: round2(recalculated.closingOvertimeHours),
    totalHours: round2(recalculated.closingTotalHours),
  };

  // Use Calc's cached closing values when present; if a sheet omitted cached formula values,
  // fall back to recalculated closing balances so year+1 is never pinned to 0 by mistake.
  const calcClosingVacation = round2(rawCalcClosingVacation ?? recalculatedBalances.vacationHours);
  const calcClosingOvertime = round2(rawCalcClosingOvertime ?? recalculatedBalances.overtimeHours);
  const calcClosingBalances = {
    vacationHours: calcClosingVacation,
    overtimeHours: calcClosingOvertime,
    totalHours: round2(calcClosingVacation + calcClosingOvertime),
    decemberHourlyWage: decContract.hourlyWage,
  };

  const balanceDifferenceHours = round2(
    recalculatedBalances.totalHours - calcClosingBalances.totalHours,
  );

  if (Math.abs(balanceDifferenceHours) >= 0.01) {
    warnings.push({
      code: 'BALANCE_DIFFERENCE_LEGACY_RULES',
      params: {
        calcTotal: calcClosingBalances.totalHours,
        appTotal: recalculatedBalances.totalHours,
        diff: balanceDifferenceHours,
      },
    });
  }

  return {
    templateVersion,
    year,
    personnelNumber,
    lastName,
    firstName,
    openingBalances,
    calcClosingBalances,
    recalculatedBalances,
    balanceDifferenceHours,
    contracts,
    nextYearContract,
    months,
    filledMonthsCount,
    totalDaysImported,
    warnings,
  };
}
