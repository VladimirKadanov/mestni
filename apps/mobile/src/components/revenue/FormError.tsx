import { Text } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { revenueErrorMessage } from '@/lib/revenue';

/** Why the last save, answer or deletion failed, read out when it appears. */
export function FormError({ error }: { error: unknown }) {
  const { t } = useI18n();
  if (error == null) return null;
  return (
    <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
      {revenueErrorMessage(error, t)}
    </Text>
  );
}
