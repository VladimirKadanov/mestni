import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_NEAR_RADIUS_M, NEAR_RADII_M, roundCoord } from './geo';
import { useLocation } from './location';
import { usePrefs } from './prefs';

export interface NearMe {
  /** The person turned Near me on (we may still be finding them). */
  on: boolean;
  /** On and we know where they are: the list is sorted by distance. */
  active: boolean;
  radiusM: number;
  turnOn: () => void;
  turnOff: () => void;
  setRadiusM: (m: number) => void;
  /** The next wider radius step, or null at the widest. */
  widerRadiusM: number | null;
  /** Query params for GET /v1/venues while active. */
  params: { lat: number; lng: number; radiusM: number; sort: 'distance' } | null;
}

/**
 * Near me state for one screen. The position itself is shared (LocationProvider).
 * Choosing a city ends it: the person wants to see that city, not what is around them.
 */
export function useNearMe(): NearMe {
  const { coords, status, locate } = useLocation();
  const { city } = usePrefs();
  const [onIn, setOnIn] = useState<string | null>(null);
  const on = onIn === city;
  // Coming back to the first city later doesn't bring it back.
  useEffect(() => setOnIn((prev) => (prev === city ? prev : null)), [city]);
  const [radiusM, setRadiusM] = useState<number>(DEFAULT_NEAR_RADIUS_M);

  const turnOn = useCallback(() => {
    setOnIn(city);
    void locate();
  }, [locate, city]);
  const turnOff = useCallback(() => setOnIn(null), []);

  // While a fresh fix is on its way, keep using the previous one.
  const active = on && coords != null && (status === 'ok' || status === 'locating');
  const params =
    active && coords
      ? { lat: roundCoord(coords.lat), lng: roundCoord(coords.lng), radiusM, sort: 'distance' as const }
      : null;
  const widerRadiusM = NEAR_RADII_M.find((r) => r > radiusM) ?? null;

  return { on, active, radiusM, turnOn, turnOff, setRadiusM, widerRadiusM, params };
}
