import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Button, Chip, RatingInput, Text, TextField, colors, radius, space, touch } from '@mestni/ui';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { errorCode, errorMessage } from '@/lib/errors';
import { daysBetween, longDate, shiftISODate, sofiaISODate, venueName } from '@/lib/format';
import { useDeleteReview, useSaveReview, useVenue } from '@/lib/queries';
import type { VenueDetail } from '@/lib/types';

const MAX_BODY = 4000;

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const venue = useVenue(id);
  if (venue.isPending) return <Loading />;
  if (venue.isError) return <ErrorState error={venue.error} onRetry={() => void venue.refetch()} />;
  // Key on the existing review so the form starts from it once it is known.
  return <ReviewForm key={venue.data.myReview?.id ?? 'new'} venue={venue.data} />;
}

function ReviewForm({ venue }: { venue: VenueDetail }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const existing = venue.myReview;
  // The server's "not in the future" check uses the date in Sofia.
  const today = sofiaISODate();

  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  const [body, setBody] = useState(existing?.body ?? '');
  const [visitedOn, setVisitedOn] = useState(existing?.visitedOn ?? today);
  const [ratingError, setRatingError] = useState(false);

  const save = useSaveReview(venue, existing);
  const remove = useDeleteReview(venue.id);

  const submit = () => {
    if (rating == null) {
      setRatingError(true);
      return;
    }
    save.mutate(
      { rating, body: body.trim(), visitedOn },
      {
        onSuccess: () => router.back(),
        onError: (err) => {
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

  const confirmDelete = () => {
    if (!existing) return;
    Alert.alert(t.review.deleteConfirmTitle, t.review.deleteConfirmBody, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () => remove.mutate(existing.id, { onSuccess: () => router.back() }),
      },
    ]);
  };

  const daysAgo = daysBetween(visitedOn, today);
  const saveError =
    save.error && !['display_name_required', 'unauthorized'].includes(errorCode(save.error) ?? '')
      ? errorMessage(save.error, t)
      : null;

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

        {saveError ? (
          <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
            {saveError}
          </Text>
        ) : null}

        <Button label={existing ? t.review.update : t.review.submit} loading={save.isPending} onPress={submit} />
        {existing ? (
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
});
