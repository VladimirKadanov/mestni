import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { Button, Card, Text, VenueCard, colors, space } from '@mestni/ui';
import { LocationNotice } from '@/components/LocationNotice';
import { OsmAttribution } from '@/components/OsmAttribution';
import { EmptyState, ErrorState, type EmptyAction } from '@/components/StateView';
import { CoverThumb } from '@/components/photos/CoverThumb';
import { useI18n } from '@/i18n/I18nProvider';
import { cityName, reviewCountLabel, scoreLabel, venueMeta, venueName } from '@/lib/format';
import { DEFAULT_NEAR_RADIUS_M, areaAround } from '@/lib/geo';
import { useLocation } from '@/lib/location';
import { useMapVenues } from '@/lib/useMapVenues';
import { useCityCenter } from './useCityCenter';
import type { VenueMapProps } from './types';

/**
 * The map screen where no map can be drawn (the web, or an Android build
 * without a Google Maps key): the same venues as a list, with a note.
 */
export function MapListFallback({ cuisine, onClearCuisine, note }: VenueMapProps & { note: string }) {
  const { t, locale, fill } = useI18n();
  const router = useRouter();
  const location = useLocation();
  const { center: cityCenter, city } = useCityCenter();
  const [aroundMe, setAroundMe] = useState(false);

  const mine = aroundMe && location.coords ? location.coords : null;
  const area = areaAround(mine ?? cityCenter, DEFAULT_NEAR_RADIUS_M);
  // Distances from the city centre would read as "from you": only ask for them around the person.
  const { venues: items, truncated, isFetching, isError, error, refetch } = useMapVenues(area, {
    cuisine,
    distanceFrom: mine,
  });

  const emptyActions: EmptyAction[] = cuisine ? [{ label: t.filters.clearCuisine, onPress: onClearCuisine }] : [];

  const header = (
    <View style={styles.header}>
      <Card style={styles.note}>
        <Ionicons name="map-outline" size={20} color={colors.textSecondary} />
        <Text variant="caption" tone="secondary" style={styles.flex}>
          {note}
        </Text>
      </Card>
      <View style={styles.row}>
        <Button
          label={t.map.myLocation}
          variant="secondary"
          fullWidth={false}
          leading={<Ionicons name="locate" size={18} color={colors.text} />}
          onPress={() => {
            setAroundMe(true);
            void location.locate();
          }}
        />
        {isFetching ? <ActivityIndicator color={colors.primary} accessibilityLabel={t.map.loading} /> : null}
      </View>
      {aroundMe ? <LocationNotice onDismiss={() => setAroundMe(false)} /> : null}
      <Text variant="overline" tone="secondary">
        {mine ? t.map.aroundYou : city ? fill(t.map.aroundCity, { city: cityName(city, locale) }) : t.map.aroundYou}
      </Text>
      {truncated ? (
        <Text variant="caption" tone="secondary">
          {fill(t.map.listTop, { count: items.length })}
        </Text>
      ) : null}
    </View>
  );

  return (
    <FlatList
      data={items}
      keyExtractor={(v) => v.id}
      contentContainerStyle={styles.content}
      ListHeaderComponent={header}
      ItemSeparatorComponent={Separator}
      ListEmptyComponent={
        isError ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : isFetching ? undefined : (
          <EmptyState message={t.map.none} actions={emptyActions} />
        )
      }
      renderItem={({ item }) => (
        <VenueCard
          name={venueName(item, locale)}
          meta={venueMeta(item, locale)}
          reviewCountLabel={reviewCountLabel(item.score.reviewCount, t, locale)}
          score={item.score.value}
          scoreLabel={scoreLabel(item.score, t, locale)}
          locale={locale}
          leading={<CoverThumb venue={item} />}
          onPress={() => router.push({ pathname: '/venue/[id]', params: { id: item.id } })}
        />
      )}
      ListFooterComponent={<OsmAttribution />}
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  content: { padding: space.md, flexGrow: 1 },
  header: { gap: space.sm, paddingBottom: space.sm },
  note: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  separator: { height: space.sm },
});
