import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { VenueCard, colors, space } from '@mestni/ui';
import { CoverThumb } from '@/components/photos/CoverThumb';
import { useI18n } from '@/i18n/I18nProvider';
import { reviewCountLabel, scoreLabel, venueMeta, venueName } from '@/lib/format';
import type { VenueSummary } from '@/lib/types';

/** The tapped marker's venue, at the bottom of the map. Tap it to open the venue page. */
export function MapVenueCard({ venue, onClose }: { venue: VenueSummary; onClose: () => void }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  return (
    <View style={styles.wrap}>
      <VenueCard
        name={venueName(venue, locale)}
        meta={venueMeta(venue, locale)}
        reviewCountLabel={reviewCountLabel(venue.score.reviewCount, t, locale)}
        score={venue.score.value}
        scoreLabel={scoreLabel(venue.score, t, locale)}
        locale={locale}
        leading={<CoverThumb venue={venue} />}
        onPress={() => router.push({ pathname: '/venue/[id]', params: { id: venue.id } })}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.common.close}
        onPress={onClose}
        hitSlop={10}
        style={styles.close}
      >
        <Ionicons name="close" size={16} color={colors.textSecondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative' },
  close: {
    position: 'absolute',
    top: -space.xs,
    right: -space.xxs,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
