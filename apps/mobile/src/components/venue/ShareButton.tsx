import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Share, StyleSheet } from 'react-native';
import { colors, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { venueName } from '@/lib/format';
import { venueLink } from '@/lib/share';
import type { VenueDetail } from '@/lib/types';

/** The phone's share sheet, with the venue's name and link. */
export function ShareButton({ venue }: { venue: VenueDetail }) {
  const { t, locale } = useI18n();
  const share = () => {
    const link = venueLink(venue, locale, process.env.EXPO_PUBLIC_SITE_URL);
    // Rejects when the person closes the sheet in some browsers.
    Share.share({ message: `${venueName(venue, locale)}\n${link}` }).catch(() => {});
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t.browse.share} onPress={share} style={styles.button}>
      <Ionicons name="share-outline" size={23} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
});
