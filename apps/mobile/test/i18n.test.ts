import { describe, expect, it } from 'vitest';
import { strings } from '@/i18n/strings';
import { fill, formatInteger, pickLocale, plural } from '@/i18n/translate';

function leaves(obj: unknown, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof obj === 'string') out.set(prefix, obj);
  else if (obj && typeof obj === 'object')
    for (const [k, v] of Object.entries(obj)) for (const [kk, vv] of leaves(v, prefix ? `${prefix}.${k}` : k)) out.set(kk, vv);
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('Bulgarian "в" before a city', () => {
  it('becomes "във" before в and ф only', () => {
    expect(fill('Оферти в {city}', { city: 'Варна' })).toBe('Оферти във Варна');
    expect(fill('Оферти в {city}', { city: 'София' })).toBe('Оферти в София');
    expect(fill('Offers in {city}', { city: 'Varna' })).toBe('Offers in Varna');
  });
});

describe('dictionaries', () => {
  const bg = leaves(strings.bg);
  const en = leaves(strings.en);

  it('have the same keys', () => {
    expect([...en.keys()].sort()).toEqual([...bg.keys()].sort());
  });

  it('use the same placeholders in both languages', () => {
    for (const [key, value] of bg) expect(placeholders(en.get(key) ?? ''), key).toEqual(placeholders(value));
  });

  it('have no empty strings', () => {
    for (const [key, value] of [...bg, ...en]) expect(value.trim(), key).not.toBe('');
  });
});

describe('translate helpers', () => {
  it('fills placeholders and leaves unknown ones', () => {
    expect(fill('Здравей, {name}!', { name: 'Мария' })).toBe('Здравей, Мария!');
    expect(fill('{a} {b}', { a: 1 })).toBe('1 {b}');
  });

  it('picks plural forms', () => {
    expect(plural(strings.bg.dates.daysAgo, 1, 'bg')).toBe('преди 1 ден');
    expect(plural(strings.bg.dates.daysAgo, 5, 'bg')).toBe('преди 5 дни');
  });

  it('groups thousands the local way', () => {
    expect(formatInteger(1234, 'bg')).toBe('1234');
    expect(formatInteger(12345, 'bg')).toBe('12 345');
    expect(formatInteger(1234, 'en')).toBe('1,234');
  });

  it('defaults to Bulgarian unless the phone is in English or the person chose', () => {
    expect(pickLocale(null, 'bg')).toBe('bg');
    expect(pickLocale(null, 'de')).toBe('bg');
    expect(pickLocale(null, null)).toBe('bg');
    expect(pickLocale(null, 'en')).toBe('en');
    expect(pickLocale('bg', 'en')).toBe('bg');
    expect(pickLocale('en', 'bg')).toBe('en');
    expect(pickLocale('xx', 'bg')).toBe('bg');
  });
});
