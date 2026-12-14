import { StyleSheet, View } from 'react-native';
import { Text, colors, radius, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { relativeDate } from '@/lib/format';
import type { OwnerReply } from '@/lib/types';

/**
 * Minimal display of the venue's reply under a review, used on the owner's
 * own venue page together with the reply controls. Same props as the shared
 * `OwnerReply` component (`reply`, optional `actions`), so it can be swapped
 * for that one without touching the callers.
 */
export function OwnerReplyPreview({ reply, actions }: { reply: OwnerReply; actions?: React.ReactNode }) {
  const { t, locale } = useI18n();
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text variant="label" tone="trust" style={styles.flex}>
          {t.ownerReply.title}
        </Text>
        <Text variant="caption" tone="secondary">
          {relativeDate(reply.updatedAt, t, locale)}
        </Text>
      </View>
      <Text variant="body">{reply.body}</Text>
      {actions}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: space.xxs,
    marginLeft: space.md,
    padding: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.trustTint,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
});
