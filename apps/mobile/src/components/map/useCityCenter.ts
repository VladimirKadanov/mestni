import { SOFIA_CENTER, type LatLng } from '@/lib/geo';
import { usePrefs } from '@/lib/prefs';
import { useCities } from '@/lib/queries';

/** The centre of the chosen city (Sofia until the city list arrives), and its name. */
export function useCityCenter(): {
  slug: string;
  center: LatLng;
  city: { nameBg: string; nameEn: string } | null;
} {
  const { city } = usePrefs();
  const cities = useCities();
  const current = cities.data?.find((c) => c.slug === city) ?? null;
  return { slug: city, center: current?.center ?? SOFIA_CENTER, city: current };
}
