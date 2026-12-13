import { getLocales } from 'expo-localization';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { readValue, writeValue } from '@/lib/storage';
import { strings, type Locale, type Plural, type Strings } from './strings';
import { fill, pickLocale, plural } from './translate';

interface I18n {
  locale: Locale;
  /** The whole dictionary for the current language: `t.venue.writeReview`. */
  t: Strings;
  fill: typeof fill;
  plural: (forms: Plural, count: number, vars?: Record<string, string | number>) => string;
  /** True when the person picked a language in the app (not just the phone's). */
  chosen: boolean;
  setLocale: (locale: Locale) => void;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(() => {
    const saved = readValue('locale');
    return { locale: pickLocale(saved, getLocales()[0]?.languageCode), chosen: saved === 'bg' || saved === 'en' };
  });

  const setLocale = useCallback((locale: Locale) => {
    setState({ locale, chosen: true });
    void writeValue('locale', locale);
  }, []);

  const value = useMemo<I18n>(
    () => ({
      locale: state.locale,
      chosen: state.chosen,
      t: strings[state.locale],
      fill,
      plural: (forms, count, vars) => plural(forms, count, state.locale, vars),
      setLocale,
    }),
    [state, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
