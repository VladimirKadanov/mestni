import Ionicons from '@expo/vector-icons/Ionicons';
import { Badge, colors } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';

/** "Потвърдено посещение" on reviews whose author confirmed being at the venue (isVerifiedVisit). */
export function VerifiedVisitBadge() {
  const { t } = useI18n();
  return (
    <Badge
      label={t.review.verified}
      tone="trust"
      accessibilityLabel={t.visit.badgeLabel}
      leading={<Ionicons name="checkmark-circle" size={16} color={colors.trust} />}
    />
  );
}
