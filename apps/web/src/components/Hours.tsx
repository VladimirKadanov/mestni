import type { Strings } from '@/i18n/strings';
import { sofiaISODate } from '@/lib/format';
import { closedOnHolidays, dayHours, parseHours, readableHours, weekdayOf } from '@/lib/openingHours';

/** Today's hours, and the whole week on request. Hours that can't be read show as they are, in words. */
export function Hours({ raw, t }: { raw: string; t: Strings }) {
  const week = parseHours(raw);
  if (!week) return readableHours(raw, t);
  const today = weekdayOf(sofiaISODate());
  return (
    <>
      {t.hours.days[today]}: {dayHours(week[today]!, t)}
      <details className="week">
        <summary>
          <span className="when-shut">{t.hours.showWeek}</span>
          <span className="when-open">{t.hours.hideWeek}</span>
        </summary>
        <table>
          <tbody>
            {week.map((spans, day) => (
              <tr key={day} className={day === today ? 'today' : undefined}>
                <th scope="row">{t.hours.days[day]}</th>
                <td>{dayHours(spans, t)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {closedOnHolidays(raw) ? <p>{t.hours.holidaysOff}</p> : null}
        <p className="small quiet">{t.hours.check}</p>
      </details>
    </>
  );
}
