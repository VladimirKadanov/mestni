import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, colors, radius, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { formatInteger } from '@/i18n/translate';
import type { Photo } from '@/lib/types';
import { PhotoThumb } from './PhotoThumb';

const STRIP_SIZE = 104;
const REVIEW_SIZE = 72;

/**
 * The venue's newest photos in a sideways row (the first is the cover), and
 * a tile to all of them. Hidden when the venue has none.
 */
export function PhotoStrip({
  photos,
  total,
  onOpen,
  onShowAll,
}: {
  photos: Photo[];
  total: number;
  onOpen: (index: number) => void;
  onShowAll: () => void;
}) {
  const { t, fill, locale } = useI18n();
  if (!photos.length) return null;
  const allLabel = fill(t.photos.all, { count: formatInteger(total, locale) });
  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.row}>
        {photos.map((p, i) => (
          <PhotoThumb
            key={p.id}
            photo={p}
            size={i === 0 ? STRIP_SIZE * 1.5 : STRIP_SIZE}
            label={fill(t.photos.photoOf, { index: i + 1, total })}
            onPress={() => onOpen(i)}
          />
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={allLabel}
          onPress={onShowAll}
          style={({ pressed }) => [styles.all, pressed && { backgroundColor: colors.border }]}
        >
          <Ionicons name="images-outline" size={24} color={colors.text} />
          <Text variant="label" style={styles.allText}>
            {allLabel}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

/** A review's photos as small thumbnails under its text. */
export function ReviewPhotos({ photos, onOpen }: { photos: Photo[]; onOpen: (index: number) => void }) {
  const { t, fill } = useI18n();
  if (!photos.length) return null;
  return (
    <View style={styles.reviewRow}>
      {photos.map((p, i) => (
        <PhotoThumb
          key={p.id}
          photo={p}
          size={REVIEW_SIZE}
          label={fill(t.photos.photoOf, { index: i + 1, total: photos.length })}
          onPress={() => onOpen(i)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  // Bleed to the screen edges like the chip rows.
  scroll: { marginHorizontal: -space.md, flexGrow: 0 },
  row: { gap: space.xs, paddingHorizontal: space.md, alignItems: 'flex-end' },
  all: {
    width: STRIP_SIZE,
    height: STRIP_SIZE,
    borderRadius: radius.sm,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xxs,
    padding: space.xs,
  },
  allText: { textAlign: 'center' },
  reviewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
