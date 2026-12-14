import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, space, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { confirmDestructive } from '@/lib/confirm';
import { errorCode } from '@/lib/errors';
import { ownerErrorMessage } from '@/lib/owner';
import { useSaveReply } from '@/lib/ownerQueries';
import type { Review } from '@/lib/types';

/**
 * "Reply" / "Edit reply" / "Delete reply" for the venue's owner, under one
 * review. Pass it as `actions` to the reply display when there is a reply.
 */
export function OwnerReplyControls({ review, venueId }: { review: Review; venueId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const save = useSaveReply(venueId);
  const hasReply = review.ownerReply != null;

  const open = () =>
    router.push({ pathname: '/venue/[id]/reply', params: { id: venueId, reviewId: review.id } });

  const confirmDelete = () =>
    confirmDestructive({
      title: t.ownerReply.deleteConfirmTitle,
      message: t.ownerReply.deleteConfirmBody,
      confirmLabel: t.common.delete,
      cancelLabel: t.common.cancel,
      onConfirm: () => save.mutate({ reviewId: review.id, body: null }),
    });

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Action label={hasReply ? t.ownerReply.edit : t.ownerReply.reply} onPress={open} />
        {hasReply ? <Action label={t.ownerReply.delete} busy={save.isPending} onPress={confirmDelete} /> : null}
      </View>
      {save.error ? (
        <Text variant="caption" tone="primary" accessibilityLiveRegion="polite">
          {errorCode(save.error) === 'forbidden' ? t.ownerReply.forbidden : ownerErrorMessage(save.error, t)}
        </Text>
      ) : null}
    </View>
  );
}

/** A compact text action, like "Сигнал" on the review card. */
function Action({ label, onPress, busy }: { label: string; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: !!busy }}
      disabled={busy}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.action, (pressed || busy) && { opacity: 0.6 }]}
    >
      <Text variant="label" tone="primary">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xxs },
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg },
  action: { minHeight: touch.min - 8, justifyContent: 'center' },
});
