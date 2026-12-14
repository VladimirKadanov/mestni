import { StyleSheet, View } from 'react-native';
import { Button, Text, colors, radius, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import type { ModerationResult } from './AdminReportCard';

/** The outcome of the last decision, kept on screen after the item leaves the queue. */
export function ResultBanner({ result, onClose }: { result: ModerationResult; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <View style={[styles.box, result.warning ? styles.warn : styles.ok]} accessibilityLiveRegion="polite">
      <Text variant="body">{result.message}</Text>
      {result.warning ? <Text variant="bodyStrong">{result.warning}</Text> : null}
      <Button label={t.common.close} variant="ghost" fullWidth={false} onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.xs, padding: space.md, borderRadius: radius.card, marginBottom: space.sm },
  ok: { backgroundColor: colors.trustTint },
  warn: { backgroundColor: colors.primaryTint },
});
