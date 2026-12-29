import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, Text, TextField, space } from '@mestni/ui';
import { ChipRow } from '@/components/ChipRow';
import { FormError } from '@/components/revenue/FormError';
import { Stepper } from '@/components/revenue/Stepper';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { errorCode } from '@/lib/errors';
import { shortDay, venueName } from '@/lib/format';
import { dayHours, openForVisit, parseHours, readableHours, weekdayOf } from '@/lib/openingHours';
import { serverFields } from '@/lib/owner';
import { useVenue } from '@/lib/queries';
import {
  MAX_GUEST_NAME,
  MAX_RESERVATION_NOTE,
  bookableDays,
  reservationBody,
  reservationWhen,
  timeSlots,
  validateReservation,
  type ReservationDraft,
  type ReservationField,
} from '@/lib/revenue';
import { useCreateReservation } from '@/lib/revenueQueries';
import type { ReservationRules, VenueDetail } from '@/lib/types';

/** A reservation request to a venue (modal). The venue confirms or declines it. */
export default function ReserveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const router = useRouter();
  const venue = useVenue(id);
  // Kept from the first load: a refetch that says "no longer" must not wipe the form and its error.
  const [rules, setRules] = useState<ReservationRules | null>(null);
  const latest = venue.data?.reservations;
  if (latest && latest !== rules) setRules(latest);
  if (venue.isPending) return <Loading />;
  if (venue.isError) return <ErrorState error={venue.error} onRetry={() => void venue.refetch()} />;
  if (!rules) {
    return <EmptyState message={t.reserve.unavailable} actions={[{ label: t.common.back, onPress: () => router.back() }]} />;
  }
  return <ReserveForm venue={venue.data} rules={rules} />;
}

const FIELDS: readonly ReservationField[] = ['time', 'guestName', 'guestPhone', 'note'];

function ReserveForm({ venue, rules }: { venue: VenueDetail; rules: ReservationRules }) {
  const { t, locale, fill, plural } = useI18n();
  const router = useRouter();
  const { me } = useAuth();
  const days = bookableDays(rules);
  const week = parseHours(venue.openingHours);
  // Start on the first day the venue is open.
  const firstDay = days.find((d) => !week || timeSlots(d, rules).some((s) => openForVisit(week, d, s))) ?? days[0] ?? '';
  const [entered, setDraft] = useState<ReservationDraft>({
    date: firstDay,
    time: null,
    partySize: Math.min(2, rules.maxPartySize),
    guestName: me?.displayName ?? '',
    guestPhone: '',
    note: '',
  });
  const [bad, setBad] = useState<ReservationField[]>([]);
  const [allTimes, setAllTimes] = useState(false);
  const create = useCreateReservation(venue.id);
  const date = days.includes(entered.date) ? entered.date : firstDay;
  // Times the venue is open, when its hours can be read; the rest on request, as the hours may be out of date.
  const slotsOn = (day: string) => timeSlots(day, rules).filter((s) => allTimes || !week || openForVisit(week, day, s));
  const slots = date ? slotsOn(date) : [];
  const closed = week != null && date !== '' && !slots.length && !week[weekdayOf(date)]!.length;
  // What was entered, within the rules and the times that still stand.
  const draft: ReservationDraft = {
    ...entered,
    date,
    time: entered.time && date === entered.date && slots.includes(entered.time) ? entered.time : null,
    partySize: Math.min(entered.partySize, rules.maxPartySize),
  };

  const set = <K extends keyof ReservationDraft>(key: K, value: ReservationDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setBad((b) => b.filter((f) => f !== key));
    // Resetting a request on its way would lose its answer.
    if (!create.isPending) create.reset();
  };

  const setDay = (day: string) => {
    set('time', draft.time && slotsOn(day).includes(draft.time) ? draft.time : null);
    set('date', day);
  };

  const submit = () => {
    const errors = validateReservation(draft);
    setBad(errors);
    if (errors.length) return;
    create.mutate(reservationBody(draft), {
      onError: (err) => {
        setBad(serverFields(err, FIELDS));
        if (errorCode(err) === 'unauthorized') {
          // No `next`: signing in comes back to this form, with everything typed so far.
          router.push('/sign-in');
        }
      },
    });
  };

  if (create.isSuccess) {
    return (
      <Screen scroll edges={['bottom']} contentStyle={styles.content}>
        <Stack.Screen options={{ title: t.reserve.title }} />
        <View style={styles.block} accessibilityLiveRegion="polite">
          <Text variant="title">{t.reserve.sentTitle}</Text>
          <Text variant="body">
            {fill(t.reserve.sentBody, {
              venue: venueName(venue, locale),
              when: `${reservationWhen(create.data, t)}, ${plural(t.reserve.people, create.data.partySize)}`,
            })}
          </Text>
        </View>
        <Button label={t.reserve.seeMine} onPress={() => router.replace('/reservations')} />
        <Button
          label={t.common.close}
          variant="secondary"
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace({ pathname: '/venue/[id]', params: { id: venue.id } })
          }
        />
      </Screen>
    );
  }

  return (
    <Screen scroll edges={['bottom']} contentStyle={styles.content}>
      <Stack.Screen options={{ title: t.reserve.title }} />
      <View style={styles.block}>
        <Text variant="heading">{venueName(venue, locale)}</Text>
        <Text variant="caption" tone="secondary">
          {t.reserve.intro}
        </Text>
      </View>

      <Stepper
        label={t.reserve.party}
        value={plural(t.reserve.people, draft.partySize)}
        lessLabel={t.reserve.fewer}
        moreLabel={t.reserve.more}
        onLess={draft.partySize > 1 ? () => set('partySize', draft.partySize - 1) : undefined}
        onMore={draft.partySize < rules.maxPartySize ? () => set('partySize', draft.partySize + 1) : undefined}
      />
      {draft.partySize >= rules.maxPartySize ? (
        <Text variant="caption" tone="secondary">
          {fill(t.reserve.partyMax, { count: rules.maxPartySize })}
        </Text>
      ) : null}

      <View style={styles.block}>
        <Text variant="label" tone="secondary">
          {t.reserve.day}
        </Text>
        <ChipRow
          label={t.reserve.day}
          options={days.map((d) => ({ value: d, label: shortDay(d, t) }))}
          selected={draft.date}
          onSelect={(d) => {
            if (d) setDay(d);
          }}
        />
      </View>

      <View style={styles.block}>
        <Text variant="label" tone="secondary">
          {t.reserve.time}
        </Text>
        {venue.openingHours ? (
          <Text variant="caption" tone="secondary">
            {fill(t.hours.reserveDay, {
              hours: week && date ? dayHours(week[weekdayOf(date)]!, t) : readableHours(venue.openingHours, t),
            })}
          </Text>
        ) : null}
        {slots.length ? (
          <View style={styles.chips}>
            {slots.map((s) => (
              <Chip key={s} label={s} selected={draft.time === s} onPress={() => set('time', s)} />
            ))}
          </View>
        ) : (
          <Text variant="body">{closed ? t.hours.reserveClosed : t.reserve.noTimes}</Text>
        )}
        {!allTimes && date && slots.length < timeSlots(date, rules).length ? (
          <Button label={t.hours.otherTimes} variant="ghost" fullWidth={false} onPress={() => setAllTimes(true)} />
        ) : null}
        {bad.includes('time') ? (
          <Text variant="caption" tone="primary" accessibilityLiveRegion="polite">
            {t.reserve.timeRequired}
          </Text>
        ) : null}
      </View>

      <TextField
        label={t.reserve.name}
        value={draft.guestName}
        onChangeText={(v) => set('guestName', v)}
        autoComplete="name"
        maxLength={MAX_GUEST_NAME}
        error={bad.includes('guestName') ? t.reserve.nameInvalid : undefined}
      />
      <TextField
        label={t.reserve.phone}
        value={draft.guestPhone}
        onChangeText={(v) => set('guestPhone', v)}
        autoComplete="tel"
        keyboardType="phone-pad"
        inputMode="tel"
        maxLength={32}
        helper={t.reserve.phoneHint}
        error={bad.includes('guestPhone') ? t.reserve.phoneInvalid : undefined}
      />
      <TextField
        label={t.reserve.note}
        placeholder={t.reserve.notePlaceholder}
        value={draft.note}
        onChangeText={(v) => set('note', v)}
        multiline
        multilineHeight={90}
        maxLength={MAX_RESERVATION_NOTE}
      />

      <FormError error={create.error} />
      <Button label={t.reserve.submit} loading={create.isPending} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.lg, paddingBottom: space.xxl },
  block: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
