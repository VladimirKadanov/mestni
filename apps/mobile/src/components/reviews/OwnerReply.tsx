import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, colors, radius, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { relativeDate } from '@/lib/format';
import type { Review } from '@/lib/types';

type Reply = NonNullable<Review['ownerReply']>;

/**
 * The venue's public answer under a review ("Отговор от заведението").
 * Who wrote it is never sent, so it speaks for the venue. `actions` is a
 * slot for the owner's edit/delete controls.
 */
export function OwnerReply({
  reply,
  compact = false,
  actions,
}: {
  reply: Reply;
  /** Short preview (three lines), e.g. in Profile's list of reviews. */
  compact?: boolean;
  actions?: ReactNode;
}) {
  const { t, locale, fill } = useI18n();
  const date = relativeDate(reply.updatedAt, t, locale);
  return (
    <View style={styles.box}>
      <View
        accessible
        accessibilityLabel={fill(t.ownerReply.label, { date, body: reply.body })}
        style={styles.inner}
      >
        <View style={styles.head}>
          <Ionicons name="storefront-outline" size={16} color={colors.textSecondary} />
          <Text variant="label" style={styles.title}>
            {t.ownerReply.title}
          </Text>
          <Text variant="caption" tone="secondary">
            {date}
          </Text>
        </View>
        <Text variant="body" numberOfLines={compact ? 3 : undefined}>
          {reply.body}
        </Text>
      </View>
      {actions}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: space.xs,
    marginTop: space.xxs,
    padding: space.sm,
    borderRadius: radius.sm,
    borderLeftWidth: 3,
    borderLeftColor: colors.border,
    backgroundColor: colors.background,
  },
  inner: { gap: space.xxs },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flex: 1 },
});
