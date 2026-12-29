import { useCallback, useState } from 'react';
import { usePrefs } from './prefs';

/** The cuisine filter of a screen. It ends with a change of city: the other one may not have that cuisine at all. */
export function useCityCuisine(): [string | null, (slug: string | null) => void] {
  const { city } = usePrefs();
  const [picked, setPicked] = useState<{ city: string; slug: string | null }>({ city, slug: null });
  const pick = useCallback((slug: string | null) => setPicked({ city, slug }), [city]);
  return [picked.city === city ? picked.slug : null, pick];
}
