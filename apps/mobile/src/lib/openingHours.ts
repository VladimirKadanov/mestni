/**
 * Opening hours. Venues carry them in OpenStreetMap's `opening_hours` syntax
 * ("Mo-Fr 10:00-22:00; Sa,Su 11:00-23:00"); people should never see that.
 * This reads the common part of the syntax into a week, says whether a place
 * is open now, shows the hours per day, and writes a week back.
 *
 * What it can't read (seasons, comments, sunset…) gives null, and
 * `readableHours` then only translates the words: no guessing.
 *
 * Plain TypeScript (no React Native): unit-tested, and shared with the website.
 */
import type { Strings } from '@/i18n/strings';
import { fill } from '@/i18n/translate';
import { sofiaISODate, sofiaTime } from './format';

/** Minutes from midnight. `to` is over 1440 when the place closes after midnight. */
export interface Span {
  from: number;
  to: number;
}
/** Seven days, Monday first; a day without spans is closed. */
export type Week = Span[][];

const DAY = 1440;
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY_ITEM = '(?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\\s*-\\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?|PH)';
const RULE = new RegExp(`^(${DAY_ITEM}(?:\\s*,\\s*${DAY_ITEM})*)?\\s*:?\\s*(.*)$`);
const TIME = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/;

/** The week in an `opening_hours` text, or null when it says something this can't read. */
export function parseHours(raw: string | null | undefined): Week | null {
  // Dashes and semicolons people type instead of the plain ones.
  const text = raw?.replace(/[–—]/g, '-').trim();
  if (!text) return null;
  if (text === '24/7') return DAYS.map(() => [{ from: 0, to: DAY }]);

  const week: Week = DAYS.map(() => []);
  let said = false;
  // "Mo-Fr 08:00-17:00, Sa 09:00-14:00": a comma before a day, after a time, starts a new rule too.
  // (No lookbehind: older Safari can't even load a file with one.)
  const rules = text.replace(/(\d\+?|off|closed)\s*,\s*(?=Mo|Tu|We|Th|Fr|Sa|Su|PH)/g, '$1;').split(';');
  for (const part of rules) {
    const rule = part.trim();
    if (!rule) continue;
    const match = RULE.exec(rule);
    if (!match) return null;
    const [, dayText, hoursText = ''] = match;
    // About public holidays only: nothing about the week.
    if (dayText === 'PH' && hoursText.trim() === 'open') continue;
    const spans = parseSpans(hoursText.trim());
    if (!spans) return null;
    const days = dayText ? parseDays(dayText) : DAYS.map((_, i) => i);
    // Only public holidays: true, but not about any day of the week.
    for (const day of days) {
      week[day] = spans;
      said = true;
    }
  }
  return said ? week : null;
}

/** "PH off": closed on public holidays. Not part of a week, so it is kept apart. */
export function closedOnHolidays(raw: string | null | undefined): boolean {
  return /(^|[;,])\s*PH(\s*,[^;\d]*)?\s+(off|closed)\s*($|[;,])/.test(raw ?? '');
}

function parseDays(text: string): number[] {
  const out = new Set<number>();
  for (const item of text.split(',')) {
    const [a = '', b] = item.split('-').map((s) => s.trim());
    if (a === 'PH') continue;
    const from = DAYS.indexOf(a);
    const to = b ? DAYS.indexOf(b) : from;
    // "Sa-Mo" goes over the end of the week.
    for (let i = from; ; i = (i + 1) % 7) {
      out.add(i);
      if (i === to) break;
    }
  }
  return [...out];
}

function parseSpans(text: string): Span[] | null {
  if (text === 'off' || text === 'closed') return [];
  if (text === '24/7') return [{ from: 0, to: DAY }];
  if (!text) return null;
  const spans: Span[] = [];
  for (const item of text.split(',')) {
    const m = TIME.exec(item.trim());
    if (!m) return null;
    const [h1, m1, h2, m2] = m.slice(1).map(Number) as [number, number, number, number];
    if (h1 > 24 || h2 > 48 || m1 > 59 || m2 > 59) return null;
    const from = h1 * 60 + m1;
    let to = h2 * 60 + m2;
    if (to <= from) to += DAY; // 18:00-02:00, and 00:00-00:00 is the whole day
    if (to % DAY === DAY - 1) to += 1; // 23:59 is how some write midnight
    spans.push({ from, to });
  }
  return spans.sort((a, b) => a.from - b.from);
}

/** The week as `opening_hours` text, days with the same hours together. Empty when closed all week. */
export function formatWeek(week: Week): string {
  const key = (spans: Span[]) => spans.map((s) => `${clock(s.from)}-${clock(s.to, true)}`).join(',');
  const groups: { days: number[]; hours: string }[] = [];
  week.forEach((spans, day) => {
    const hours = key(spans) || 'off';
    const last = groups.at(-1);
    if (last?.hours === hours) last.days.push(day);
    else groups.push({ days: [day], hours });
  });
  if (groups.every((g) => g.hours === 'off')) return '';
  if (groups.length === 1 && groups[0]!.hours === '00:00-24:00') return '24/7';
  return groups
    .map(({ days, hours }) => {
      const first = DAYS[days[0]!]!;
      const last = DAYS[days.at(-1)!]!;
      return `${days.length === 1 ? first : `${first}-${last}`} ${hours}`;
    })
    .join('; ');
}

/** The week as text, keeping what the text before it said about public holidays: that isn't edited. */
export function rewriteHours(week: Week, before: string): string {
  const text = formatWeek(week);
  const holidays = /(?:^|[;,])\s*(PH\s+[^;]+)/.exec(before)?.[1]?.trim() ?? (closedOnHolidays(before) ? 'PH off' : null);
  return text && holidays ? `${text}; ${holidays}` : text;
}

/* Editing a week: whole half-hours, spans in order, never overlapping. */

const STEP = 30;
export const DEFAULT_SPAN: Span = { from: 600, to: 1320 };

/** Move one end of a day's span by `by` minutes; null when that would cross something. */
export function moveEnd(spans: Span[], index: number, end: 'from' | 'to', by: number): Span[] | null {
  const span = spans[index];
  if (!span) return null;
  const value = span[end] + by;
  const min = end === 'from' ? (spans[index - 1]?.to ?? -STEP) + STEP : span.from + STEP;
  const max = end === 'from' ? span.to - STEP : (spans[index + 1]?.from ?? spans[0]!.from + DAY + STEP) - STEP;
  if (value < min || value > max) return null;
  // Only the last closing may be past midnight: written as text, any other time would land on the wrong morning.
  if ((end === 'from' || index < spans.length - 1) && value > DAY - STEP) return null;
  const next = spans.map((s, i) => (i === index ? { ...s, [end]: value } : s));
  // An earlier opening shortens how late the last closing can be.
  if (next.at(-1)!.to > next[0]!.from + DAY) return null;
  return next;
}

/** Split a day's only span with a break: 15:00–18:00 when it fits, else an hour in the middle. */
export function withBreak(spans: Span[]): Span[] | null {
  const day = spans[0];
  if (spans.length !== 1 || !day || day.to - day.from < 120) return null;
  let [a, b] = [900, 1080];
  if (day.from > a - 60 || day.to < b + 60) {
    // Before midnight, for the same reason as in moveEnd.
    a = Math.min(Math.round((day.from + day.to) / 2 / STEP) * STEP - STEP, DAY - STEP - 60);
    b = a + 60;
    if (a - day.from < STEP) return null;
  }
  return [
    { from: day.from, to: a },
    { from: b, to: day.to },
  ];
}

/** Take out the break before span `index`. */
export function withoutBreak(spans: Span[], index: number): Span[] {
  const before = spans[index - 1];
  const after = spans[index];
  if (!before || !after) return spans;
  return [...spans.slice(0, index - 1), { from: before.from, to: after.to }, ...spans.slice(index + 1)];
}

/** 1380 → "23:00"; past midnight wraps (1500 → "01:00"). `end` writes midnight as 24:00. */
export function clock(minutes: number, end = false): string {
  const m = end && minutes === DAY ? DAY : minutes % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ */
/* Open now?                                                           */
/* ------------------------------------------------------------------ */

export type OpenState =
  | { kind: 'always' }
  /** `soon`: an hour or less left. */
  | { kind: 'open'; until: number; soon: boolean }
  /** The next opening: `inDays` 0 is later today; `day` is 0 for Monday. */
  | { kind: 'closed'; next: { inDays: number; day: number; at: number } | null };

/** Monday = 0 for a YYYY-MM-DD date. */
export function weekdayOf(iso: string): number {
  return (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;
}

function toMinutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/** Whether a place with these hours is open, by the clock in Bulgaria. */
export function openState(week: Week, now: Date = new Date()): OpenState {
  if (week.every((d) => d.some((s) => s.from === 0 && s.to >= DAY))) return { kind: 'always' };
  const today = weekdayOf(sofiaISODate(now));
  const minute = toMinutes(sofiaTime(now));

  let until = -1;
  const reach = (spans: Span[], shift: number) => {
    for (const s of spans) if (s.from + shift <= minute && minute < s.to + shift) until = Math.max(until, s.to + shift);
  };
  reach(week[(today + 6) % 7]!, -DAY); // still open from last night
  reach(week[today]!, 0);
  if (until >= 0) {
    // Open to midnight and again from midnight is one stretch.
    if (until === DAY) {
      const on = week[(today + 1) % 7]!.find((s) => s.from === 0);
      if (on) until = DAY + on.to;
    }
    return { kind: 'open', until, soon: until - minute <= 60 };
  }

  for (let inDays = 0; inDays <= 7; inDays++) {
    const day = (today + inDays) % 7;
    const next = week[day]!.find((s) => inDays > 0 || s.from > minute);
    if (next) return { kind: 'closed', next: { inDays, day, at: next.from } };
  }
  return { kind: 'closed', next: null };
}

/** "Отворено до 23:00", "Затворено, отваря утре в 10:00". */
export function openLabel(state: OpenState, t: Strings): string {
  const h = t.hours;
  if (state.kind === 'always') return h.always;
  if (state.kind === 'open') return fill(state.soon ? h.closesSoon : h.openUntil, { time: clock(state.until) });
  if (!state.next) return h.closed;
  const { inDays, day, at } = state.next;
  const time = clock(at);
  if (inDays === 0) return fill(h.opensToday, { time });
  if (inDays === 1) return fill(h.opensTomorrow, { time });
  return fill(h.opensOn, { day: h.onDays[day]!, time });
}

/** A day's hours: "12:00–15:00, 18:00–23:00", "Денонощно" or "Почивен ден". */
export function dayHours(spans: Span[], t: Strings): string {
  if (!spans.length) return t.hours.dayOff;
  if (spans.some((s) => s.from === 0 && s.to === DAY)) return t.hours.allDay;
  return spans.map((s) => `${clock(s.from)}–${clock(s.to, true)}`).join(', ');
}

/** For hours `parseHours` can't read: the same text with the days, months and words translated. */
export function readableHours(raw: string, t: Strings): string {
  const h = t.hours;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return raw
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, (d) => t.dates.weekdays[(DAYS.indexOf(d) + 1) % 7]!)
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, (m) => t.dates.monthsShort[months.indexOf(m)]!)
    .replace(/\bPH\b/g, h.holidays)
    .replace(/\bSH\b/g, h.schoolHolidays)
    .replace(/\bopen\b/g, h.open.toLocaleLowerCase('bg'))
    .replace(/\b(off|closed)\b/g, h.off)
    .replace(/\s*-\s*/g, '–')
    .replace(/\s*;\s*/g, '; ');
}

/** Whether a reservation at `time` (HH:MM) fits: open then, and for at least half an hour more. */
export function openForVisit(week: Week, date: string, time: string): boolean {
  const day = weekdayOf(date);
  const at = toMinutes(time);
  const fits = (spans: Span[], shift: number) => spans.some((s) => s.from + shift <= at && at + 30 <= s.to + shift);
  return fits(week[day]!, 0) || fits(week[(day + 6) % 7]!, -DAY);
}
