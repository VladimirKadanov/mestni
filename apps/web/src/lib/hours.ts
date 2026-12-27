import type { Locale } from '@/i18n/strings';

const BG: Record<string, string> = {
  Mo: 'пн', Tu: 'вт', We: 'ср', Th: 'чт', Fr: 'пт', Sa: 'сб', Su: 'нд',
  PH: 'празници', SH: 'ваканции', off: 'затворено', closed: 'затворено',
  Jan: 'яну', Feb: 'фев', Mar: 'март', Apr: 'апр', May: 'май', Jun: 'юни',
  Jul: 'юли', Aug: 'авг', Sep: 'сеп', Oct: 'окт', Nov: 'ное', Dec: 'дек',
};
const EN: Record<string, string> = {
  Mo: 'Mon', Tu: 'Tue', We: 'Wed', Th: 'Thu', Fr: 'Fri', Sa: 'Sat', Su: 'Sun',
  PH: 'holidays', SH: 'school holidays', off: 'closed',
};

/**
 * OpenStreetMap's `opening_hours` in readable lines, one per rule:
 * "Mo-Fr 11:00-23:00; Su off" is "пн–пт 11:00–23:00" and "нд затворено".
 * Only words are swapped; anything unusual stays as written rather than
 * being guessed at.
 */
export function hoursLines(raw: string, locale: Locale): string[] {
  const words = locale === 'bg' ? BG : EN;
  return raw
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((rule) => {
      if (rule === '24/7') return locale === 'bg' ? 'Денонощно' : 'Open 24 hours';
      return rule
        .replace(/"[^"]*"|\b[A-Za-z]{2,6}\b/g, (word) => words[word] ?? word)
        .replace(/(?<=[\p{L}\d])\s*-\s*(?=[\p{L}\d])/gu, '–')
        .replace(/,(?=\S)/g, ', ');
    });
}
