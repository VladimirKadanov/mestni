import type { ReactNode } from 'react';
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
  /**
   * Already-localized spoken score, e.g. "Оценка 4,31 от 5" or
   * "Все още няма достатъчно ревюта". The row's accessibilityLabel replaces
   * what screen readers read from the children, so the score must be in it.
   */
  scoreLabel: string;
  locale?: string;
  onPress?: () => void;
  /**
   * Optional thing before the name, e.g. a rank number or a small photo.
   * Most venues have neither: without it the row looks as before. Give it a
   * fixed size so rows line up.
   */
  leading?: ReactNode;
  /** Optional, after the review count, e.g. "Open". Put its words in `statusLabel` too. */
  status?: ReactNode;
  /** Spoken after the rest of the row, e.g. "open until 23:00". */
  statusLabel?: string;
}

/** One row in discovery and search results. */
export function VenueCard({
  name,
  meta,
  reviewCountLabel,
  score,
  scoreLabel,
  locale = 'bg',
  onPress,
  leading,
  status,
  statusLabel,
}: VenueCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${scoreLabel}, ${[meta, reviewCountLabel, statusLabel].filter(Boolean).join(', ')}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {leading}
      <View style={styles.text}>
        <Text variant="bodyStrong" style={styles.name} numberOfLines={2}>
          {name}
        </Text>
        {meta ? (
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
        <View style={styles.last}>
          <Text variant="caption" tone="secondary">
            {reviewCountLabel}
          </Text>
          {status}
        </View>
      </View>
      {/* The tile keeps to the top of its own box; the box is centred in the row. */}
      <View>
        <ScoreTile score={score} locale={locale} accessibilityLabel={scoreLabel} />
      </View>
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
  last: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.xs },
});
