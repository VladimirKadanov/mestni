'use client';

import { useEffect, useState } from 'react';
import type { Strings } from '@/i18n/strings';
import { fill } from '@/i18n/translate';
import {
  DEFAULT_SPAN,
  clock,
  dayHours,
  moveEnd,
  parseHours,
  readableHours,
  rewriteHours,
  withBreak,
  withoutBreak,
  type Span,
  type Week,
} from '@/lib/openingHours';

const CLOSED_WEEK: Week = [[], [], [], [], [], [], []];

/**
 * Opening hours day by day. The form sends the `opening_hours` text the API
 * keeps, in a hidden field; people see that syntax only without JavaScript,
 * where a plain field takes its place (`<name>Text`).
 */
export function HoursEditor({ name, initial, label, hint, t: hours, dates }: { name: string; initial: string; label: string; hint: string; t: Strings['hours']; dates: Strings['dates'] }) {
  const t = { hours, dates } as Strings;
  const [value, setValue] = useState(initial);
  // The day changed last: the links about one day show there only.
  const [active, setActive] = useState<number | null>(null);
  // Not before React listens: a choice made earlier would be lost.
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  const [restarted, setRestarted] = useState(false);
  const week = value.trim() ? parseHours(value) : CLOSED_WEEK;

  const plain = (
    <noscript>
      <style>{'.hours-edit > :not(legend, noscript) { display: none; }'}</style>
      <input className="input" name={`${name}Text`} maxLength={255} defaultValue={initial} aria-label={label} />
      <p className="small quiet">{hint}</p>
    </noscript>
  );

  if (!week) {
    return (
      <fieldset className="field hours-edit">
        <legend>{label}</legend>
        <input type="hidden" name={name} value={value} />
        <p>{fill(hours.fallback, { hours: readableHours(value, t) })}</p>
        {plain}
        <p>
          <button type="button" className="btn second" onClick={() => {
              setValue('');
              setRestarted(true);
            }}>
            {hours.startOver}
          </button>
        </p>
      </fieldset>
    );
  }

  const write = (next: Week) => setValue(rewriteHours(next, initial));
  const setDay = (day: number, spans: Span[]) => {
    setActive(day);
    write(week.map((d, i) => (i === day ? spans : d)));
  };
  const toggle = (day: number, on: boolean) => {
    // Like the nearest open day before it (or any), so a week takes few choices.
    const like = [1, 2, 3, 4, 5, 6].map((n) => week[(day - n + 7) % 7]!).find((d) => d.length);
    setDay(day, on ? (like ?? [DEFAULT_SPAN]) : []);
  };
  const shown = active != null && week[active]!.length ? active : week.findIndex((d) => d.length);

  return (
    <fieldset className="field hours-edit">
      <legend>{label}</legend>
      <input type="hidden" name={name} value={value} />
      {plain}
      <p className="small quiet">{hours.editHint}</p>
      <ul>
        {week.map((spans, day) => {
          const dayName = hours.days[day]!;
          const time = (index: number, end: 'from' | 'to', what: string) => (
            <TimeSelect disabled={!live} spans={spans} index={index} end={end} label={`${dayName}, ${what}`} onChange={(next) => setDay(day, next)} />
          );
          const split = withBreak(spans);
          return (
            <li key={day}>
              <label className="day">
                <input type="checkbox" disabled={!live} autoFocus={restarted && day === 0} checked={spans.length > 0} onChange={(e) => toggle(day, e.target.checked)} />
                {dayName}
              </label>
              {spans.length ? (
                <div className="times">
                  {spans.map((_, i) => (
                    <span key={i} className="span">
                      {time(i, 'from', i ? `${hours.break}: ${hours.opensAt}` : hours.opensAt)}
                      <span aria-hidden="true">–</span>
                      {time(i, 'to', i < spans.length - 1 ? `${hours.break}: ${hours.closesAt}` : hours.closesAt)}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="quiet">{dayHours(spans, t)}</span>
              )}
              {day === shown ? (
                <div className="row links">
                  {spans.slice(1).map((_, i) => (
                    <button key={i} type="button" className="link-btn" disabled={!live} onClick={() => setDay(day, withoutBreak(spans, i + 1))}>
                      {hours.removeBreak}
                    </button>
                  ))}
                  {split ? (
                    <button type="button" className="link-btn" disabled={!live} onClick={() => setDay(day, split)}>
                      {hours.addBreak}
                    </button>
                  ) : null}
                  <button type="button" className="link-btn" disabled={!live} onClick={() => write(week.map((d) => (d.length ? spans : d)))}>
                    {hours.copyToAll}
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/** Every half hour this end can move to without crossing something, and the time it has now. */
function TimeSelect({ disabled, spans, index, end, label, onChange }: { disabled: boolean; spans: Span[]; index: number; end: 'from' | 'to'; label: string; onChange: (spans: Span[]) => void }) {
  const now = spans[index]![end];
  const times: number[] = [];
  for (let at = 0; at <= 2880; at += 30) if (at === now || moveEnd(spans, index, end, at - now)) times.push(at);
  if (!times.includes(now)) times.push(now);
  times.sort((a, b) => a - b);
  return (
    <select
      className="input"
      disabled={disabled}
      aria-label={label}
      value={now}
      onChange={(e) => {
        const next = moveEnd(spans, index, end, Number(e.target.value) - now);
        if (next) onChange(next);
      }}
    >
      {times.map((at) => (
        <option key={at} value={at}>
          {clock(at, end === 'to')}
        </option>
      ))}
    </select>
  );
}
