import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button, Text, space } from '@mestni/ui';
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
        <Button label={hasReply ? t.ownerReply.edit : t.ownerReply.reply} variant="ghost" fullWidth={false} onPress={open} />
        {hasReply ? (
          <Button
            label={t.ownerReply.delete}
            variant="ghost"
            fullWidth={false}
            loading={save.isPending}
            onPress={confirmDelete}
          />
        ) : null}
      </View>
      {save.error ? (
        <Text variant="caption" tone="primary" accessibilityLiveRegion="polite">
          {errorCode(save.error) === 'forbidden' ? t.ownerReply.forbidden : ownerErrorMessage(save.error, t)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xxs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
});
