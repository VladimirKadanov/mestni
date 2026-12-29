import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, space } from '@mestni/ui';
import { VenueRow } from '@/components/VenueRow';
import { useI18n } from '@/i18n/I18nProvider';
import type { VenueSummary } from '@/lib/types';

/** The tapped marker's venue, at the bottom of the map. Tap it to open the venue page. */
export function MapVenueCard({ venue, onClose }: { venue: VenueSummary; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.wrap}>
      <VenueRow venue={venue} />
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
