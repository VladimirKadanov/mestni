import { StyleSheet, View } from 'react-native';
import { colors, fontFamily, radius, space } from '../theme/tokens';
import { Text } from './Text';

export type BadgeTone = 'trust' | 'primary';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  leading?: React.ReactNode;
  /** Read by screen readers instead of `label`, e.g. a longer explanation. */
  accessibilityLabel?: string;
}

/** Small pill, e.g. "Потвърдено посещение" (trust) or "Избор на местните" (primary). */
export function Badge({ label, tone = 'trust', leading, accessibilityLabel }: BadgeProps) {
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[styles.pill, { backgroundColor: tone === 'trust' ? colors.trustTint : colors.primaryTint }]}
    >
      {leading}
      <Text variant="label" tone={tone} style={styles.text}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
  },
  text: { fontFamily: fontFamily.bold },
});
