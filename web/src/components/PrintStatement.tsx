import {
  daysInMonth,
  decimalHoursToMinutes,
  formatMinutesAsHHMM,
  formatTimeOfDay,
  round2,
  toIsoDate,
  type CompanySettings,
  type HolidayDefinition,
  type Locale,
  type MonthCalculationResult,
} from '@stukoapp/core';
import {
  formatCurrency,
  formatDecimal,
  formatMonthNotice,
  getHolidayName,
  getMonthName,
  getTranslations,
} from '@stukoapp/i18n';
import type { EmployeeItem } from '../api.js';

interface PrintStatementProps {
  employee: EmployeeItem;
  monthResult: MonthCalculationResult;
  settings: CompanySettings;
  holidays: HolidayDefinition[];
  locale: Locale;
  reconciliationOk: boolean;
}

const WEEKDAYS_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function PrintStatement({
  employee,
  monthResult,
  settings,
  holidays,
  locale,
  reconciliationOk,
}: PrintStatementProps) {
  const t = getTranslations(locale);
  const monthLabel = `${getMonthName(monthResult.month, locale)} ${monthResult.year}`;
  const nowStr = new Date().toLocaleString(locale === 'de' ? 'de-DE' : 'en-US');
  const dayCount = daysInMonth(monthResult.year, monthResult.month);
  const daysByDate = new Map(monthResult.days.map((d) => [d.date, d]));
  const holidaysByDate = new Map(holidays.map((h) => [h.date, h]));
  const weekdays = locale === 'de' ? WEEKDAYS_DE : WEEKDAYS_EN;

  const fullName = `${employee.lastName}, ${employee.firstName}`;
  const vac = monthResult.vacationAccount;
  const ot = monthResult.overtimeAccount;
  const p = monthResult.payout;
  const s = monthResult.surcharges;

  return (
    <div className="print-statement-bundle">
      {/* PAGE 1: Arbeitszeitnachweis / Working-Time Statement */}
      <section className="print-page">
        <div className="print-header">
          <div>
            <h1>{t.timesheet.pageTitle}</h1>
            <div className="print-sub">{settings.companyName || 'StuKoApp'}</div>
            <div className="print-sub">
              <strong>
                {t.common.employee}: {employee.personnelNumber} – {fullName} –{' '}
                {formatDecimal(round2(monthResult.totalAccountBalance), locale)} h
              </strong>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '12pt', fontWeight: 700 }}>{monthLabel}</div>
            <div className="print-sub">
              {t.common.createdAt}: {nowStr}
            </div>
            <div className="print-sub">
              {t.common.status}: {reconciliationOk ? t.common.ok : t.common.error}
            </div>
          </div>
        </div>

        <table className="print-table">
          <thead>
            <tr>
              <th>{t.common.date}</th>
              <th className="center">{t.timesheet.start}</th>
              <th className="center">{t.timesheet.end}</th>
              <th className="center">{t.timesheet.pause}</th>
              <th className="center">{t.timesheet.work}</th>
              <th className="center">{t.timesheet.vacation}</th>
              <th className="center">U</th>
              <th className="center">{t.timesheet.sick}</th>
              <th className="center">K</th>
              <th className="center">{t.timesheet.night}</th>
              <th className="center">{t.timesheet.holiday}</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: dayCount }, (_, i) => {
              const dayNum = i + 1;
              const iso = toIsoDate(monthResult.year, monthResult.month, dayNum);
              const dow = new Date(Date.UTC(monthResult.year, monthResult.month - 1, dayNum)).getUTCDay();
              const d = daysByDate.get(iso);
              const hol = holidaysByDate.get(iso);
              return (
                <tr key={iso}>
                  <td>
                    {weekdays[dow]} {String(dayNum).padStart(2, '0')}
                    {hol ? ` (${getHolidayName(hol.key, locale, hol.customName)})` : ''}
                  </td>
                  <td className="center">
                    {d?.shiftStartMinutes != null ? formatTimeOfDay(d.shiftStartMinutes) : ''}
                  </td>
                  <td className="center">
                    {d?.shiftEndMinutes != null ? formatTimeOfDay(d.shiftEndMinutes) : ''}
                  </td>
                  <td className="center">
                    {d && d.shiftDurationMinutes > 0 ? formatMinutesAsHHMM(d.pauseMinutes) : ''}
                  </td>
                  <td className="center">
                    {d && d.workMinutes > 0 ? formatMinutesAsHHMM(d.workMinutes) : ''}
                  </td>
                  <td className="center">
                    {d && d.vacationMinutes > 0 ? formatMinutesAsHHMM(d.vacationMinutes) : ''}
                  </td>
                  <td className="center">{d?.isVacation ? 'U' : ''}</td>
                  <td className="center">
                    {d && d.sickMinutes > 0 ? formatMinutesAsHHMM(d.sickMinutes) : ''}
                  </td>
                  <td className="center">{d?.isSick ? 'K' : ''}</td>
                  <td className="center">
                    {d && d.nightBonusMinutes > 0 ? formatMinutesAsHHMM(d.nightBonusMinutes) : ''}
                  </td>
                  <td className="center">
                    {d && d.holidayMinutes > 0 ? formatMinutesAsHHMM(d.holidayMinutes) : ''}
                  </td>
                </tr>
              );
            })}
            <tr style={{ fontWeight: 700, background: '#eee' }}>
              <td colSpan={4}>{t.common.total}</td>
              <td className="center">{formatMinutesAsHHMM(monthResult.totals.workMinutes)}</td>
              <td className="center">
                {formatMinutesAsHHMM(decimalHoursToMinutes(p.vacationHours))}
              </td>
              <td />
              <td className="center">
                {formatMinutesAsHHMM(decimalHoursToMinutes(p.sickHours))}
              </td>
              <td />
              <td className="center">{formatMinutesAsHHMM(monthResult.totals.nightBonusMinutes)}</td>
              <td className="center">{formatMinutesAsHHMM(monthResult.totals.holidayMinutes)}</td>
            </tr>
          </tbody>
        </table>

        <div className="print-summary-cols">
          <div className="print-box">
            <h3>{t.timesheet.payoutSection}</h3>
            <div className="print-kv">
              <span>{t.timesheet.overtime}</span>
              <span>{formatDecimal(round2(p.overtimeHours), locale)}</span>
            </div>
            <div className="print-kv">
              <span>{t.timesheet.kug}</span>
              <span>{formatDecimal(round2(p.kugHours), locale)}</span>
            </div>
            <div className="print-kv">
              <span>
                {t.timesheet.vacation}
                {p.vacationDays > 0 ? ` (${p.vacationDays} ${t.common.days})` : ''}
              </span>
              <span>{formatDecimal(round2(p.vacationHours), locale)}</span>
            </div>
            <div className="print-kv">
              <span>
                {t.timesheet.sick}
                {p.sickDays > 0 ? ` (${p.sickDays} ${t.common.days})` : ''}
              </span>
              <span>{formatDecimal(round2(p.sickHours), locale)}</span>
            </div>
            <div className="print-kv">
              <span>{t.timesheet.workedHours}</span>
              <span>{formatDecimal(round2(p.workedHours), locale)}</span>
            </div>
            <div className="print-kv total">
              <span>{t.common.total}</span>
              <span>{formatDecimal(round2(p.targetHours), locale)}</span>
            </div>
          </div>

          <div>
            <div className="print-box">
              <h3>
                {t.timesheet.surchargesSection} ({settings.currency})
              </h3>
              <div className="print-kv">
                <span>
                  {t.timesheet.night} ({formatDecimal(round2(monthResult.totals.nightBonusHours), locale)} h ×{' '}
                  {formatCurrency(s.nightRatePerHour, locale, settings.currency)})
                </span>
                <span>{formatCurrency(s.nightBonusAmount, locale, settings.currency)}</span>
              </div>
              <div className="print-kv">
                <span>
                  {t.timesheet.holiday} ({formatDecimal(round2(monthResult.totals.holidayHours), locale)} h ×{' '}
                  {formatCurrency(s.holidayRatePerHour, locale, settings.currency)})
                </span>
                <span>{formatCurrency(s.holidayBonusAmount, locale, settings.currency)}</span>
              </div>
              <div className="print-kv total">
                <span>{t.common.total}</span>
                <span>{formatCurrency(s.totalBonusAmount, locale, settings.currency)}</span>
              </div>
            </div>

            <div className="print-box">
              <h3>{t.timesheet.accountSection}</h3>
              <div className="print-kv">
                <span>{t.timesheet.toHourAccount}</span>
                <span>{formatDecimal(round2(ot.earned), locale)}</span>
              </div>
              <div className="print-kv">
                <span>{t.timesheet.bonus}</span>
                <span>{formatDecimal(round2(ot.bonus), locale)}</span>
              </div>
            </div>
          </div>
        </div>

        {monthResult.notices.length > 0 && (
          <div style={{ marginTop: 6, fontSize: '8.5pt' }}>
            {monthResult.notices.map((n) => (
              <div key={n.code}>{formatMonthNotice(n, locale)}</div>
            ))}
          </div>
        )}

        <div className="print-signature">
          <div className="print-signature-line">{t.common.signatureLine}</div>
        </div>
      </section>

      {/* PAGE 2: Kontoauszug / Employee Hour-Account Statement */}
      <section className="print-page">
        <div className="print-header">
          <div>
            <h1>{t.statement.pageTitle}</h1>
            <div className="print-sub">{settings.companyName || 'StuKoApp'}</div>
            <div className="print-sub">
              <strong>
                {t.common.employee}: {employee.personnelNumber} – {fullName}
              </strong>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '12pt', fontWeight: 700 }}>{monthLabel}</div>
            <div className="print-sub">
              {t.common.asOf}: {nowStr}
            </div>
          </div>
        </div>

        <div className="print-box">
          <h3>{t.statement.payoutTitle}</h3>
          <div className="print-kv">
            <span>{t.timesheet.overtime}</span>
            <span>{formatDecimal(round2(p.overtimeHours), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.statement.kugFull}</span>
            <span>{formatDecimal(round2(p.kugHours), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.timesheet.vacation}</span>
            <span>{formatDecimal(round2(p.vacationHours), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.timesheet.sick}</span>
            <span>{formatDecimal(round2(p.sickHours), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.timesheet.workedHours}</span>
            <span>{formatDecimal(round2(p.workedHours), locale)} h</span>
          </div>
          <div className="print-kv total">
            <span>{t.common.total}</span>
            <span>{formatDecimal(round2(p.targetHours), locale)} h</span>
          </div>
        </div>

        <div className="print-box">
          <h3>{t.statement.vacationTitle}</h3>
          <div className="print-kv">
            <span>{t.common.previousMonth}</span>
            <span>{formatDecimal(round2(vac.previousBalance), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.statement.accrual}</span>
            <span>{formatDecimal(round2(vac.accrual), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.statement.paidOut}</span>
            <span>{formatDecimal(round2(vac.hoursTaken), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.statement.accountAdjustment}</span>
            <span>{formatDecimal(round2(vac.rolloverAdjustment), locale)} h</span>
          </div>
          <div className="print-kv total">
            <span>{t.common.total}</span>
            <span>{formatDecimal(round2(vac.closingBalance), locale)} h</span>
          </div>
        </div>

        <div className="print-box">
          <h3>{t.statement.overtimeTitle}</h3>
          <div className="print-kv">
            <span>{t.common.previousMonth}</span>
            <span>{formatDecimal(round2(ot.previousBalance), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.statement.earned}</span>
            <span>{formatDecimal(round2(ot.earned), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.statement.paidOut}</span>
            <span>{formatDecimal(round2(ot.paidOut), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.statement.bonus}</span>
            <span>{formatDecimal(round2(ot.bonus), locale)} h</span>
          </div>
          <div className="print-kv">
            <span>{t.statement.vacationRolloverIn}</span>
            <span>{formatDecimal(round2(ot.vacationRolloverIn), locale)} h</span>
          </div>
          <div className="print-kv total">
            <span>{t.common.total}</span>
            <span>{formatDecimal(round2(ot.closingBalance), locale)} h</span>
          </div>
        </div>

        <div className="print-box">
          <h3>{t.statement.wageChangeTitle}</h3>
          {ot.wageAdjustmentDelta !== 0 ? (
            <>
              <div className="print-kv">
                <span>
                  {t.statement.priorBalanceAtWage.replace(
                    '{wage}',
                    formatCurrency(monthResult.previousHourlyWage, locale, settings.currency),
                  )}
                </span>
                <span>{formatDecimal(round2(ot.rawPreviousBalance), locale)} h</span>
              </div>
              <div className="print-kv">
                <span>{t.statement.adjustment}</span>
                <span>{formatDecimal(round2(-ot.wageAdjustmentDelta), locale)} h</span>
              </div>
              <div className="print-kv total">
                <span>
                  {t.statement.newBalanceAtWage.replace(
                    '{wage}',
                    formatCurrency(monthResult.contract.hourlyWage, locale, settings.currency),
                  )}
                </span>
                <span>{formatDecimal(round2(ot.previousBalance), locale)} h</span>
              </div>
            </>
          ) : (
            <div className="print-kv">
              <span>{t.statement.noWageAdjustment}</span>
              <span>
                {formatDecimal(
                  round2(vac.previousBalance + ot.previousBalance),
                  locale,
                )}{' '}
                h ({formatCurrency(monthResult.contract.hourlyWage, locale, settings.currency)}/h)
              </span>
            </div>
          )}
        </div>

        <div className="print-box">
          <div className="print-kv total" style={{ borderTop: 'none', marginTop: 0 }}>
            <span>
              {t.common.total} ({t.overview.vacationAccount} + {t.overview.overtimeAccount})
            </span>
            <span>
              {formatDecimal(round2(monthResult.totalAccountBalance), locale)} h (
              {formatCurrency(monthResult.totalAccountValue, locale, settings.currency)})
            </span>
          </div>
        </div>

        {monthResult.notices.length > 0 && (
          <div style={{ marginTop: 8, fontSize: '9pt' }}>
            {monthResult.notices.map((n) => (
              <div key={n.code}>{formatMonthNotice(n, locale)}</div>
            ))}
          </div>
        )}

        {settings.aprilVacationRolloverEnabled && (
          <p style={{ fontSize: '8pt', color: '#444', marginTop: 12 }}>
            * {t.statement.aprilRolloverFootnote}
          </p>
        )}
      </section>
    </div>
  );
}
