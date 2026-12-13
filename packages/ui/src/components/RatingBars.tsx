import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/tokens';

export interface RatingBarsProps {
  /** One review's rating, 1–5. */
  value: number;
  size?: 'sm' | 'md';
  /** Spoken label, e.g. "4 от 5". */
  accessibilityLabel: string;
}

/** A single review's rating as five bars. */
export function RatingBars({ value, size = 'sm', accessibilityLabel }: RatingBarsProps) {
  const w = size === 'sm' ? 20 : 28;
  const h = size === 'sm' ? 7 : 10;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel} style={styles.row}>
      {[1, 2, 3, 4, 5].map((i) => (
        <View
          key={i}
          style={{
            width: w,
            height: h,
            borderRadius: h / 2,
            backgroundColor: i <= value ? colors.ratingOn : colors.ratingOff,
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', gap: 3 } });
