import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, TextField, colors, radius, space } from '@mestni/ui';
import { AdminOnly } from '@/components/admin/AdminOnly';
import { AdminPlanCard } from '@/components/admin/AdminPlanCard';
import { useLeaveOnForbidden } from '@/components/admin/useLeaveOnForbidden';
import { FormError } from '@/components/revenue/FormError';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { euroLabel, venueName } from '@/lib/format';
import { useAdminInvoiceRequests, useAdminPlans, useDismissInvoiceRequest } from '@/lib/revenueQueries';
import type { AdminInvoiceRequest } from '@/lib/types';

/** Venues waiting for an invoice, then every plan switched on by hand. */
export default function AdminPlansScreen() {
  return (
    <AdminOnly>
      <Plans />
    </AdminOnly>
  );
}

function Plans() {
  const { t } = useI18n();
  const router = useRouter();
  const requests = useAdminInvoiceRequests();
  const plans = useAdminPlans();
  const forbidden = useLeaveOnForbidden(requests.error, plans.error);
  if (forbidden || requests.isPending || plans.isPending) return <Loading />;
  if (requests.isError) return <ErrorState error={requests.error} onRetry={() => void requests.refetch()} />;
  if (plans.isError) return <ErrorState error={plans.error} onRetry={() => void plans.refetch()} />;

  return (
    <Screen scroll edges={['bottom']}>
      <Text variant="heading" accessibilityRole="header">
        {t.adminPlans.requests}
      </Text>
      {requests.data.length ? (
        requests.data.map((r) => <RequestCard key={r.id} request={r} />)
      ) : (
        <Text variant="body" tone="secondary">
          {t.adminPlans.requestsEmpty}
        </Text>
      )}
      <Text variant="heading" accessibilityRole="header">
        {t.adminPlans.plans}
      </Text>
      <Text variant="caption" tone="secondary">
        {t.adminPlans.howTo}
      </Text>
      {plans.data.length ? (
        plans.data.map((p) => (
          <AdminPlanCard
            key={p.id}
            plan={p}
            onOpen={() => router.push({ pathname: '/venue/[id]', params: { id: p.venue.id } })}
          />
        ))
      ) : (
        <Text variant="body" tone="secondary">
          {t.adminPlans.plansEmpty}
        </Text>
      )}
    </Screen>
  );
}

function RequestCard({ request: r }: { request: AdminInvoiceRequest }) {
  const { t, locale, fill } = useI18n();
  const router = useRouter();
  const dismiss = useDismissInvoiceRequest();
  const [closing, setClosing] = useState(false);
  const [note, setNote] = useState('');
  const lines: [string, string | null][] = [
    [t.adminPlans.wants, fill(r.interval === 'year' ? t.adminPlans.year : t.adminPlans.month, { price: euroLabel(r.amountCents, locale) })],
    [t.adminPlans.company, r.companyName],
    [t.adminPlans.eik, r.eik],
    [t.adminPlans.vat, r.vatNumber],
    [t.adminPlans.address, r.address],
    [t.adminPlans.invoiceEmail, r.email],
  ];
  return (
    <Card style={styles.card}>
      <Text variant="bodyStrong">{venueName(r.venue, locale)}</Text>
      {lines.map(([label, value]) =>
        value ? (
          <View key={label}>
            <Text variant="caption" tone="secondary">
              {label}
            </Text>
            <Text variant="body" selectable>
              {value}
            </Text>
          </View>
        ) : null,
      )}
      {closing ? (
        <View style={styles.form}>
          <TextField
            label={t.adminPlans.dismissNote}
            value={note}
            onChangeText={setNote}
            multiline
            multilineHeight={90}
            maxLength={500}
            helper={t.adminPlans.dismissHint}
          />
          <Button
            label={t.adminPlans.dismiss}
            disabled={!note.trim()}
            loading={dismiss.isPending}
            onPress={() => dismiss.mutate({ requestId: r.id, note: note.trim() })}
          />
          <Button label={t.common.cancel} variant="ghost" onPress={() => setClosing(false)} />
        </View>
      ) : (
        <>
          <Button
            label={t.adminPlans.paid}
            onPress={() =>
              router.push({
                pathname: '/admin/venue-plan',
                params: { venueId: r.venue.id, requestId: r.id, interval: r.interval },
              })
            }
          />
          <Button label={t.adminPlans.dismiss} variant="ghost" onPress={() => setClosing(true)} />
        </>
      )}
      <FormError error={dismiss.error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  form: { gap: space.sm, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.background },
});
