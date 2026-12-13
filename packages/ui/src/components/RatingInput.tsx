import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, space, touch } from '../theme/tokens';
import { Text } from './Text';

export interface RatingInputProps {
  value: number | null;
  onChange: (value: number) => void;
  /** Five words, lowest first, e.g. ['Слабо', 'Средно', 'Добро', 'Много добро', 'Изключително']. */
  labels: readonly [string, string, string, string, string];
}

/** Pick a rating 1–5: five large segments, filled up to the choice, with the word below. */
export function RatingInput({ value, onChange, labels }: RatingInputProps) {
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup">
      <View style={styles.row}>
        {labels.map((label, idx) => {
          const n = idx + 1;
          const on = value != null && n <= value;
          return (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityLabel={`${n} – ${label}`}
              accessibilityState={{ checked: value === n }}
              onPress={() => onChange(n)}
              style={[styles.seg, { backgroundColor: on ? colors.primary : colors.field }]}
            >
              <Text variant="bodyStrong" tone={on ? 'onPrimary' : 'secondary'} style={styles.num}>
                {String(n)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="label" tone="primary" style={styles.word}>
        {value != null ? `${value} · ${labels[value - 1]}` : ' '}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  row: { flexDirection: 'row', gap: 6 },
  seg: {
    flex: 1,
    height: touch.control,
    borderRadius: radius.sm + 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  num: { fontSize: 18 },
  word: { fontSize: 15, minHeight: 20 },
});
