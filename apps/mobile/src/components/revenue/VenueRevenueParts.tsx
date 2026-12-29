import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Text, colors, space } from '@mestni/ui';
import { PhotoThumb } from '@/components/photos/PhotoThumb';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { offerDates } from '@/lib/revenue';
import type { Offer, Photo, VenueDetail } from '@/lib/types';

/** What the paid plan adds to the venue page. The page only places these. */

/** "Reserve a table", when the venue takes requests. Needs sign-in. */
export function ReserveButton({ venue }: { venue: VenueDetail }) {
  const { t } = useI18n();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  if (!venue.reservations || venue.viewer.isOwner) return null;
  return (
    <Button
      label={t.reserve.button}
      variant="secondary"
      leading={<Ionicons name="calendar-outline" size={20} color={colors.text} />}
      onPress={() => {
        if (!isSignedIn) router.push({ pathname: '/sign-in', params: { next: `/venue/${venue.id}/reserve` } });
        else router.push({ pathname: '/venue/[id]/reserve', params: { id: venue.id } });
      }}
    />
  );
}

/** The venue's running offers, labeled as advertising. */
export function VenueOffers({ offers }: { offers: Offer[] }) {
  const { t } = useI18n();
  if (!offers.length) return null;
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text variant="heading" accessibilityRole="header" style={styles.flex}>
          {t.offers.venueTitle}
        </Text>
        <Badge label={t.ads.label} tone="primary" accessibilityLabel={`${t.ads.label}: ${t.offers.venueNote}`} />
      </View>
      {offers.map((o) => (
        <OfferText key={o.id} offer={o} />
      ))}
    </Card>
  );
}

export function OfferText({ offer }: { offer: Offer }) {
  const { t } = useI18n();
  return (
    <View style={styles.offer}>
      <Text variant="bodyStrong">{offer.title}</Text>
      {offer.body ? <Text variant="body">{offer.body}</Text> : null}
      <Text variant="caption" tone="secondary">
        {offerDates(offer, t)}
      </Text>
    </View>
  );
}

/** Photos published by the venue itself, kept apart from the guests' photos. */
export function OwnerPhotoStrip({ photos, onOpen }: { photos: Photo[]; onOpen: (index: number) => void }) {
  const { t, fill } = useI18n();
  if (!photos.length) return null;
  return (
    <View style={styles.offer}>
      <Text variant="label" tone="secondary">
        {t.ownerPhotos.title}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.row}>
        {photos.map((p, i) => (
          <PhotoThumb
            key={p.id}
            photo={p}
            size={128}
            label={`${t.ownerPhotos.caption}. ${fill(t.photos.photoOf, { index: i + 1, total: photos.length })}`}
            onPress={() => onOpen(i)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  offer: { gap: space.xxs },
  scroll: { marginHorizontal: -space.md, flexGrow: 0 },
  row: { gap: space.xs, paddingHorizontal: space.md },
});
