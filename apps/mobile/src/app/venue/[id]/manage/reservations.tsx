import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Text, TextField, colors, radius, space } from '@mestni/ui';
import { FormError } from '@/components/revenue/FormError';
import { ReservationCard } from '@/components/revenue/ReservationCard';
import { ScopeChips } from '@/components/revenue/ScopeChips';
import { Stepper } from '@/components/revenue/Stepper';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { phoneHref } from '@/lib/format';
import { useVenue } from '@/lib/queries';
import { MAX_RESERVATION_NOTE, isOpenReservation } from '@/lib/revenue';
import {
  useAnswerReservation,
  useSaveReservationSettings,
  useVenueManagement,
  useVenueReservations,
  type ReservationScope,
} from '@/lib/revenueQueries';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import type { ReservationSettings, VenueReservation } from '@/lib/types';

/**
 * Reservation requests with confirming and declining, and the switch and
 * rules for taking them. Administrators get the settings only: guests' names
 * and phones are for the venue.
 */
export default function ManageReservationsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const [scope, setScope] = useState<ReservationScope>('upcoming');
  const venue = useVenue(id);
  const isOwner = venue.data?.viewer.isOwner ?? false;
  const manage = useVenueManagement(id);
  const list = useVenueReservations(id, scope, isOwner);
  const refreshList = () => (isOwner ? list.refetch() : Promise.resolve());
  const pull = usePullToRefresh(manage.refetch, refreshList);

  if (venue.isPending || manage.isPending) return <Loading />;
  if (venue.isError) return <ErrorState error={venue.error} onRetry={() => void venue.refetch()} />;
  if (manage.isError) return <ErrorState error={manage.error} onRetry={() => void manage.refetch()} />;

  return (
    <Screen
      scroll
      edges={['bottom']}
      refreshControl={<RefreshControl {...pull} tintColor={colors.primary} colors={[colors.primary]} />}
    >
      <Settings
        venueId={id}
        saved={manage.data.reservationSettings}
        hasPlan={manage.data.plan != null}
        contactEmail={manage.data.contactEmail}
      />
      {!isOwner ? (
        <Text variant="body" tone="secondary">
          {t.manageReservations.onlyOwner}
        </Text>
      ) : (
        <>
          <ScopeChips scope={scope} onChange={setScope} />
          {list.isPending ? (
            <Loading />
          ) : list.isError ? (
            <ErrorState error={list.error} onRetry={() => void list.refetch()} />
          ) : list.data.length ? (
            list.data.map((r) => <Request key={r.id} venueId={id} reservation={r} />)
          ) : (
            <EmptyState message={scope === 'upcoming' ? t.manageReservations.emptyUpcoming : t.manageReservations.emptyPast} />
          )}
        </>
      )}
    </Screen>
  );
}

function Request({ venueId, reservation: r }: { venueId: string; reservation: VenueReservation }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'idle' | 'confirm' | 'decline'>('idle');
  const [note, setNote] = useState('');
  const answer = useAnswerReservation(venueId);

  const submit = () =>
    answer.mutate(
      { reservationId: r.id, confirm: mode === 'confirm', note: note.trim() },
      {
        onSuccess: () => {
          setMode('idle');
          setNote('');
        },
      },
    );

  return (
    <ReservationCard reservation={r} title={r.guestName} details={[r.guestPhone]}>
      {answer.data?.emailSent === false ? (
        <Text variant="bodyStrong" tone="primary">
          {t.manageReservations.emailFailed}
        </Text>
      ) : null}
      {isOpenReservation(r) && mode === 'idle' ? (
        <View style={styles.actions}>
          {r.status === 'pending' ? (
            <View style={styles.flex}>
              <Button label={t.manageReservations.confirm} onPress={() => setMode('confirm')} />
            </View>
          ) : null}
          <View style={styles.flex}>
            <Button
              label={r.status === 'pending' ? t.manageReservations.decline : t.manageReservations.cancelConfirmed}
              variant="secondary"
              onPress={() => setMode('decline')}
            />
          </View>
        </View>
      ) : null}
      {mode !== 'idle' ? (
        <View style={styles.form}>
          <TextField
            label={mode === 'confirm' ? t.manageReservations.noteConfirm : t.manageReservations.noteDecline}
            value={note}
            onChangeText={setNote}
            multiline
            multilineHeight={90}
            maxLength={MAX_RESERVATION_NOTE}
            helper={t.manageReservations.noteHint}
          />
          <Button
            label={
              mode === 'confirm'
                ? t.manageReservations.sendConfirm
                : r.status === 'pending'
                  ? t.manageReservations.sendDecline
                  : t.reservations.cancel
            }
            loading={answer.isPending}
            onPress={submit}
          />
          <Button label={t.common.back} variant="ghost" onPress={() => setMode('idle')} />
        </View>
      ) : null}
      {isOpenReservation(r) ? (
        <Button
          label={t.reservations.call}
          variant="ghost"
          fullWidth={false}
          onPress={() => void Linking.openURL(phoneHref(r.guestPhone))}
        />
      ) : null}
      <FormError error={answer.error} />
    </ReservationCard>
  );
}

const PARTY = [2, 4, 6, 8, 10, 12, 15, 20, 30, 40, 50];
const NOTICE = [0, 1, 2, 3, 4, 6, 12, 24, 48, 72, 168];
const AHEAD = [1, 3, 7, 14, 30, 60, 90, 180, 365];

/** The next value of a scale in one direction; also from a value that isn't on it. */
function step(scale: number[], value: number, dir: 1 | -1): number | undefined {
  return dir > 0 ? scale.find((x) => x > value) : [...scale].reverse().find((x) => x < value);
}

function Settings({
  venueId,
  saved,
  hasPlan,
  contactEmail,
}: {
  venueId: string;
  saved: ReservationSettings;
  hasPlan: boolean;
  contactEmail: string;
}) {
  const { t, fill, plural } = useI18n();
  const [draft, setDraft] = useState(saved);
  const save = useSaveReservationSettings(venueId);
  const changed = (['maxPartySize', 'minNoticeHours', 'maxDaysAhead'] as const).some((k) => draft[k] !== saved[k]);

  const stepper = (
    key: 'maxPartySize' | 'minNoticeHours' | 'maxDaysAhead',
    label: string,
    scale: number[],
    text: (n: number) => string,
  ) => {
    const less = step(scale, draft[key], -1);
    const more = step(scale, draft[key], 1);
    const set = (n: number) => {
      setDraft((d) => ({ ...d, [key]: n }));
      if (!save.isPending) save.reset();
    };
    return (
      <Stepper
        label={label}
        value={text(draft[key])}
        lessLabel={t.manageReservations.less}
        moreLabel={t.manageReservations.more}
        onLess={less == null ? undefined : () => set(less)}
        onMore={more == null ? undefined : () => set(more)}
      />
    );
  };

  if (!hasPlan && !saved.enabled) {
    return (
      <Text variant="body" tone="secondary" selectable>
        {fill(t.manage.planNeeded, { email: contactEmail })}
      </Text>
    );
  }

  const send = (enabled: boolean) =>
    save.mutate({
      enabled,
      maxPartySize: draft.maxPartySize,
      minNoticeHours: draft.minNoticeHours,
      maxDaysAhead: draft.maxDaysAhead,
    });

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text variant="bodyStrong" style={styles.flex}>
          {t.manageReservations.accept}
        </Text>
        <Badge
          label={saved.enabled ? t.manageReservations.on : t.manageReservations.off}
          tone={saved.enabled ? 'trust' : 'primary'}
        />
      </View>
      {!saved.enabled ? (
        <Text variant="caption" tone="secondary">
          {t.manageReservations.offBody}
        </Text>
      ) : null}
      {!hasPlan ? (
        <Text variant="caption" tone="primary" selectable>
          {fill(t.manage.planNeeded, { email: contactEmail })}
        </Text>
      ) : (
        <>
          {stepper('maxPartySize', t.manageReservations.maxParty, PARTY, (n) => plural(t.reserve.people, n))}
          {stepper('minNoticeHours', t.manageReservations.notice, NOTICE, (n) => plural(t.manageReservations.hours, n))}
          {stepper('maxDaysAhead', t.manageReservations.ahead, AHEAD, (n) => plural(t.manageReservations.days, n))}
        </>
      )}
      {saved.enabled && changed && hasPlan ? (
        <Button label={t.manageReservations.save} loading={save.isPending} onPress={() => send(true)} />
      ) : null}
      <Button
        label={saved.enabled ? t.manageReservations.turnOff : t.manageReservations.turnOn}
        variant={saved.enabled ? 'ghost' : 'primary'}
        loading={save.isPending}
        onPress={() => send(!saved.enabled)}
      />
      {save.isSuccess ? (
        <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
          {t.manageReservations.saved}
        </Text>
      ) : null}
      <FormError error={save.error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: space.sm },
  form: { gap: space.sm, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.background },
});
