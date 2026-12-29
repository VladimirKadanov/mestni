import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';
import { Badge, Card, Text, space } from '@mestni/ui';
import { MenuList, MenuRow } from '@/components/MenuList';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { longDate, venueName } from '@/lib/format';
import { useVenue } from '@/lib/queries';
import { useVenueManagement } from '@/lib/revenueQueries';

/**
 * Everything an owner (or an administrator) does for a venue. Shows whether
 * the paid plan is on, never what it costs or where to pay (App Store rule
 * 3.1.3(g)).
 */
export default function ManageVenueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, fill, plural } = useI18n();
  const router = useRouter();
  const { me } = useAuth();
  const venue = useVenue(id);
  const manage = useVenueManagement(id);

  if (venue.isPending || manage.isPending) return <Loading />;
  if (venue.isError) return <ErrorState error={venue.error} onRetry={() => void venue.refetch()} />;
  if (manage.isError) return <ErrorState error={manage.error} onRetry={() => void manage.refetch()} />;
  const { plan, contactEmail, pendingReservations } = manage.data;
  const params = { id };

  return (
    <Screen scroll edges={['bottom']}>
      <Text variant="title" accessibilityRole="header">
        {venueName(venue.data, locale)}
      </Text>
      <Card style={styles.plan}>
        {plan ? (
          <>
            <Badge label={t.manage.planActive} tone="trust" />
            <Text variant="body">{fill(t.manage.planUntil, { date: longDate(plan.endsOn, t) })}</Text>
            {plan.includesHighlight ? (
              <Text variant="caption" tone="secondary">
                {t.manage.planHighlight}
              </Text>
            ) : null}
          </>
        ) : (
          <>
            <Text variant="bodyStrong">{t.manage.planNone}</Text>
            <Text variant="caption" tone="secondary" selectable>
              {fill(t.manage.planNoneBody, { email: contactEmail })}
            </Text>
          </>
        )}
      </Card>

      <MenuList>
        <MenuRow
          icon="calendar-outline"
          title={t.manage.reservations}
          badge={pendingReservations}
          subtitle={pendingReservations ? plural(t.manage.pending, pendingReservations) : t.manage.reservationsEntry}
          onPress={() => router.push({ pathname: '/venue/[id]/manage/reservations', params })}
        />
        <MenuRow
          icon="pricetag-outline"
          title={t.manage.offers}
          subtitle={t.manage.offersEntry}
          onPress={() => router.push({ pathname: '/venue/[id]/manage/offers', params })}
        />
        <MenuRow
          icon="stats-chart-outline"
          title={t.manage.stats}
          subtitle={t.manage.statsEntry}
          onPress={() => router.push({ pathname: '/venue/[id]/manage/stats', params })}
        />
        <MenuRow
          icon="images-outline"
          title={t.manage.photos}
          subtitle={t.manage.photosEntry}
          onPress={() => router.push({ pathname: '/venue/[id]/manage/photos', params })}
        />
        {me?.role === 'admin' ? (
          <MenuRow
            icon="card-outline"
            title={t.manage.adminPlan}
            subtitle={t.manage.adminPlanEntry}
            onPress={() => router.push({ pathname: '/admin/venue-plan', params: { venueId: id } })}
          />
        ) : null}
      </MenuList>
    </Screen>
  );
}

const styles = StyleSheet.create({ plan: { gap: space.xs } });
