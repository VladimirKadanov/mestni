'use client';

import { useState } from 'react';
import { planEnd } from '@/lib/revenue';

/** First and last day of a plan, with the usual lengths one press away. */
export function PlanDates({
  first,
  today,
  months,
  words,
}: {
  first: string;
  today: string;
  months: number;
  words: { from: string; to: string; length: { month: string; quarter: string; year: string } };
}) {
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(() => planEnd(first, months));
  const lengths = [
    [1, words.length.month],
    [3, words.length.quarter],
    [12, words.length.year],
  ] as const;
  return (
    <div className="stack-sm">
      <div className="pair">
        <div className="field">
          <label htmlFor="startsOn">{words.from}</label>
          <input
            className="input"
            type="date"
            id="startsOn"
            name="startsOn"
            required
            min={today}
            value={from}
            onChange={(e) => {
              const day = e.target.value;
              // Keep the length that was chosen.
              const same = from && lengths.find(([n]) => planEnd(from, n) === to);
              setFrom(day);
              if (day) setTo(same ? planEnd(day, same[0]) : to < day ? day : to);
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="endsOn">{words.to}</label>
          <input className="input" type="date" id="endsOn" name="endsOn" required min={from} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>
      <div className="chips">
        {lengths.map(([n, label]) => (
          <button key={n} type="button" className="chip" disabled={!from} aria-pressed={from !== '' && planEnd(from, n) === to} onClick={() => setTo(planEnd(from, n))}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
