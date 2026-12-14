import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '@mestni/ui';
import { PhotoThumb } from '@/components/photos/PhotoThumb';
import { PhotoViewer } from '@/components/photos/PhotoViewer';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { formatInteger } from '@/i18n/translate';
import { venueName } from '@/lib/format';
import { useVenue, useVenuePhotos } from '@/lib/queries';

const COLUMNS = 3;
const GAP = space.xxs;

/** All of a venue's photos, newest first, in a grid that loads more as it scrolls. */
export default function VenuePhotosScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, fill, locale } = useI18n();
  const { width } = useWindowDimensions();
  const venue = useVenue(id);
  const photos = useVenuePhotos(id, true, 30);
  const [open, setOpen] = useState<number | null>(null);

  if (photos.isPending) return <Loading />;
  if (photos.isError) return <ErrorState error={photos.error} onRetry={() => void photos.refetch()} />;
  const items = photos.data.pages.flatMap((p) => p.items);
  const total = Math.max(venue.data?.photoCount ?? 0, items.length);
  // The screen's width, capped so the grid stays sensible on a wide browser window.
  const gridWidth = Math.min(width, 720) - space.md * 2;
  const size = Math.floor((gridWidth - GAP * (COLUMNS - 1)) / COLUMNS);
  const more = () => {
    if (photos.hasNextPage && !photos.isFetchingNextPage) void photos.fetchNextPage();
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <Stack.Screen
        options={{
          title: venue.data
            ? `${venueName(venue.data, locale)} · ${fill(t.photos.all, { count: formatInteger(total, locale) })}`
            : t.photos.title,
        }}
      />
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        numColumns={COLUMNS}
        contentContainerStyle={styles.content}
        columnWrapperStyle={styles.row}
        ListEmptyComponent={<EmptyState message={t.photos.gridEmpty} />}
        renderItem={({ item, index }) => (
          <PhotoThumb
            photo={item}
            size={size}
            label={fill(t.photos.photoOf, { index: index + 1, total })}
            onPress={() => setOpen(index)}
          />
        )}
        onEndReachedThreshold={0.5}
        onEndReached={more}
        ListFooterComponent={
          photos.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.footer} /> : <View />
        }
      />
      <PhotoViewer
        photos={items.map((p) => ({ ...p, caption: fill(t.photos.by, { name: p.author.displayName ?? t.review.anonymous }) }))}
        index={open}
        onClose={() => setOpen(null)}
        onEndReached={more}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: GAP, flexGrow: 1 },
  row: { gap: GAP },
  footer: { marginVertical: space.lg },
});
