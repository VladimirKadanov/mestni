import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Card, RatingBars, Text, TextField, space } from '@mestni/ui';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useToast } from '@/components/Toast';
import { useI18n } from '@/i18n/I18nProvider';
import { errorCode } from '@/lib/errors';
import { MAX_REPLY, ownerErrorMessage, replyBody } from '@/lib/owner';
import { useSaveReply } from '@/lib/ownerQueries';
import { useVenueReviews } from '@/lib/queries';
import type { Review } from '@/lib/types';

/** The owner's reply to one review of their venue (modal from the venue page). */
export default function ReplyScreen() {
  const { id, reviewId } = useLocalSearchParams<{ id: string; reviewId: string }>();
  const { t } = useI18n();
  const reviews = useVenueReviews(id);
  if (reviews.isPending) return <Loading />;
  if (reviews.isError) return <ErrorState error={reviews.error} onRetry={() => void reviews.refetch()} />;
  const review = reviews.data.pages.flatMap((p) => p.items).find((r) => r.id === reviewId);
  if (!review) return <ErrorState error={null} />;
  return <ReplyForm key={review.id} venueId={id} review={review} title={review.ownerReply ? t.ownerReply.titleEdit : t.ownerReply.titleNew} />;
}

function ReplyForm({ venueId, review, title }: { venueId: string; review: Review; title: string }) {
  const { t, fill } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const [text, setText] = useState(review.ownerReply?.body ?? '');
  const [empty, setEmpty] = useState(false);
  const save = useSaveReply(venueId);

  const submit = () => {
    const body = replyBody(text);
    if (!body) {
      setEmpty(true);
      return;
    }
    save.mutate({ reviewId: review.id, body }, {
      onSuccess: () => {
        toast(t.toast.replySaved);
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: '/venue/[id]', params: { id: venueId } });
      },
    });
  };

  const code = errorCode(save.error);
  const message =
    save.error == null
      ? null
      : code === 'not_found'
        ? t.ownerReply.reviewGone
        : code === 'forbidden'
          ? t.ownerReply.forbidden
          : ownerErrorMessage(save.error, t);

  return (
    <Screen scroll edges={['bottom']} contentStyle={styles.content}>
      <Stack.Screen options={{ title }} />
      <Card style={styles.review}>
        <Text variant="bodyStrong">{review.author.displayName ?? t.review.anonymous}</Text>
        <RatingBars value={review.rating} accessibilityLabel={fill(t.rating.outOf, { rating: review.rating })} />
        {review.body ? (
          <Text variant="body" numberOfLines={6}>
            {review.body}
          </Text>
        ) : null}
      </Card>
      <TextField
        label={t.ownerReply.bodyLabel}
        placeholder={t.ownerReply.placeholder}
        value={text}
        onChangeText={(v) => {
          setText(v);
          setEmpty(false);
        }}
        multiline
        maxLength={MAX_REPLY}
        showCounter
        error={empty ? t.ownerReply.required : undefined}
      />
      <Text variant="caption" tone="secondary">
        {t.ownerReply.publicNote}
      </Text>
      {message ? (
        <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
      <Button label={t.ownerReply.send} loading={save.isPending} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.lg, paddingBottom: space.xxl },
  review: { gap: space.xs },
});
