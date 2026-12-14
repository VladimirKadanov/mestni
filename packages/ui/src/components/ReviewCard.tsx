import { Pressable, StyleSheet, View } from 'react-native';
import { space, touch } from '../theme/tokens';
import { Card } from './Card';
import { RatingBars } from './RatingBars';
import { Text } from './Text';

export interface ReviewCardProps {
  author: string;
  /** Already-localized, e.g. "преди 2 дни". */
  dateLabel: string;
  rating: number;
  /** Already-localized, e.g. "4 от 5". */
  ratingLabel: string;
  text: string;
  /** Shown under the text when set, e.g. a "Потвърдено посещение" Badge (stage 3). */
  badge?: React.ReactNode;
  /** Shown under the text, e.g. the review's photos as thumbnails. */
  media?: React.ReactNode;
  reportLabel?: string;
  onReport?: () => void;
  /** Shown last, e.g. the venue's reply to the review. */
  reply?: React.ReactNode;
}

export function ReviewCard({
  author,
  dateLabel,
  rating,
  ratingLabel,
  text,
  badge,
  media,
  reportLabel,
  onReport,
  reply,
}: ReviewCardProps) {
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text variant="bodyStrong" style={styles.author}>
          {author}
        </Text>
        <Text variant="caption" tone="secondary" style={styles.date}>
          {dateLabel}
        </Text>
      </View>
      <RatingBars value={rating} accessibilityLabel={ratingLabel} />
      {text ? (
        <Text variant="body" style={styles.body}>
          {text}
        </Text>
      ) : null}
      {media}
      {badge}
      {onReport && reportLabel ? (
        <Pressable accessibilityRole="button" onPress={onReport} hitSlop={8} style={styles.report}>
          <Text variant="caption" tone="secondary" style={styles.reportText}>
            {reportLabel}
          </Text>
        </Pressable>
      ) : null}
      {reply}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.xs },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  author: { fontSize: 16 },
  date: { fontSize: 13 },
  body: { fontSize: 15, lineHeight: 22 },
  report: { alignSelf: 'flex-start', minHeight: touch.min - 12, justifyContent: 'center' },
  reportText: { fontSize: 13 },
});
