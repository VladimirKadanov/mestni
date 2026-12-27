import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { Button, Text, TextField, colors, space } from '@mestni/ui';
import { FormError } from '@/components/revenue/FormError';
import { DateStepper } from '@/components/revenue/Stepper';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { errorCode } from '@/lib/errors';
import { shiftISODate, sofiaISODate } from '@/lib/format';
import {
  MAX_OFFER_BODY,
  MAX_OFFER_DAYS,
  MAX_OFFER_TITLE,
  newOfferDraft,
  offerPatch,
  validateOffer,
  type OfferDraft,
  type OfferField,
} from '@/lib/revenue';
import { useSaveOffer, useVenueManagement } from '@/lib/revenueQueries';
import type { ManagedOffer } from '@/lib/types';

/** Add an offer, or edit one (`offerId`) (modal). */
export default function OfferScreen() {
  const { id, offerId } = useLocalSearchParams<{ id: string; offerId?: string }>();
  const { t } = useI18n();
  const router = useRouter();
  const manage = useVenueManagement(id);
  if (manage.isPending) return <Loading />;
  if (manage.isError) return <ErrorState error={manage.error} onRetry={() => void manage.refetch()} />;
  const offer = offerId ? manage.data.offers.find((o) => o.id === offerId) : undefined;
  if (offerId && !offer) {
    return <EmptyState message={t.manageOffers.gone} actions={[{ label: t.common.back, onPress: () => router.back() }]} />;
  }
  return <OfferForm venueId={id} offer={offer ?? null} />;
}

function OfferForm({ venueId, offer }: { venueId: string; offer: ManagedOffer | null }) {
  const { t, fill } = useI18n();
  const router = useRouter();
  const today = sofiaISODate();
  const [original] = useState(offer);
  const [draft, setDraft] = useState<OfferDraft>(() =>
    offer ? { title: offer.title, body: offer.body, startsOn: offer.startsOn, endsOn: offer.endsOn } : newOfferDraft(today),
  );
  const [bad, setBad] = useState<OfferField[]>([]);
  const save = useSaveOffer(venueId);

  const set = (change: Partial<OfferDraft>) => {
    setDraft((d) => ({ ...d, ...change }));
    setBad([]);
  };
  const close = () =>
    router.canGoBack() ? router.back() : router.replace({ pathname: '/venue/[id]/manage/offers', params: { id: venueId } });

  const submit = () => {
    const errors = validateOffer(draft);
    setBad(errors);
    if (errors.length) return;
    if (!original) {
      save.mutate({ create: { ...draft, title: draft.title.trim(), body: draft.body.trim() } }, { onSuccess: close });
      return;
    }
    const patch = offerPatch(original, draft);
    if (Object.keys(patch).length === 0) close();
    else save.mutate({ offerId: original.id, patch }, { onSuccess: close });
  };

  const datesText = fill(t.manageOffers.datesInvalid, { days: MAX_OFFER_DAYS });
  const length = (label: string, days: number) => ({ label, value: shiftISODate(draft.startsOn, days - 1) });

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: original ? t.manageOffers.titleEdit : t.manageOffers.titleNew }} />
      <Screen scroll edges={['bottom']} contentStyle={styles.content}>
        <TextField
          label={t.manageOffers.titleLabel}
          placeholder={t.manageOffers.titlePlaceholder}
          value={draft.title}
          onChangeText={(title) => set({ title })}
          maxLength={MAX_OFFER_TITLE}
          showCounter
          error={bad.includes('title') ? t.manageOffers.titleRequired : undefined}
        />
        <TextField
          label={t.manageOffers.bodyLabel}
          value={draft.body}
          onChangeText={(body) => set({ body })}
          multiline
          multilineHeight={120}
          maxLength={MAX_OFFER_BODY}
          showCounter
          helper={t.manageOffers.bodyHint}
        />
        <DateStepper
          label={t.manageOffers.from}
          value={draft.startsOn}
          min={original && original.startsOn < today ? original.startsOn : today}
          // Moving the start keeps the offer's length.
          onChange={(startsOn) => {
            const shift = Math.round((Date.parse(startsOn) - Date.parse(draft.startsOn)) / 86_400_000);
            set({ startsOn, endsOn: shiftISODate(draft.endsOn, shift) });
          }}
        />
        <DateStepper
          label={t.manageOffers.to}
          value={draft.endsOn}
          min={draft.startsOn > today ? draft.startsOn : today}
          max={shiftISODate(draft.startsOn, MAX_OFFER_DAYS - 1)}
          onChange={(endsOn) => set({ endsOn })}
          shortcuts={[
            length(fill(t.manageReservations.days.other, { count: 7 }), 7),
            length(fill(t.manageReservations.days.other, { count: 30 }), 30),
            length(fill(t.manageReservations.days.other, { count: 90 }), 90),
          ].filter((s) => s.value >= today)}
        />
        {bad.includes('dates') || errorCode(save.error) === 'validation_error' ? (
          <Text variant="caption" tone="primary" accessibilityLiveRegion="polite">
            {datesText}
          </Text>
        ) : (
          <FormError error={save.error} />
        )}
        <Button label={original ? t.manageOffers.saveEdit : t.manageOffers.save} loading={save.isPending} onPress={submit} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  content: { gap: space.lg, paddingBottom: space.xxl },
});
