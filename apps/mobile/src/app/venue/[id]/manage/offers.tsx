import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Text, TextField, colors, radius, space } from '@mestni/ui';
import { FormError } from '@/components/revenue/FormError';
import { OfferText } from '@/components/revenue/VenueRevenueParts';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { confirmDestructive } from '@/lib/confirm';
import { MAX_DECISION_NOTE } from '@/lib/owner';
import { offerTone } from '@/lib/revenue';
import { useDeleteOffer, useModerateOffer, useVenueManagement } from '@/lib/revenueQueries';
import type { ManagedOffer } from '@/lib/types';

/** The venue's offers: add, edit, delete; administrators can also hide one and show it again. */
export default function ManageOffersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, fill } = useI18n();
  const router = useRouter();
  const manage = useVenueManagement(id);
  if (manage.isPending) return <Loading />;
  if (manage.isError) return <ErrorState error={manage.error} onRetry={() => void manage.refetch()} />;
  const { plan, offers, contactEmail } = manage.data;

  return (
    <Screen scroll edges={['bottom']}>
      {plan ? (
        <Button
          label={t.manageOffers.add}
          onPress={() => router.push({ pathname: '/venue/[id]/manage/offer', params: { id } })}
        />
      ) : (
        <Text variant="body" tone="secondary" selectable>
          {fill(t.manage.planNeeded, { email: contactEmail })}
        </Text>
      )}
      {offers.length ? (
        offers.map((o) => <OfferCard key={o.id} venueId={id} offer={o} hasPlan={plan != null} />)
      ) : (
        <Text variant="body" tone="secondary">
          {t.manageOffers.empty}
        </Text>
      )}
    </Screen>
  );
}

function OfferCard({ venueId, offer, hasPlan }: { venueId: string; offer: ManagedOffer; hasPlan: boolean }) {
  const { t, fill } = useI18n();
  const router = useRouter();
  const { me } = useAuth();
  const remove = useDeleteOffer(venueId);
  const moderate = useModerateOffer(venueId);
  const [hiding, setHiding] = useState(false);
  const [explanation, setExplanation] = useState('');
  const isAdmin = me?.role === 'admin';
  const hidden = offer.status === 'hidden';
  const live = offer.status === 'running' || offer.status === 'upcoming';

  return (
    <Card style={styles.card}>
      <Badge label={t.manageOffers.status[offer.status]} tone={offerTone(offer.status)} />
      <OfferText offer={offer} />
      {hidden && offer.hiddenReason ? (
        <Text variant="body">{fill(t.manageOffers.hiddenBecause, { reason: offer.hiddenReason })}</Text>
      ) : null}
      {live && !hasPlan ? (
        <Text variant="caption" tone="primary">
          {t.manageOffers.notShown}
        </Text>
      ) : null}

      {!hidden ? (
        <View style={styles.actions}>
          {hasPlan ? (
            <View style={styles.flex}>
              <Button
                label={t.manageOffers.edit}
                variant="secondary"
                onPress={() =>
                  router.push({ pathname: '/venue/[id]/manage/offer', params: { id: venueId, offerId: offer.id } })
                }
              />
            </View>
          ) : null}
          <Button
            label={t.common.delete}
            variant="ghost"
            fullWidth={false}
            loading={remove.isPending}
            onPress={() =>
              confirmDestructive({
                title: t.manageOffers.deleteTitle,
                message: t.manageOffers.deleteBody,
                confirmLabel: t.common.delete,
                cancelLabel: t.common.cancel,
                onConfirm: () => remove.mutate(offer.id),
              })
            }
          />
        </View>
      ) : null}

      {isAdmin && hidden ? (
        <Button
          label={t.manageOffers.restore}
          variant="secondary"
          loading={moderate.isPending}
          onPress={() => moderate.mutate({ offerId: offer.id, explanation: null })}
        />
      ) : null}
      {isAdmin && live && !hiding ? (
        <Button label={t.manageOffers.hide} variant="ghost" fullWidth={false} onPress={() => setHiding(true)} />
      ) : null}
      {isAdmin && live && hiding ? (
        <View style={styles.form}>
          <TextField
            label={t.manageOffers.hideExplain}
            value={explanation}
            onChangeText={setExplanation}
            multiline
            multilineHeight={100}
            maxLength={MAX_DECISION_NOTE}
            helper={t.manageOffers.hideHint}
          />
          <Button
            label={t.manageOffers.hide}
            disabled={!explanation.trim()}
            loading={moderate.isPending}
            onPress={() => moderate.mutate({ offerId: offer.id, explanation: explanation.trim() })}
          />
          <Button label={t.common.cancel} variant="ghost" onPress={() => setHiding(false)} />
        </View>
      ) : null}
      {moderate.data?.emailSent === false ? (
        <Text variant="bodyStrong" tone="primary">
          {t.admin.decisionEmailFailed}
        </Text>
      ) : null}
      <FormError error={remove.error ?? moderate.error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  flex: { flex: 1 },
  form: { gap: space.sm, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.background },
});
