import { Image } from 'expo-image';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '@mestni/ui';
import { API_URL } from '@/lib/api';
import { resolvePhotoUrl } from '@/lib/photos';
import type { Photo } from '@/lib/types';

/** A server photo URL, ready for an image source (path-absolute URLs go on the API base). */
export function photoSrc(url: string): string {
  return resolvePhotoUrl(url, API_URL);
}

/** A square thumbnail of a review photo; tap to open it. */
export function PhotoThumb({
  photo,
  size,
  label,
  onPress,
  style,
}: {
  photo: Photo;
  size: number;
  label: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const image = (
    <Image
      source={photoSrc(photo.urls.thumb)}
      style={[styles.image, { width: size, height: size }]}
      contentFit="cover"
      transition={150}
      accessibilityLabel={label}
      recyclingKey={photo.id}
    />
  );
  if (!onPress) return image;
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && { opacity: 0.8 }]}
    >
      {image}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  image: { borderRadius: radius.sm, backgroundColor: colors.field },
});
