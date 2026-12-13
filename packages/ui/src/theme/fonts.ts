import { useFonts } from 'expo-font';
import {
  SofiaSans_400Regular,
  SofiaSans_500Medium,
  SofiaSans_600SemiBold,
  SofiaSans_700Bold,
  SofiaSans_800ExtraBold,
} from '@expo-google-fonts/sofia-sans';
import {
  SofiaSansCondensed_700Bold,
  SofiaSansCondensed_800ExtraBold,
} from '@expo-google-fonts/sofia-sans-condensed';

/**
 * Font files keyed by the family names in `fontFamily` (tokens.ts).
 *
 * Sofia Sans draws Bulgarian Cyrillic letterforms (д, л, ж, к, в…) by default;
 * the Russian forms are only behind the RUS `locl` feature, which React Native
 * never turns on. So Bulgarian text looks Bulgarian on every device.
 */
export const mestniFonts = {
  SofiaSans_400Regular,
  SofiaSans_500Medium,
  SofiaSans_600SemiBold,
  SofiaSans_700Bold,
  SofiaSans_800ExtraBold,
  SofiaSansCondensed_700Bold,
  SofiaSansCondensed_800ExtraBold,
};

/** Load the Mestni fonts. Render nothing (or the splash screen) until `loaded` is true. */
export function useMestniFonts(): { loaded: boolean; error: Error | null } {
  const [loaded, error] = useFonts(mestniFonts);
  return { loaded, error };
}
