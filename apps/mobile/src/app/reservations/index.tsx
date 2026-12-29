import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { Button, colors } from '@mestni/ui';
import { FormError } from '@/components/revenue/FormError';
import { ReservationCard } from '@/components/revenue/ReservationCard';
import { ScopeChips } from '@/components/revenue/ScopeChips';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { confirmDestructive } from '@/lib/confirm';
import { phoneHref, venueName } from '@/lib/format';
import { isOpenReservation } from '@/lib/revenue';
import { useCancelReservation, useMyReservations, type ReservationScope } from '@/lib/revenueQueries';
import { usePullToRefresh } from '@/lib/usePullToRefresh';

/** The signed-in person's reservations, with cancelling the upcoming ones. */
export default function MyReservationsScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  if (!isSignedIn) {
    return (
      <EmptyState
        message={t.reservations.signedOut}
        actions={[
          { label: t.auth.signIn, onPress: () => router.push('/sign-in') },
        ]}
      />
    );
  }
  return <MyReservations />;
}

function MyReservations() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [scope, setScope] = useState<ReservationScope>('upcoming');
  const list = useMyReservations(scope);
  const pull = usePullToRefresh(list.refetch);
  const cancel = useCancelReservation();

  return (
    <Screen
      scroll
      edges={['bottom']}
      refreshControl={<RefreshControl {...pull} tintColor={colors.primary} colors={[colors.primary]} />}
    >
      <ScopeChips scope={scope} onChange={setScope} />
      <FormError error={cancel.error} />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState message={scope === 'upcoming' ? t.reservations.emptyUpcoming : t.reservations.emptyPast} />
      ) : (
        list.data.map((r) => (
          <ReservationCard key={r.id} reservation={r} title={venueName(r.venue, locale)} details={[r.venue.address]}>
            <Button
              label={t.admin.openVenue}
              variant="ghost"
              fullWidth={false}
              onPress={() => router.push({ pathname: '/venue/[id]', params: { id: r.venue.id } })}
            />
            {isOpenReservation(r) ? (
              <>
                {r.venue.phone ? (
                  <Button
                    label={t.reservations.call}
                    variant="secondary"
                    onPress={() => void Linking.openURL(phoneHref(r.venue.phone!))}
                  />
                ) : null}
                <Button
                  label={t.reservations.cancel}
                  variant="ghost"
                  loading={cancel.isPending && cancel.variables === r.id}
                  onPress={() =>
                    confirmDestructive({
                      title: t.reservations.cancelTitle,
                      message: t.reservations.cancelBody,
                      confirmLabel: t.reservations.cancel,
                      cancelLabel: t.common.back,
                      onConfirm: () => cancel.mutate(r.id),
                    })
                  }
                />
              </>
            ) : null}
          </ReservationCard>
        ))
      )}
    </Screen>
  );
}
