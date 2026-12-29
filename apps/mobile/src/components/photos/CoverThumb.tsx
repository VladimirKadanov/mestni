import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';
import { colors, radius } from '@mestni/ui';
import { stitchUri } from '@/lib/stitchPng';
import type { VenueSummary } from '@/lib/types';
import { photoSrc } from './PhotoThumb';

/**
 * The venue's newest photo, small, before its name. Most venues have none
 * yet: they get an embroidery pattern of their own, so rows line up.
 */
export function CoverThumb({ venue }: { venue: Pick<VenueSummary, 'id' | 'coverPhoto'> }) {
  const photo = venue.coverPhoto;
  return (
    <Image
      source={photo ? photoSrc(photo.urls.thumb) : stitchUri(venue.id)}
      style={styles.cover}
      contentFit="cover"
      transition={photo ? 150 : 0}
      // Drawn here in a moment: no need to fill the phone's storage with them.
      cachePolicy={photo ? 'disk' : 'memory'}
      recyclingKey={photo?.id ?? venue.id}
      accessible={false}
    />
  );
}

const styles = StyleSheet.create({
  cover: { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: colors.field },
});
