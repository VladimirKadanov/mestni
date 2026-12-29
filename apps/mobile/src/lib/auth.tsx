import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useI18n } from '@/i18n/I18nProvider';
import { api, call } from './api';
import { bearer, setApiToken, setUnauthorizedHandler } from './apiSession';
import { readValue, writeValue } from './storage';
import type { Me, Session } from './types';

interface Auth {
  token: string | null;
  isSignedIn: boolean;
  /** The profile, once loaded. Null when signed out or still loading. */
  me: Me | null;
  /** Why the profile could not be loaded, while there is none to show. */
  meError: unknown;
  refetchMe: () => Promise<unknown>;
  /** Save the session from POST /v1/auth/email/verify. */
  signIn: (session: Session) => Promise<void>;
  /** Forget the session here and end it on the server (best effort). */
  signOut: () => void;
  /** Forget the session here only, e.g. after the account was deleted. */
  forgetSession: () => void;
}

const AuthContext = createContext<Auth | null>(null);

export const meQueryKey = ['me'] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { locale, chosen, setLocale } = useI18n();
  const [token, setToken] = useState<string | null>(() => {
    const saved = readValue('token');
    setApiToken(saved);
    return saved;
  });

  const forget = useCallback(() => {
    setApiToken(null);
    setToken(null);
    void writeValue('token', null);
    queryClient.removeQueries({ queryKey: meQueryKey });
    // Other people's claims and reports.
    queryClient.removeQueries({ queryKey: ['admin'] });
    // Venue pages carry `myReview`; refetch them as a signed-out visitor.
    void queryClient.invalidateQueries({ queryKey: ['venue'] });
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(forget);
    return () => setUnauthorizedHandler(null);
  }, [forget]);

  const meQuery = useQuery({
    queryKey: meQueryKey,
    queryFn: () => call(api.GET('/v1/me')),
    enabled: token != null,
    staleTime: 60_000,
  });
  const me = token ? (meQuery.data ?? null) : null;
  const meError = token && !me ? meQuery.error : null;
  const refetchMe = meQuery.refetch;

  // Keep the account's language (used for emails) in step with the app's.
  // A language picked in the app wins; otherwise adopt the account's.
  useEffect(() => {
    if (!me || me.locale === locale) return;
    if (chosen) {
      void call(api.PATCH('/v1/me', { body: { locale } }))
        .then((updated) => queryClient.setQueryData(meQueryKey, updated))
        .catch(() => {});
    } else {
      setLocale(me.locale);
    }
  }, [me, locale, chosen, setLocale, queryClient]);

  const signIn = useCallback(
    async (session: Session) => {
      setApiToken(session.token);
      setToken(session.token);
      queryClient.setQueryData(meQueryKey, session.user);
      await writeValue('token', session.token);
      // Screens left open with "your session expired" load again.
      for (const root of ['me', 'admin']) {
        void queryClient.invalidateQueries({ queryKey: [root], predicate: (q) => q.queryKey.length > 1 });
      }
      void queryClient.invalidateQueries({ queryKey: ['venue'] });
    },
    [queryClient],
  );

  const signOut = useCallback(() => {
    if (!token) return;
    // Here first: without a connection the server may take long, or never hear of it.
    forget();
    void call(api.POST('/v1/auth/logout', { headers: { Authorization: bearer(token) } })).catch(() => {});
  }, [token, forget]);

  const value = useMemo<Auth>(
    () => ({ token, isSignedIn: token != null, me, meError, refetchMe, signIn, signOut, forgetSession: forget }),
    [token, me, meError, refetchMe, signIn, signOut, forget],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
