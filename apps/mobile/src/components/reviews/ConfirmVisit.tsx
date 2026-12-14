import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { Platform, StyleSheet, View } from 'react-native';
import { Button, Card, Text, colors, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { errorCode } from '@/lib/errors';
import type { Review } from '@/lib/types';
import { useConfirmVisit } from '@/lib/useConfirmVisit';
import { canConfirmVisit, visitErrorMessage } from '@/lib/visit';

/** Server answers that another try cannot fix. */
const FINAL_CODES = ['visit_too_old', 'review_hidden'];

/**
 * The "Потвърди посещението" card: one sentence on what happens to the
 * location, the button, and the result. Nothing is asked before the tap.
 *
 * `afterSave`: shown by the review form once a review is saved, with
 * "Не сега"/"Готово" (`onDone`). Otherwise (venue page) it renders only while
 * the review can be confirmed, and stays to show the result.
 */
export function ConfirmVisit({
  review,
  venueId,
  afterSave = false,
  onDone,
}: {
  review: Pick<Review, 'id' | 'visitedOn' | 'isVerifiedVisit'>;
  venueId: string;
  afterSave?: boolean;
  onDone?: () => void;
}) {
  const { t } = useI18n();
  const { phase, outcome, confirm } = useConfirmVisit(review, venueId);
  const web = Platform.OS === 'web';

  if (!outcome && !canConfirmVisit(review)) return null;

  const busy = phase !== 'idle';
  const verified = outcome?.kind === 'verified';
  const failure = outcome && outcome.kind !== 'verified' ? outcome : null;
  const final = failure?.kind === 'error' && FINAL_CODES.includes(errorCode(failure.error) ?? '');
  const blocked = failure?.kind === 'location' && failure.problem === 'blocked' && !web;

  return (
    <Card style={styles.card}>
      {afterSave ? (
        <>
          <Text variant="heading" accessibilityRole="header">
            {t.visit.savedTitle}
          </Text>
          {!verified ? <Text variant="body">{t.visit.savedBody}</Text> : null}
        </>
      ) : null}

      {verified ? (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle" size={22} color={colors.trust} />
          <Text variant="bodyStrong" tone="trust" style={styles.flex}>
            {t.visit.verified}
          </Text>
        </View>
      ) : (
        <>
          <Text variant="caption" tone="secondary">
            {t.visit.explain}
          </Text>
          {failure ? (
            <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
              {visitErrorMessage(failure, t, web)}
            </Text>
          ) : null}
          {busy ? (
            <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
              {phase === 'locating' ? t.visit.locating : t.visit.checking}
            </Text>
          ) : null}
          {blocked ? (
            <Button label={t.near.openSettings} variant="secondary" onPress={() => void Linking.openSettings()} />
          ) : null}
          {!final ? (
            <Button
              label={t.visit.confirm}
              variant={afterSave ? 'primary' : 'secondary'}
              loading={busy}
              leading={<Ionicons name="location-outline" size={20} color={afterSave ? colors.textOnPrimary : colors.text} />}
              onPress={() => void confirm()}
            />
          ) : null}
        </>
      )}

      {afterSave && onDone ? (
        <Button label={verified || final ? t.visit.done : t.visit.notNow} variant="ghost" onPress={onDone} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  flex: { flex: 1 },
});
