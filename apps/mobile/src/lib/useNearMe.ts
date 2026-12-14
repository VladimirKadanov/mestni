import { useCallback, useState } from 'react';
import { DEFAULT_NEAR_RADIUS_M, NEAR_RADII_M, roundCoord } from './geo';
import { useLocation } from './location';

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

/** Near me state for one screen. The position itself is shared (LocationProvider). */
export function useNearMe(): NearMe {
  const { coords, status, locate } = useLocation();
  const [on, setOn] = useState(false);
  const [radiusM, setRadiusM] = useState<number>(DEFAULT_NEAR_RADIUS_M);

  const turnOn = useCallback(() => {
    setOn(true);
    void locate();
  }, [locate]);
  const turnOff = useCallback(() => setOn(false), []);

  // While a fresh fix is on its way, keep using the previous one.
  const active = on && coords != null && (status === 'ok' || status === 'locating');
  const params =
    active && coords
      ? { lat: roundCoord(coords.lat), lng: roundCoord(coords.lng), radiusM, sort: 'distance' as const }
      : null;
  const widerRadiusM = NEAR_RADII_M.find((r) => r > radiusM) ?? null;

  return { on, active, radiusM, turnOn, turnOff, setRadiusM, widerRadiusM, params };
}
