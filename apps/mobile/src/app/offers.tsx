import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Card, Text, colors, space } from '@mestni/ui';
import { ChipRow } from '@/components/ChipRow';
import { OfferText } from '@/components/revenue/VenueRevenueParts';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { cityName, venueMeta, venueName } from '@/lib/format';
import { usePrefs } from '@/lib/prefs';
import { useCities } from '@/lib/queries';
import { useCityOffers } from '@/lib/revenueQueries';

/** Running offers of the city's venues. All of it is advertising, and says so. */
export default function OffersScreen() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { city, setCity } = usePrefs();
  const cities = useCities();
  const offers = useCityOffers(city);
  const items = offers.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <FlatList
        data={items}
        keyExtractor={(o) => o.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text variant="caption" tone="secondary">
              {t.offers.intro}
            </Text>
            {cities.data && cities.data.length > 1 ? (
              <ChipRow
                label={t.discover.cityLabel}
                options={cities.data.map((c) => ({ value: c.slug, label: cityName(c, locale) }))}
                selected={city}
                onSelect={(slug) => {
                  if (slug) setCity(slug);
                }}
              />
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t.ads.label}: ${item.title}, ${venueName(item.venue, locale)}`}
            onPress={() => router.push({ pathname: '/venue/[id]', params: { id: item.venue.id } })}
            style={({ pressed }) => pressed && { opacity: 0.8 }}
          >
            <Card style={styles.card}>
              <Badge label={t.ads.label} tone="primary" />
              <OfferText offer={item} />
              <View>
                <Text variant="bodyStrong" tone="primary">
                  {venueName(item.venue, locale)}
                </Text>
                <Text variant="caption" tone="secondary">
                  {venueMeta(item.venue, locale)}
                </Text>
              </View>
            </Card>
          </Pressable>
        )}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        ListEmptyComponent={
          offers.isPending ? (
            <Loading />
          ) : offers.isError ? (
            <ErrorState error={offers.error} onRetry={() => void offers.refetch()} />
          ) : (
            <EmptyState message={t.offers.empty} />
          )
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (offers.hasNextPage && !offers.isFetchingNextPage) void offers.fetchNextPage();
        }}
        ListFooterComponent={
          offers.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.footer} /> : undefined
        }
        refreshing={offers.isRefetching && !offers.isFetchingNextPage}
        onRefresh={() => void offers.refetch()}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, paddingBottom: space.xxl, flexGrow: 1 },
  header: { gap: space.sm, marginBottom: space.md },
  card: { gap: space.sm },
  footer: { marginVertical: space.lg },
});
