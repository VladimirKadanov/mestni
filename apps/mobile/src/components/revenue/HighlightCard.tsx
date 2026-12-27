import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Badge, Text, VenueCard, colors, radius, space, touch } from '@mestni/ui';
import { CoverThumb } from '@/components/photos/CoverThumb';
import { useI18n } from '@/i18n/I18nProvider';
import { reviewCountLabel, scoreLabel, venueMeta, venueName } from '@/lib/format';
import { useHighlight } from '@/lib/revenueQueries';
import { trackVenue } from '@/lib/venueEvents';

/**
 * One venue on the paid plan, above the results and apart from them. Labeled
 * as an advertisement, with who pays and how it was picked (EU Digital
 * Services Act, Art. 26). Nothing at all when no venue pays.
 */
export function HighlightCard({ city, cuisine, enabled = true }: { city: string; cuisine: string | null; enabled?: boolean }) {
  const { t, locale } = useI18n();
  const router = useRouter();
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
      <View style={styles.head}>
        <Badge label={t.ads.label} tone="primary" />
        <Text variant="caption" tone="secondary" style={styles.flex}>
          {t.ads.highlightedBy}
        </Text>
      </View>
      <VenueCard
        name={venueName(venue, locale)}
        meta={venueMeta(venue, locale)}
        reviewCountLabel={reviewCountLabel(venue.score.reviewCount, t, locale)}
        score={venue.score.value}
        scoreLabel={scoreLabel(venue.score, t, locale)}
        locale={locale}
        leading={<CoverThumb venue={venue} />}
        onPress={() => {
          trackVenue(venue.id, 'highlight_open');
          router.push({ pathname: '/venue/[id]', params: { id: venue.id } });
        }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: explain }}
        onPress={() => setExplain((v) => !v)}
        style={styles.why}
      >
        <Text variant="caption" tone="secondary" style={styles.underline}>
          {t.ads.why}
        </Text>
      </Pressable>
      {explain ? <Text variant="caption">{t.ads.explanation}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.xs, padding: space.sm, paddingBottom: space.xxs, borderRadius: radius.card, backgroundColor: colors.primaryTint },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  flex: { flex: 1 },
  why: { alignSelf: 'flex-start', minHeight: touch.min, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
});
