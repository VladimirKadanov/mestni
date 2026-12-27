import type { Locale, Plural } from './strings';

/** Fill `{name}` placeholders. Unknown placeholders are left as they are. */
export function fill(template: string, vars: Record<string, string | number> = {}): string {
  return template
    // Bulgarian "в" is "във" before a word in в or ф: "в София", "във Варна".
    .replace(/(^|\s)([вВ]) \{(\w+)\}/g, (match, before: string, v: string, key: string) =>
      /^[вф]/i.test(String(vars[key] ?? '')) ? `${before}${v}ъв {${key}}` : match,
    )
    .replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

/**
 * Pick the plural form and fill `{count}`. Bulgarian and English use "one"
 * only for exactly 1 (1 ревю, 2 ревюта, 0 ревюта; 1 review, 0 reviews).
 */
export function plural(
  forms: Plural,
  count: number,
  locale: Locale = 'bg',
  vars: Record<string, string | number> = {},
): string {
  return fill(count === 1 ? forms.one : forms.other, { count: formatInteger(count, locale), ...vars });
}

/**
 * Thousands with a narrow no-break space (1 234), the Bulgarian convention,
 * and a comma in English (1,234). Written by hand so it doesn't depend on the
 * Intl data a given JS engine ships.
 */
export function formatInteger(n: number, locale: Locale = 'bg'): string {
  const sign = n < 0 ? '-' : '';
  const digits = String(Math.abs(Math.trunc(n)));
  if (digits.length < 5 && locale === 'bg') return sign + digits; // Bulgarian: 1234, but 12 345
  const sep = locale === 'bg' ? ' ' : ',';
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/** Pick the device's language: Bulgarian unless the phone is set to English. */
export function pickLocale(saved: string | null | undefined, deviceLanguage: string | null | undefined): Locale {
  if (saved === 'bg' || saved === 'en') return saved;
  return deviceLanguage?.toLowerCase().startsWith('en') ? 'en' : 'bg';
}
