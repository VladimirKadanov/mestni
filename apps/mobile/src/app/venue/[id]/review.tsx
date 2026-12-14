import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Button, Chip, RatingInput, Text, TextField, colors, radius, space, touch } from '@mestni/ui';
import { ReviewPhotoPicker, type PhotoChanges } from '@/components/photos/ReviewPhotoPicker';
import { ConfirmVisit } from '@/components/reviews/ConfirmVisit';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { confirmDestructive } from '@/lib/confirm';
import { errorCode, errorMessage } from '@/lib/errors';
import { daysBetween, longDate, shiftISODate, sofiaISODate, venueName } from '@/lib/format';
import { ownerErrorMessage } from '@/lib/owner';
import { photoErrorMessage, runUploads, setStatus, toUpload, uploadProgress, type LocalPhoto } from '@/lib/photos';
import { uploadPhoto } from '@/lib/photoUpload';
import { deletePhoto, useDeleteReview, useInvalidateAfterReview, useSaveReview, useVenue } from '@/lib/queries';
import type { Review, VenueDetail } from '@/lib/types';
import { canConfirmVisit } from '@/lib/visit';

/**
 * Where the form is after "Publish": saving the text, deleting removed photos,
 * uploading new ones; then, for a visit today or yesterday, offering "confirm your visit".
 */
type Phase = 'idle' | 'saving' | 'removing' | 'uploading' | 'failed' | 'confirmVisit';

const MAX_BODY = 4000;

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const venue = useVenue(id);
  // Key on the review the form started from. It must not change when saving
  // a new review refetches the venue (myReview appears): the form still has
  // photos to upload then.
  const formKey = useRef<string | null>(null);
  if (venue.data && formKey.current == null) formKey.current = venue.data.myReview?.id ?? 'new';
  if (venue.isPending) return <Loading />;
  if (venue.isError) return <ErrorState error={venue.error} onRetry={() => void venue.refetch()} />;
  // Owners can't review their own venue (the server says `owner_cannot_review`).
  if (venue.data.viewer.isOwner && !venue.data.myReview) return <OwnerCannotReview />;
  return <ReviewForm key={formKey.current ?? 'new'} venue={venue.data} />;
}

function OwnerCannotReview() {
  const { t } = useI18n();
  const router = useRouter();
  return <EmptyState message={t.owner.cannotReview} actions={[{ label: t.common.back, onPress: () => router.back() }]} />;
}

function ReviewForm({ venue }: { venue: VenueDetail }) {
  const { t, locale, fill, plural } = useI18n();
  const router = useRouter();
  // Once saved here, later saves (after a failed upload) edit that review.
  const [saved, setSaved] = useState<Review | null>(null);
  // The review as last saved, for `finish` (state is a render behind there).
  const lastSaved = useRef<Review | null>(null);
  const existing = saved ?? venue.myReview;
  // The server's "not in the future" check uses the date in Sofia.
  const today = sofiaISODate();

  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  const [body, setBody] = useState(existing?.body ?? '');
  const [visitedOn, setVisitedOn] = useState(existing?.visitedOn ?? today);
  const [ratingError, setRatingError] = useState(false);

  const save = useSaveReview(venue, existing);
  const remove = useDeleteReview(venue.id);
  const invalidate = useInvalidateAfterReview();

  // Photos: the review's current ones (some marked for deletion) and new ones.
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [local, setLocalState] = useState<LocalPhoto[]>([]);
  const localRef = useRef(local);
  const setLocal = (update: (prev: LocalPhoto[]) => LocalPhoto[]) => {
    localRef.current = update(localRef.current);
    setLocalState(localRef.current);
  };
  const [phase, setPhase] = useState<Phase>('idle');
  const [round, setRound] = useState<string[]>([]);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const busy = phase === 'saving' || phase === 'removing' || phase === 'uploading';

  // Opened from a link, the form has nothing under it: go to the venue then.
  const leave = () =>
    router.canGoBack() ? router.back() : router.replace({ pathname: '/venue/[id]', params: { id: venue.id } });

  const finish = () => {
    invalidate(venue.id);
    if (canConfirmVisit(lastSaved.current, today)) setPhase('confirmVisit');
    else leave();
  };

  /** Delete the photos marked for deletion, then upload what is left to upload. */
  const syncPhotos = async (reviewId: string) => {
    let deleteFailed: unknown = null;
    if (removedIds.length) {
      setPhase('removing');
      const stillThere: string[] = [];
      for (const photoId of removedIds) {
        try {
          await deletePhoto(photoId);
        } catch (err) {
          // Already gone is fine.
          if (errorCode(err) !== 'not_found') {
            stillThere.push(photoId);
            deleteFailed = err;
          }
        }
      }
      setRemovedIds(stillThere);
      const gone = removedIds.filter((x) => !stillThere.includes(x));
      setSaved((prev) => (prev ? { ...prev, photos: prev.photos.filter((ph) => !gone.includes(ph.id)) } : prev));
    }
    setDeleteError(deleteFailed);

    const queue = toUpload(localRef.current);
    let failed: string[] = [];
    if (queue.length) {
      setRound(queue.map((p) => p.key));
      setPhase('uploading');
      ({ failed } = await runUploads(
        queue,
        (p) => uploadPhoto(reviewId, p),
        (key, status, error) => setLocal((prev) => setStatus(prev, key, status, error)),
      ));
    }
    if (failed.length || deleteFailed) {
      // The review itself is saved: refresh the venue page behind the form now.
      invalidate(venue.id);
      setPhase('failed');
    } else {
      finish();
    }
  };

  const submit = () => {
    if (rating == null) {
      setRatingError(true);
      return;
    }
    setPhase('saving');
    save.mutate(
      { rating, body: body.trim(), visitedOn },
      {
        onSuccess: (review) => {
          lastSaved.current = review;
          setSaved(review);
          void syncPhotos(review.id);
        },
        onError: (err) => {
          setPhase('idle');
          const code = errorCode(err);
          if (code === 'display_name_required') {
            router.push({ pathname: '/display-name', params: { next: `/venue/${venue.id}/review` } });
          } else if (code === 'unauthorized') {
            router.push({ pathname: '/sign-in', params: { next: `/venue/${venue.id}/review` } });
          }
        },
      },
    );
  };

  const photoChanges: PhotoChanges = {
    existing: existing?.photos ?? [],
    removedIds,
    local,
    onToggleRemoved: (photoId) =>
      setRemovedIds((prev) => (prev.includes(photoId) ? prev.filter((x) => x !== photoId) : [...prev, photoId])),
    onAdd: (photos) => setLocal((prev) => [...prev, ...photos]),
    onRemoveLocal: (key) => setLocal((prev) => prev.filter((p) => p.key !== key)),
  };

  const progress = uploadProgress(round, local);
  const status =
    phase === 'removing'
      ? t.photos.removing
      : phase === 'uploading' && progress
        ? fill(t.photos.uploading, { current: progress.current, total: progress.total })
        : null;
  const failedPhotos = local.filter((p) => p.status === 'failed');
  const failedCount = failedPhotos.length;
  // One sentence per kind of failure, e.g. "too large" once for two photos.
  const failureReasons = [...new Set(failedPhotos.map((p) => photoErrorMessage(p.error, t)))];

  const confirmDelete = () => {
    if (!existing) return;
    confirmDestructive({
      title: t.review.deleteConfirmTitle,
      message: t.review.deleteConfirmBody,
      confirmLabel: t.common.delete,
      cancelLabel: t.common.cancel,
      onConfirm: () => remove.mutate(existing.id, { onSuccess: leave }),
    });
  };

  const daysAgo = daysBetween(visitedOn, today);
  const saveError =
    save.error && !['display_name_required', 'unauthorized'].includes(errorCode(save.error) ?? '')
      ? ownerErrorMessage(save.error, t)
      : null;

  if (phase === 'confirmVisit' && lastSaved.current) {
    return (
      <Screen scroll edges={['bottom']} contentStyle={styles.content}>
        <Stack.Screen options={{ title: venueName(venue, locale) }} />
        <ConfirmVisit review={lastSaved.current} venueId={venue.id} afterSave onDone={leave} />
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: existing ? t.review.titleEdit : t.review.titleNew }} />
      <Screen scroll edges={['bottom']} contentStyle={styles.content}>
        <Text variant="heading">{venueName(venue, locale)}</Text>

        <View style={styles.block}>
          <Text variant="label" tone="secondary">
            {t.review.ratingQuestion}
          </Text>
          <RatingInput
            value={rating}
            onChange={(n) => {
              setRating(n);
              setRatingError(false);
            }}
            labels={t.rating.labels}
          />
          {ratingError ? (
            <Text variant="caption" tone="primary" accessibilityLiveRegion="polite">
              {t.review.ratingRequired}
            </Text>
          ) : null}
        </View>

        <View style={styles.block}>
          <Text variant="label" tone="secondary">
            {t.review.visitedOn}
          </Text>
          <View style={styles.chips}>
            <Chip label={t.review.today} selected={daysAgo === 0} onPress={() => setVisitedOn(today)} />
            <Chip
              label={t.review.yesterday}
              selected={daysAgo === 1}
              onPress={() => setVisitedOn(shiftISODate(today, -1))}
            />
          </View>
          <View style={styles.stepper}>
            <StepButton
              icon="chevron-back"
              label={t.review.earlierDay}
              onPress={() => setVisitedOn(shiftISODate(visitedOn, -1))}
            />
            <Text variant="bodyStrong" style={styles.date} accessibilityLiveRegion="polite">
              {longDate(visitedOn, t)}
            </Text>
            <StepButton
              icon="chevron-forward"
              label={t.review.laterDay}
              disabled={daysAgo <= 0}
              onPress={() => setVisitedOn(shiftISODate(visitedOn, 1))}
            />
          </View>
        </View>

        <TextField
          label={t.review.bodyLabel}
          placeholder={t.review.bodyPlaceholder}
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={MAX_BODY}
          showCounter
        />

        <ReviewPhotoPicker changes={photoChanges} disabled={busy} />

        {saveError ? (
          <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
            {saveError}
          </Text>
        ) : null}

        {status ? (
          <Text variant="bodyStrong" accessibilityLiveRegion="polite">
            {status}
          </Text>
        ) : null}

        {phase === 'failed' ? (
          <View style={styles.failed} accessibilityLiveRegion="polite">
            <Text variant="bodyStrong">
              {failedCount ? plural(t.photos.savedWithFailures, failedCount) : errorMessage(deleteError, t)}
            </Text>
            {failureReasons.map((reason) => (
              <Text key={reason} variant="body">
                {reason}
              </Text>
            ))}
            <Button label={t.photos.retry} onPress={() => existing && void syncPhotos(existing.id)} />
            <Button label={t.photos.skip} variant="secondary" onPress={finish} />
          </View>
        ) : (
          <Button
            label={existing ? t.review.update : t.review.submit}
            loading={busy}
            onPress={submit}
          />
        )}
        {existing && phase === 'idle' ? (
          <Button label={t.review.delete} variant="ghost" loading={remove.isPending} onPress={confirmDelete} />
        ) : null}
        {remove.error ? (
          <Text variant="body" tone="primary">
            {errorMessage(remove.error, t)}
          </Text>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function StepButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: 'chevron-back' | 'chevron-forward';
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.step, pressed && { backgroundColor: colors.border }, disabled && { opacity: 0.35 }]}
    >
      <Ionicons name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  content: { gap: space.lg, paddingBottom: space.xxl },
  block: { gap: space.xs },
  chips: { flexDirection: 'row', gap: space.xs },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  step: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.control,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  date: { flex: 1, textAlign: 'center' },
  failed: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.primaryTint,
  },
});
