import { describe, expect, it } from 'vitest';
import { strings } from '@/i18n/strings';
import {
  closedOnHolidays,
  dayHours,
  formatWeek,
  moveEnd,
  openForVisit,
  openLabel,
  openState,
  parseHours,
  readableHours,
  rewriteHours,
  withBreak,
  withoutBreak,
} from '@/lib/openingHours';

const bg = strings.bg;
const label = (raw: string, now: string) => openLabel(openState(parseHours(raw)!, new Date(now)), bg);

describe('parseHours', () => {
  it('reads what most venues have', () => {
    expect(parseHours('Mo-Su 10:00-22:00')!.every((d) => d[0]!.from === 600 && d[0]!.to === 1320)).toBe(true);
    expect(parseHours('10:00-22:00')).toEqual(parseHours('Mo-Su 10:00-22:00'));
    expect(parseHours('Mo-Su,PH 10:00-22:00')).toEqual(parseHours('Mo-Su 10:00-22:00'));
    const w = parseHours('Mo-Sa 09:00-14:30,15:00-19:30; Su off')!;
    expect(w[0]).toHaveLength(2);
    expect(w[6]).toEqual([]);
  });

  it('takes a comma between rules, and between days', () => {
    const w = parseHours('We-Sa 09:00-04:00, Su-Tu 09:00-02:00')!;
    expect(w[2]).toEqual([{ from: 540, to: 1680 }]);
    expect(w[0]).toEqual([{ from: 540, to: 1560 }]);
    expect(parseHours('Mo-Fr 07:30-21:30; Sa, Su 08:00-21:30')![6]).toEqual([{ from: 480, to: 1290 }]);
    expect(parseHours('Mo-Fr 10:30-20:00; Sa-Su,PH off')![5]).toEqual([]);
  });

  it('gives up rather than guess', () => {
    for (const raw of ['Apr-Oct: Mo-Fr 08:00-22:00', 'Mo-Fr sunrise-sunset', 'по заявка', 'PH off', '', null]) {
      expect(parseHours(raw)).toBeNull();
    }
  });
});

describe('formatWeek', () => {
  it.each([
    'Mo-Fr 10:00-22:00; Sa-Su 11:00-23:00',
    'Mo off; Tu-Su 12:00-15:00,18:00-24:00',
    'Mo-Su 18:00-02:00',
    '24/7',
  ])('round-trips %s', (raw) => expect(formatWeek(parseHours(raw)!)).toBe(raw));
  it('is empty when closed all week', () => expect(formatWeek([[], [], [], [], [], [], []])).toBe(''));
});

// 2026-12-29 is a Tuesday; Sofia is UTC+2 in winter, UTC+3 in summer.
describe('openState', () => {
  it('says until when, and when it closes soon', () => {
    expect(label('Mo-Su 10:00-23:00', '2026-12-29T12:00:00Z')).toBe('Отворено до 23:00');
    expect(label('Mo-Su 10:00-23:00', '2026-12-29T20:15:00Z')).toBe('Затваря в 23:00');
    expect(label('Mo-Su 10:00-23:00', '2026-07-14T20:15:00Z')).toBe('Затворено, отваря утре в 10:00');
    expect(label('24/7', '2026-12-29T03:00:00Z')).toBe('Отворено денонощно');
  });
  it('knows a night that goes past midnight', () => {
    expect(label('Mo-Su 18:00-02:00', '2026-12-29T22:30:00Z')).toBe('Отворено до 02:00');
    expect(label('Mo 18:00-02:00', '2026-12-28T23:15:00Z')).toBe('Затваря в 02:00');
  });
  it('says when it opens next', () => {
    expect(label('Mo-Su 10:00-23:00', '2026-12-29T06:00:00Z')).toBe('Затворено, отваря в 10:00');
    expect(label('Tu 10:00-12:00', '2026-12-29T12:00:00Z')).toBe('Затворено, отваря във вторник в 10:00');
    expect(label('Fr-Sa 10:00-12:00', '2026-12-29T12:00:00Z')).toBe('Затворено, отваря в петък в 10:00');
    // A lunch break.
    expect(label('Mo-Su 10:00-14:00,17:00-22:00', '2026-12-29T13:00:00Z')).toBe('Затворено, отваря в 17:00');
  });
});

describe('words', () => {
  it('shows a day without the raw syntax', () => {
    const w = parseHours('Mo off; Tu-Fr 12:00-15:00,18:00-24:00; Sa-Su 00:00-24:00')!;
    expect(dayHours(w[0]!, bg)).toBe('Почивен ден');
    expect(dayHours(w[1]!, bg)).toBe('12:00–15:00, 18:00–24:00');
    expect(dayHours(w[5]!, bg)).toBe('Денонощно');
  });
  it('translates what it cannot read', () => {
    expect(readableHours('Apr-Oct: Mo-Fr 08:00-22:00; PH off', bg)).toBe('апр–окт: пн–пт 08:00–22:00; празници затворено');
  });
});

describe('openForVisit', () => {
  const w = parseHours('Mo off; Tu-Su 12:00-15:00,18:00-01:00')!;
  it('keeps reservations inside the hours', () => {
    const at = (d: string, t: string) => openForVisit(w, d, t);
    expect(at('2026-12-29', '12:00')).toBe(true);
    expect(at('2026-12-29', '14:30')).toBe(true);
    expect(at('2026-12-29', '15:00')).toBe(false);
    expect(at('2026-12-29', '23:30')).toBe(true);
    expect(at('2026-12-28', '12:00')).toBe(false);
  });
});

describe('editing a week', () => {
  const day = [{ from: 600, to: 1320 }];
  it('moves an end by half an hour, within the day', () => {
    expect(moveEnd(day, 0, 'from', -30)).toEqual([{ from: 570, to: 1320 }]);
    expect(moveEnd([{ from: 0, to: 600 }], 0, 'from', -30)).toBeNull();
    expect(moveEnd([{ from: 600, to: 630 }], 0, 'to', -30)).toBeNull();
    // Closing at most 24 hours after opening.
    expect(moveEnd([{ from: 600, to: 2040 }], 0, 'to', 30)).toBeNull();
    expect(moveEnd([{ from: 600, to: 2040 }], 0, 'from', -30)).toBeNull();
  });
  it('adds a break and takes it out again', () => {
    const split = withBreak(day)!;
    expect(split).toEqual([{ from: 600, to: 900 }, { from: 1080, to: 1320 }]);
    expect(moveEnd([{ from: 600, to: 900 }, { from: 930, to: 1320 }], 0, 'to', 30)).toBeNull();
    expect(withoutBreak(split, 1)).toEqual(day);
    expect(withBreak([{ from: 480, to: 720 }])).toEqual([{ from: 480, to: 570 }, { from: 630, to: 720 }]);
    expect(withBreak(split)).toBeNull();
  });
  it('never moves an opening past midnight, which would read as another morning', () => {
    expect(moveEnd([{ from: 1410, to: 1740 }], 0, 'from', 30)).toBeNull();
    const night = [{ from: 1200, to: 1680 }];
    const split = withBreak(night)!;
    expect(split).toEqual([{ from: 1200, to: 1350 }, { from: 1410, to: 1680 }]);
    const week = [split, [], [], [], [], [], []];
    expect(parseHours(formatWeek(week))).toEqual(week);
    expect(withBreak([{ from: 1380, to: 1740 }])).toBeNull();
  });
  it('keeps what was said about public holidays', () => {
    const special = 'Mo-Sa 10:00-22:00; PH 10:00-16:00';
    expect(rewriteHours(parseHours(special)!, special)).toBe('Mo-Sa 10:00-22:00; Su off; PH 10:00-16:00');
    const before = 'Mo-Fr 10:00-22:00; PH off';
    expect(closedOnHolidays(before)).toBe(true);
    expect(rewriteHours(parseHours(before)!, before)).toBe('Mo-Fr 10:00-22:00; Sa-Su off; PH off');
    expect(rewriteHours(parseHours('24/7')!, '24/7')).toBe('24/7');
    expect(rewriteHours(parseHours('Mo-Sa 10:00-22:00; PH,Su off')!, 'Mo-Sa 10:00-22:00; PH,Su off')).toBe('Mo-Sa 10:00-22:00; Su off; PH off');
  });
  it('reads back what it writes for a place that never closes but on holidays', () => {
    const always = parseHours('24/7')!;
    expect(rewriteHours(always, 'Mo-Su 10:00-22:00; PH off')).toBe('24/7; PH off');
    expect(parseHours('24/7; PH off')).toEqual(always);
    expect(closedOnHolidays('24/7; PH off')).toBe(true);
  });
  it('reads open holidays and 23:59 as midnight', () => {
    expect(parseHours('Mo-Su 08:00-23:00; PH open')).toEqual(parseHours('Mo-Su 08:00-23:00'));
    expect(parseHours('Mo-Su 00:00-23:59')).toEqual(parseHours('24/7'));
    expect(parseHours('PH open')).toBeNull();
  });
});
