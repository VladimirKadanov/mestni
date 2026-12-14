import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, palette, space, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import type { Photo } from '@/lib/types';
import { photoSrc } from './PhotoThumb';

export interface ViewerPhoto extends Photo {
  /** Shown under the photo, e.g. "от Мария". */
  caption?: string;
  /**
   * Request headers for the image, e.g. the session's Authorization for
   * claim proofs (admins only). Such images are never cached.
   */
  headers?: Record<string, string>;
}

/**
 * Full-screen photos: swipe sideways between them (arrows too, for the web
 * and for screen readers), close with the button or the system back.
 * `index` null hides the viewer.
 */
export function PhotoViewer({
  photos,
  index,
  onClose,
  onEndReached,
}: {
  photos: ViewerPhoto[];
  index: number | null;
  onClose: () => void;
  /** Load more photos when the last one is reached (the venue's photo pages). */
  onEndReached?: () => void;
}) {
  return (
    <Modal visible={index != null} animationType="fade" onRequestClose={onClose} transparent={false} statusBarTranslucent>
      {index != null ? <ViewerBody photos={photos} start={index} onClose={onClose} onEndReached={onEndReached} /> : null}
    </Modal>
  );
}

function ViewerBody({
  photos,
  start,
  onClose,
  onEndReached,
}: {
  photos: ViewerPhoto[];
  start: number;
  onClose: () => void;
  onEndReached?: () => void;
}) {
  const { t, fill } = useI18n();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<ViewerPhoto>>(null);
  const [current, setCurrent] = useState(Math.min(start, Math.max(0, photos.length - 1)));
  // A horizontal list doesn't give its items a height: measure the space for them.
  const [height, setHeight] = useState(0);

  const onViewable = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const first = viewableItems[0];
    if (first?.index != null) setCurrent(first.index);
  }).current;

  const go = useCallback(
    (to: number) => {
      if (to < 0 || to >= photos.length) return;
      setCurrent(to);
      list.current?.scrollToIndex({ index: to, animated: true });
    },
    [photos.length],
  );

  // One object per photo: on the web an image with headers is fetched again whenever its source object changes.
  const sources = useMemo(
    () =>
      new Map(
        photos.map((p) => [p.id, p.headers ? { uri: photoSrc(p.urls.large), headers: p.headers } : photoSrc(p.urls.large)]),
      ),
    [photos],
  );

  const photo = photos[current];
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.top}>
        <Text variant="label" style={styles.light} accessibilityLiveRegion="polite">
          {fill(t.photos.photoOf, { index: current + 1, total: photos.length })}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.common.close}
          onPress={onClose}
          hitSlop={8}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}
        >
          <Ionicons name="close" size={26} color={palette.white} />
        </Pressable>
      </View>

      <FlatList
        ref={list}
        data={photos}
        keyExtractor={(p) => p.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={current}
        getItemLayout={(_d, i) => ({ length: width, offset: width * i, index: i })}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        style={styles.flex}
        onLayout={(e) => setHeight(Math.round(e.nativeEvent.layout.height))}
        renderItem={({ item, index: i }) => (
          <View style={{ width, height }}>
            <Image
              source={sources.get(item.id)}
              placeholder={item.headers ? undefined : photoSrc(item.urls.thumb)}
              cachePolicy={item.headers ? 'none' : undefined}
              placeholderContentFit="contain"
              contentFit="contain"
              transition={150}
              style={styles.flex}
              accessibilityLabel={fill(t.photos.photoOf, { index: i + 1, total: photos.length })}
            />
          </View>
        )}
      />

      <View style={styles.bottom}>
        <Arrow icon="chevron-back" label={t.photos.previous} disabled={current <= 0} onPress={() => go(current - 1)} />
        <Text variant="caption" style={[styles.light, styles.caption]} numberOfLines={1}>
          {photo?.caption ?? ''}
        </Text>
        <Arrow
          icon="chevron-forward"
          label={t.photos.next}
          disabled={current >= photos.length - 1}
          onPress={() => go(current + 1)}
        />
      </View>
    </SafeAreaView>
  );
}

function Arrow({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'chevron-back' | 'chevron-forward';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.round, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Ionicons name={icon} size={26} color={palette.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.ink },
  flex: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  light: { color: palette.white },
  caption: { flex: 1, textAlign: 'center' },
  round: {
    width: touch.min,
    height: touch.min,
    borderRadius: touch.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  pressed: { backgroundColor: 'rgba(255,255,255,0.25)' },
  disabled: { opacity: 0.3 },
});
