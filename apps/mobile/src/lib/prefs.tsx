import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { readValue, writeValue } from './storage';

/** The city the person browses. Sofia first (plan: launch city). */
export const DEFAULT_CITY = 'sofia';

interface Prefs {
  city: string;
  setCity: (slug: string) => void;
}

const PrefsContext = createContext<Prefs | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [city, setCityState] = useState(() => readValue('city') ?? DEFAULT_CITY);
  const setCity = useCallback((slug: string) => {
    setCityState(slug);
    void writeValue('city', slug);
  }, []);
  const value = useMemo(() => ({ city, setCity }), [city, setCity]);
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): Prefs {
  const ctx = useContext(PrefsContext);
  if (!ctx) throw new Error('usePrefs must be used inside <PrefsProvider>');
  return ctx;
}
