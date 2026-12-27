import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Badge, Card, Text, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { reservationTone, reservationWhen } from '@/lib/revenue';
import type { VenueReservation } from '@/lib/types';

/** One reservation, as the guest and the venue both see it; the actions differ. */
export function ReservationCard({
  reservation: r,
  title,
  details,
  children,
}: {
  reservation: VenueReservation;
  title: string;
  /** Lines under the time, e.g. the guest's phone. */
  details?: (string | null)[];
  children?: ReactNode;
}) {
  const { t, locale, plural, fill } = useI18n();
  return (
    <Card style={styles.card}>
      <Badge label={t.reservations.status[r.status]} tone={reservationTone(r.status)} />
      <Text variant="bodyStrong">{title}</Text>
      <Text variant="body">{`${reservationWhen(r, t)} · ${plural(t.reserve.people, r.partySize)}`}</Text>
      {details?.filter(Boolean).map((line) => (
        <Text key={line} variant="caption" tone="secondary" selectable>
          {line}
        </Text>
      ))}
      {r.note ? <Text variant="body">{locale === 'bg' ? `„${r.note}“` : `“${r.note}”`}</Text> : null}
      {r.venueNote ? <Text variant="body">{fill(t.reservations.venueSays, { note: r.venueNote })}</Text> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.xs },
  actions: { gap: space.xs, marginTop: space.xs },
});
