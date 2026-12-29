import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, Text, TextField, space } from '@mestni/ui';
import { Screen } from '@/components/Screen';
import { useI18n } from '@/i18n/I18nProvider';
import { errorCode, errorMessage } from '@/lib/errors';
import { useReportReview } from '@/lib/queries';
import type { ReportReason } from '@/lib/types';

const REASONS: ReportReason[] = ['spam', 'fake', 'offensive', 'conflict_of_interest', 'other'];

/** Report a review for moderation (one report per review per person). */
export default function ReportScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const { reviewId } = useLocalSearchParams<{ reviewId: string }>();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const report = useReportReview();

  if (report.isSuccess) {
    return (
      <Screen edges={['bottom']}>
        <Text variant="heading">{t.report.thanks}</Text>
        <Button label={t.common.close} onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen scroll edges={['bottom']}>
      <Text variant="heading" accessibilityRole="header">
        {t.report.question}
      </Text>
      <View style={styles.reasons} accessibilityRole="radiogroup">
        {REASONS.map((r) => (
          <Chip key={r} label={t.report.reasons[r]} selected={reason === r} onPress={() => setReason(r)} />
        ))}
      </View>
      <TextField label={t.report.noteLabel} value={note} onChangeText={setNote} multiline multilineHeight={110} maxLength={1000} />
      {report.error && errorCode(report.error) !== 'unauthorized' ? (
        <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
          {errorMessage(report.error, t)}
        </Text>
      ) : null}
      <Button
        label={t.report.send}
        disabled={!reason}
        loading={report.isPending}
        onPress={() =>
          reason &&
          report.mutate(
            { reviewId, reason, note: note.trim() || undefined },
            {
              // Signing in comes back to this form, still filled in.
              onError: (err) => {
                if (errorCode(err) === 'unauthorized') router.push('/sign-in');
              },
            },
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
