import { StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Text, space } from '@mestni/ui';
import { FormError } from '@/components/revenue/FormError';
import { useI18n } from '@/i18n/I18nProvider';
import { confirmDestructive } from '@/lib/confirm';
import { longDate, venueName } from '@/lib/format';
import { useEndPlan } from '@/lib/revenueQueries';
import type { AdminPlan } from '@/lib/types';

/** One plan an administrator switched on, with ending it early. */
export function AdminPlanCard({ plan, onOpen }: { plan: AdminPlan; onOpen?: () => void }) {
  const { t, locale, fill } = useI18n();
  const end = useEndPlan();
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text variant="bodyStrong" style={styles.flex}>
          {venueName(plan.venue, locale)}
        </Text>
        <Badge label={t.adminPlans.status[plan.status]} tone={plan.status === 'active' ? 'trust' : 'primary'} />
      </View>
      <Text variant="body">
        {fill(t.adminPlans.period, { from: longDate(plan.startsOn, t), to: longDate(plan.endsOn, t) })}
      </Text>
      <Text variant="caption" tone="secondary">
        {[t.adminPlans.source[plan.source], plan.includesHighlight ? t.adminPlans.highlightIncluded : null, plan.note]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {onOpen ? <Button label={t.admin.openVenue} variant="ghost" fullWidth={false} onPress={onOpen} /> : null}
      {plan.status !== 'ended' ? (
        <Button
          label={t.adminPlans.end}
          variant="ghost"
          fullWidth={false}
          loading={end.isPending}
          onPress={() =>
            confirmDestructive({
              title: t.adminPlans.endTitle,
              message: t.adminPlans.endBody,
              confirmLabel: t.adminPlans.end,
              cancelLabel: t.common.cancel,
              onConfirm: () => end.mutate({ planId: plan.id, venueId: plan.venue.id }),
            })
          }
        />
      ) : null}
      <FormError error={end.error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
});
