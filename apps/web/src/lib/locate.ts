import type { Strings } from '@/i18n/strings';

export type LocateProblem = 'denied' | 'timeout' | 'unavailable';
export type Located = { lat: number; lng: number; accuracyM: number } | { problem: LocateProblem };

/** Where the browser says we are, once. Never cached when `precise`. */
export function locate({ precise }: { precise: boolean }): Promise<Located> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve({ problem: 'unavailable' });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy }),
      (e) => resolve({ problem: e.code === e.PERMISSION_DENIED ? 'denied' : e.code === e.TIMEOUT ? 'timeout' : 'unavailable' }),
      { enableHighAccuracy: precise, maximumAge: precise ? 0 : 60_000, timeout: 20_000 },
    );
  });
}

export function locateProblems(t: Strings): Record<LocateProblem, string> {
  return { denied: t.near.blockedWeb, timeout: t.near.timeout, unavailable: t.near.unavailable };
}
