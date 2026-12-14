import { Image } from 'expo-image';
import { Pressable, StyleSheet } from 'react-native';
import { colors, radius } from '@mestni/ui';

/** A claim proof thumbnail. `source` carries the Authorization header; keep it stable (see ClaimProofs). */
export function ProofThumb({
  source,
  label,
  onPress,
}: {
  source: { uri: string; headers: Record<string, string> };
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => pressed && { opacity: 0.8 }}
    >
      <Image source={source} cachePolicy="none" contentFit="cover" style={styles.image} accessibilityLabel={label} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  image: { width: 96, height: 96, borderRadius: radius.sm, backgroundColor: colors.field },
});
