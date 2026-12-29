import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, colors, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import type { VenueDetail } from '@/lib/types';
import { callVenue, openMenu, openVenueInMaps, openWebsite } from './venueLinks';

/** What people open a venue for, one tap each. Only what the venue has. */
export function QuickActions({ venue: v }: { venue: VenueDetail }) {
  const { t } = useI18n();
  return (
    <View style={styles.row}>
      {v.phone ? <Action icon="call" label={t.browse.call} onPress={() => callVenue(v)} /> : null}
      <Action icon="navigate" label={t.browse.route} onPress={() => openVenueInMaps(v, 'directions')} />
      {v.website ? <Action icon="globe-outline" label={t.browse.site} onPress={() => openWebsite(v)} /> : null}
      {v.menuUrl ? <Action icon="restaurant" label={t.browse.menu} onPress={() => openMenu(v)} /> : null}
    </View>
  );
}

function Action({ icon, label, onPress }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}>
      <View style={styles.icon}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <Text variant="label" style={styles.label}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.xs },
  action: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: space.xxs },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryTint,
  },
  label: { textAlign: 'center' },
});
