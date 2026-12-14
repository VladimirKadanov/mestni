import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Chip, RatingBars, Text, TextField, colors, radius, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { relativeDate } from '@/lib/format';
import { HIDE_REASONS, MAX_DECISION_NOTE, ownerErrorMessage } from '@/lib/owner';
import { useHideReview, useRejectReport } from '@/lib/ownerQueries';
import type { AdminReport, HideReason } from '@/lib/types';
import { useLeaveOnForbidden } from './useLeaveOnForbidden';

export type ModerationResult = { message: string; warning: string | null };

/**
 * One open report: the review, the reporter's reason and note, and the
 * actions. "Hide review" opens the reason and the explanation the author is
 * emailed. The outcome is reported to the parent, which keeps it on screen
 * after the report leaves the queue.
 */
export function AdminReportCard({ report, onDone }: { report: AdminReport; onDone: (r: ModerationResult) => void }) {
  const { t, locale, fill } = useI18n();
  const router = useRouter();
  const [hiding, setHiding] = useState(false);
  const [reason, setReason] = useState<HideReason | null>(null);
  const [explanation, setExplanation] = useState('');
  const [missing, setMissing] = useState<'reason' | 'explanation' | null>(null);
  const hide = useHideReview();
  const reject = useRejectReport();
  const r = report.review;
  useLeaveOnForbidden(hide.error, reject.error);

  const submitHide = () => {
    const text = explanation.trim();
    if (!reason) return setMissing('reason');
    if (!text) return setMissing('explanation');
    hide.mutate(
      { reviewId: r.id, venueId: r.venueId, reason, explanation: text },
      {
        onSuccess: (action) =>
          onDone({ message: t.admin.hidden, warning: action.emailSent ? null : t.admin.hiddenEmailFailed }),
      },
    );
  };

  const error = hide.error ?? reject.error;

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Badge label={fill(t.admin.reportReason, { reason: t.report.reasons[report.reason] })} tone="primary" />
        <Text variant="caption" tone="secondary">
          {relativeDate(report.createdAt, t, locale)}
        </Text>
      </View>
      {report.note ? (
        <View style={styles.quote}>
          <Text variant="label" tone="secondary">
            {t.admin.reporterNote}
          </Text>
          <Text variant="body">{report.note}</Text>
        </View>
      ) : null}

      <View style={styles.review}>
        <Text variant="bodyStrong">{fill(t.admin.reviewBy, { name: r.authorDisplayName ?? t.review.anonymous })}</Text>
        <RatingBars value={r.rating} accessibilityLabel={fill(t.rating.outOf, { rating: r.rating })} />
        {r.body ? <Text variant="body">{r.body}</Text> : null}
        {r.status === 'hidden' ? (
          <Text variant="caption" tone="primary">
            {t.admin.reviewHidden}
          </Text>
        ) : null}
      </View>
      <Button
        label={`${t.admin.openVenue}: ${r.venueName}`}
        variant="ghost"
        fullWidth={false}
        onPress={() => router.push({ pathname: '/venue/[id]', params: { id: r.venueId } })}
      />

      {hiding ? (
        <View style={styles.form}>
          <Text variant="label" tone="secondary">
            {t.admin.hideReasonLabel}
          </Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {HIDE_REASONS.map((x) => (
              <Chip
                key={x}
                label={t.admin.hideReasons[x]}
                selected={reason === x}
                onPress={() => {
                  setReason(x);
                  setMissing(null);
                }}
              />
            ))}
          </View>
          {missing === 'reason' ? (
            <Text variant="caption" tone="primary">
              {t.admin.reasonRequired}
            </Text>
          ) : null}
          <View style={styles.warning}>
            <Text variant="caption">{t.admin.explanationWarning}</Text>
          </View>
          <TextField
            label={t.admin.explanationLabel}
            value={explanation}
            onChangeText={(v) => {
              setExplanation(v);
              setMissing(null);
            }}
            multiline
            multilineHeight={120}
            maxLength={MAX_DECISION_NOTE}
            showCounter
            error={missing === 'explanation' ? t.admin.explanationRequired : undefined}
          />
          <Button label={t.admin.confirmHide} loading={hide.isPending} onPress={submitHide} />
          <Button label={t.common.cancel} variant="ghost" onPress={() => setHiding(false)} />
        </View>
      ) : (
        <View style={styles.actions}>
          {r.status === 'published' ? (
            <View style={styles.flex}>
              <Button label={t.admin.hide} onPress={() => setHiding(true)} />
            </View>
          ) : null}
          <View style={styles.flex}>
            <Button
              label={t.admin.rejectReport}
              variant="secondary"
              loading={reject.isPending}
              onPress={() =>
                reject.mutate(report.id, { onSuccess: () => onDone({ message: t.admin.reportRejected, warning: null }) })
              }
            />
          </View>
        </View>
      )}
      {error ? (
        <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
          {ownerErrorMessage(error, t)}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
  quote: { gap: space.xxs, paddingLeft: space.sm, borderLeftWidth: 3, borderLeftColor: colors.border },
  review: { gap: space.xs, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.background },
  form: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  warning: { padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.primaryTint },
  actions: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
});
