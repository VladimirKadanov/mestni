import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Chip, Text, TextField, space } from '@mestni/ui';
import { AdminOnly } from '@/components/admin/AdminOnly';
import { AdminPlanCard } from '@/components/admin/AdminPlanCard';
import type { ModerationResult } from '@/components/admin/AdminReportCard';
import { ResultBanner } from '@/components/admin/ResultBanner';
import { useLeaveOnForbidden } from '@/components/admin/useLeaveOnForbidden';
import { FormError } from '@/components/revenue/FormError';
import { DateStepper } from '@/components/revenue/Stepper';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { errorCode } from '@/lib/errors';
import { shiftISODate, sofiaISODate, venueName } from '@/lib/format';
import { useVenue } from '@/lib/queries';
import { planEnd } from '@/lib/revenue';
import { useAdminPlans, useCreatePlan } from '@/lib/revenueQueries';
import type { AdminPlan } from '@/lib/types';

/** Switch on a venue's plan after its invoice was paid (or as a trial), and end one early. */
export default function AdminVenuePlanScreen() {
  return (
    <AdminOnly>
      <VenuePlan />
    </AdminOnly>
  );
}

function VenuePlan() {
  const { venueId, requestId, interval } = useLocalSearchParams<{ venueId: string; requestId?: string; interval?: string }>();
  const { locale } = useI18n();
  const venue = useVenue(venueId);
  const plans = useAdminPlans(venueId);
  const [result, setResult] = useState<ModerationResult | null>(null);
  // The first plan settles the invoice request; later ones have none.
  const [settled, setSettled] = useState(false);
  const forbidden = useLeaveOnForbidden(plans.error);
  if (forbidden || venue.isPending || plans.isPending) return <Loading />;
  if (venue.isError) return <ErrorState error={venue.error} onRetry={() => void venue.refetch()} />;
  if (plans.isError) return <ErrorState error={plans.error} onRetry={() => void plans.refetch()} />;
  return (
    <Screen scroll edges={['bottom']}>
      <Text variant="title" accessibilityRole="header">
        {venueName(venue.data, locale)}
      </Text>
      {result ? <ResultBanner result={result} onClose={() => setResult(null)} /> : null}
      {plans.data.map((p) => (
        <AdminPlanCard key={p.id} plan={p} />
      ))}
      {/* A new form after each plan, starting where the last one ends. */}
      <NewPlan
        key={plans.data.map((p) => p.id + p.status).join()}
        venueId={venueId}
        plans={plans.data}
        requestId={settled ? undefined : requestId}
        months={interval === 'month' ? 1 : 12}
        onDone={(r) => {
          setSettled(true);
          setResult(r);
        }}
      />
    </Screen>
  );
}

function NewPlan({
  venueId,
  plans,
  requestId,
  months,
  onDone,
}: {
  venueId: string;
  plans: AdminPlan[];
  requestId?: string;
  months: number;
  onDone: (r: ModerationResult) => void;
}) {
  const { t } = useI18n();
  const today = sofiaISODate();
  const lastDay = plans.filter((p) => p.status !== 'ended').reduce((max, p) => (p.endsOn > max ? p.endsOn : max), '');
  const first = lastDay >= today ? shiftISODate(lastDay, 1) : today;
  const [startsOn, setStartsOn] = useState(first);
  const [endsOn, setEndsOn] = useState(() => planEnd(first, months));
  const [source, setSource] = useState<'invoice' | 'trial'>('invoice');
  const [highlight, setHighlight] = useState(true);
  const [note, setNote] = useState('');
  const create = useCreatePlan(venueId);
  useLeaveOnForbidden(create.error);

  const submit = () =>
    create.mutate(
      {
        startsOn,
        endsOn,
        source,
        includesHighlight: highlight,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(requestId ? { invoiceRequestId: requestId } : {}),
      },
      {
        onSuccess: (p) => onDone({ message: t.adminPlans.created, warning: p.emailSent ? null : t.adminPlans.emailFailed }),
      },
    );

  return (
    <Card style={styles.card}>
      <Text variant="heading">{t.adminPlans.newPlan}</Text>
      <View style={styles.chips}>
        {(['invoice', 'trial'] as const).map((s) => (
          <Chip key={s} label={t.adminPlans.source[s]} selected={source === s} onPress={() => setSource(s)} />
        ))}
      </View>
      <DateStepper
        label={t.adminPlans.from}
        value={startsOn}
        min={today}
        onChange={(d) => {
          setStartsOn(d);
          if (endsOn < d) setEndsOn(d);
        }}
      />
      <DateStepper
        label={t.adminPlans.to}
        value={endsOn}
        min={startsOn}
        onChange={setEndsOn}
        shortcuts={[
          { label: t.adminPlans.length.month, value: planEnd(startsOn, 1) },
          { label: t.adminPlans.length.quarter, value: planEnd(startsOn, 3) },
          { label: t.adminPlans.length.year, value: planEnd(startsOn, 12) },
        ]}
      />
      <View style={styles.block}>
        <Text variant="label" tone="secondary">
          {t.adminPlans.highlight}
        </Text>
        <View style={styles.chips}>
          <Chip label={t.adminPlans.yes} selected={highlight} onPress={() => setHighlight(true)} />
          <Chip label={t.adminPlans.no} selected={!highlight} onPress={() => setHighlight(false)} />
        </View>
      </View>
      <TextField label={t.adminPlans.note} value={note} onChangeText={setNote} maxLength={500} />
      {requestId && errorCode(create.error) === 'not_found' ? (
        <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
          {t.adminPlans.requestClosed}
        </Text>
      ) : (
        <FormError error={create.error} />
      )}
      <Button label={t.adminPlans.create} loading={create.isPending} onPress={submit} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md },
  block: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
