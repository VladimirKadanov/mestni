import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Badge, Text, colors, radius, space, touch } from '@mestni/ui';
import { VenueRow } from '@/components/VenueRow';
import { useI18n } from '@/i18n/I18nProvider';
import { useHighlight } from '@/lib/revenueQueries';
import { trackVenue } from '@/lib/venueEvents';

/**
 * One venue on the paid plan, above the results and apart from them. Labeled
 * as an advertisement, with who pays and how it was picked (EU Digital
 * Services Act, Art. 26). Nothing at all when no venue pays.
 */
export function HighlightCard({ city, cuisine, enabled = true }: { city: string; cuisine: string | null; enabled?: boolean }) {
  const { t } = useI18n();
  const [explain, setExplain] = useState(false);
  const { data } = useHighlight(city, cuisine, enabled);
  const venue = enabled ? data?.venue : undefined;
  const venueId = venue?.id;

  useEffect(() => {
    if (venueId) trackVenue(venueId, 'highlight_view');
  }, [venueId]);
  if (!venue) return null;

  return (
    <View style={styles.box}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: explain }}
        accessibilityLabel={`${t.ads.label}. ${t.ads.highlightedBy}. ${t.ads.why}`}
        onPress={() => setExplain((v) => !v)}
        style={styles.head}
      >
        <View>
          <Badge label={t.ads.label} tone="primary" />
        </View>
        <Text variant="caption" tone="secondary" style={styles.flex}>
          {t.ads.highlightedBy}
        </Text>
        <Ionicons name={explain ? 'chevron-up' : 'information-circle-outline'} size={20} color={colors.textSecondary} />
      </Pressable>
      {explain ? (
        <Text variant="caption" style={styles.why}>
          {t.ads.explanation}
        </Text>
      ) : null}
      <VenueRow venue={venue} onOpen={() => trackVenue(venue.id, 'highlight_open')} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: space.xxs, paddingTop: 0, borderRadius: radius.card + space.xxs, backgroundColor: colors.primaryTint },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: touch.min, paddingLeft: space.xxs, paddingRight: space.sm },
  flex: { flex: 1 },
  why: { paddingHorizontal: space.md, paddingBottom: space.sm },
});
