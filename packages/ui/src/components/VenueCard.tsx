import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, shadow, space } from '../theme/tokens';
import { ScoreTile } from './ScoreTile';
import { Text } from './Text';

export interface VenueCardProps {
  name: string;
  /** Already-localized line, e.g. "Българска · Оборище · €€". */
  meta: string;
  /** Already-localized, e.g. "128 ревюта". */
  reviewCountLabel: string;
  score: number | null;
  locale?: string;
  onPress?: () => void;
}

/** One row in discovery and search results. */
export function VenueCard({ name, meta, reviewCountLabel, score, locale = 'bg', onPress }: VenueCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${meta}, ${reviewCountLabel}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.text}>
        <Text variant="bodyStrong" style={styles.name} numberOfLines={2}>
          {name}
        </Text>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {meta}
        </Text>
        <Text variant="caption" tone="secondary">
          {reviewCountLabel}
        </Text>
      </View>
      <ScoreTile score={score} locale={locale} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  pressed: { backgroundColor: colors.field },
  text: { flex: 1, gap: 3, minWidth: 0 },
  name: { fontSize: 18 },
});
