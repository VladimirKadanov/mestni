import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';
import { colors, radius } from '@mestni/ui';
import type { VenueSummary } from '@/lib/types';
import { photoSrc } from './PhotoThumb';

/** The venue's newest photo, small, before its name. Nothing (and no gap) when it has none, as most don't. */
export function CoverThumb({ venue }: { venue: Pick<VenueSummary, 'coverPhoto'> }) {
  if (!venue.coverPhoto) return null;
  return (
    <Image
      source={photoSrc(venue.coverPhoto.urls.thumb)}
      style={styles.cover}
      contentFit="cover"
      transition={150}
      recyclingKey={venue.coverPhoto.id}
      accessible={false}
    />
  );
}

const styles = StyleSheet.create({
  cover: { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: colors.field },
});
