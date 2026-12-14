import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, ShevitsaMark, Text, VenueCard, colors, fontFamily, palette, space } from '@mestni/ui';
import { ChipRow } from '@/components/ChipRow';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { cuisineChips } from '@/lib/cuisines';
import { cityName, cuisineName, reviewCountLabel, scoreLabel, venueMeta, venueName } from '@/lib/format';
import { usePrefs } from '@/lib/prefs';
import { useCities, useCuisines, useRankings } from '@/lib/queries';
import type { RankedVenue } from '@/lib/types';

/**
 * The city's top venues by score, overall or for one cuisine. Only venues
 * with a visible score (3+ reviews) are ranked, so early on the list is
 * often empty: the empty state says why and invites a review.
 */
export default function RankingsScreen() {
  const { t, locale, fill } = useI18n();
  const router = useRouter();
  const { city } = usePrefs();
  const cities = useCities();
  const cuisines = useCuisines(city);
  const [cuisine, setCuisine] = useState<string | null>(null);
  const rankings = useRankings(city, cuisine);

  const cityObj = cities.data?.find((c) => c.slug === city);
  const cityLabel = cityObj ? cityName(cityObj, locale) : '';
  const cuisineObj = cuisines.data?.find((c) => c.slug === cuisine);

  const header = (
    <View style={styles.header}>
      <Text variant="title" accessibilityRole="header">
        {cuisineObj
          ? fill(t.rankings.headingCuisine, { city: cityLabel, cuisine: cuisineName(cuisineObj, locale) })
          : fill(t.rankings.heading, { city: cityLabel })}
      </Text>
      {cuisines.data?.length ? (
        <ChipRow
          label={t.discover.cuisineLabel}
          options={[
            { value: null, label: t.rankings.allCuisines },
            ...cuisineChips(cuisines.data, cuisine).map((c) => ({ value: c.slug, label: cuisineName(c, locale) })),
          ]}
          selected={cuisine}
          onSelect={setCuisine}
        />
      ) : null}
      <Text variant="caption" tone="secondary">
        {t.rankings.explain}
      </Text>
    </View>
  );

  const empty = rankings.isPending ? (
    <Loading />
  ) : rankings.isError ? (
    <ErrorState error={rankings.error} onRetry={() => void rankings.refetch()} />
  ) : (
    <Card style={styles.empty}>
      <ShevitsaMark size={35} />
      <Text variant="heading" style={styles.center}>
        {t.rankings.emptyTitle}
      </Text>
      <Text variant="body" tone="secondary" style={styles.center}>
        {cuisineObj
          ? fill(t.rankings.emptyCuisine, { cuisine: cuisineName(cuisineObj, locale) })
          : fill(t.rankings.empty, { city: cityLabel })}
      </Text>
      <Button
        label={t.rankings.findPlaces}
        leading={<Ionicons name="create-outline" size={20} color={colors.textOnPrimary} />}
        onPress={() => router.navigate('/')}
      />
      {cuisine ? <Button label={t.rankings.allCuisines} variant="secondary" onPress={() => setCuisine(null)} /> : null}
    </Card>
  );

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <Stack.Screen options={{ title: t.rankings.title }} />
      <FlatList
        data={rankings.data ?? []}
        keyExtractor={(v) => v.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ItemSeparatorComponent={Separator}
        renderItem={({ item }) => <RankedRow venue={item} />}
      />
    </SafeAreaView>
  );
}

function RankedRow({ venue }: { venue: RankedVenue }) {
  const { t, locale, fill } = useI18n();
  const router = useRouter();
  const rankText = fill(t.rankings.rank, { rank: venue.rank });
  return (
    <VenueCard
      name={venueName(venue, locale)}
      meta={venueMeta(venue, locale)}
      reviewCountLabel={reviewCountLabel(venue.score.reviewCount, t, locale)}
      score={venue.score.value}
      // The rank is in the row's spoken label through the score label.
      scoreLabel={`${rankText}, ${scoreLabel(venue.score, t, locale)}`}
      locale={locale}
      leading={<RankBadge rank={venue.rank} />}
      onPress={() => router.push({ pathname: '/venue/[id]', params: { id: venue.id } })}
    />
  );
}

/** 1, 2 and 3 in honey (the colour of the top score band); the rest on sand. */
function RankBadge({ rank }: { rank: number }) {
  const podium = rank <= 3;
  return (
    <View style={[styles.badge, podium ? styles.podium : styles.plain]} accessible={false}>
      <Text style={[styles.badgeText, rank >= 100 && styles.badgeTextSmall]}>{rank}</Text>
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, paddingBottom: space.xxl, flexGrow: 1 },
  header: { gap: space.md, paddingBottom: space.md },
  separator: { height: space.sm },
  empty: { alignItems: 'center', gap: space.md, padding: space.lg },
  center: { textAlign: 'center' },
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  podium: { backgroundColor: palette.honey },
  plain: { backgroundColor: colors.field },
  badgeText: { fontFamily: fontFamily.display, fontSize: 22, lineHeight: 26, color: colors.text },
  badgeTextSmall: { fontSize: 16, lineHeight: 20 },
});
