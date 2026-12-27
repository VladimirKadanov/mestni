import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import * as Linking from 'expo-linking';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, Card, ReviewCard, ScoreTile, ShevitsaDivider, Text, colors, space, touch } from '@mestni/ui';
import { OsmAttribution } from '@/components/OsmAttribution';
import { AdminVenueLink, ClaimLink, OwnerVenueActions, VenueReviewReply } from '@/components/owner/VenueOwnerParts';
import { PhotoStrip, ReviewPhotos } from '@/components/photos/PhotoStrip';
import { PhotoViewer, type ViewerPhoto } from '@/components/photos/PhotoViewer';
import { ConfirmVisit } from '@/components/reviews/ConfirmVisit';
import { VerifiedVisitBadge } from '@/components/reviews/VerifiedVisitBadge';
import { OwnerPhotoStrip, ReserveButton, VenueOffers } from '@/components/revenue/VenueRevenueParts';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import {
  cuisineName,
  formatInteger,
  phoneHref,
  priceLabel,
  relativeDate,
  reviewCountLabel,
  scoreLabel,
  venueAltName,
  venueName,
  websiteHref,
  websiteLabel,
} from '@/lib/format';
import { mapsUrl, mapsWebUrl, type MapsLinkMode } from '@/lib/maps';
import { useVenue, useVenuePhotos, useVenueReviews } from '@/lib/queries';
import type { Review, VenueDetail, VenuePhoto } from '@/lib/types';
import { trackVenue } from '@/lib/venueEvents';

/** Photos in the strip on the venue page; the rest are behind "all photos". */
const STRIP_PHOTOS = 8;

export default function VenueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const venue = useVenue(id);
  const reviews = useVenueReviews(id);
  const { t, locale, fill } = useI18n();
  const { me, isSignedIn } = useAuth();
  const router = useRouter();
  const photoCount = venue.data?.photoCount ?? 0;
  const photos = useVenuePhotos(id, photoCount > 0, STRIP_PHOTOS);
  const [viewer, setViewer] = useState<{ photos: ViewerPhoto[]; index: number } | null>(null);

  const loadedId = venue.data?.id;
  useEffect(() => {
    if (loadedId) trackVenue(loadedId, 'view');
  }, [loadedId]);

  if (venue.isPending) return <Loading />;
  if (venue.isError) return <ErrorState error={venue.error} onRetry={() => void venue.refetch()} />;
  const v = venue.data;
  const items = reviews.data?.pages.flatMap((p) => p.items) ?? [];

  const openReview = () => {
    const next = `/venue/${v.id}/review`;
    if (!isSignedIn) router.push({ pathname: '/sign-in', params: { next } });
    else if (me && !me.displayName) router.push({ pathname: '/display-name', params: { next } });
    else router.push({ pathname: '/venue/[id]/review', params: { id: v.id } });
  };

  const openSave = () => {
    const next = `/venue/${v.id}/save`;
    if (!isSignedIn) router.push({ pathname: '/sign-in', params: { next } });
    else router.push({ pathname: '/venue/[id]/save', params: { id: v.id } });
  };

  const stripPhotos = photos.data?.pages[0]?.items ?? [];
  const byAuthor = (p: VenuePhoto): ViewerPhoto => ({
    ...p,
    caption: fill(t.photos.by, { name: p.author.displayName ?? t.review.anonymous }),
  });

  const report = (review: Review) => {
    const next = `/report/${review.id}`;
    if (!isSignedIn) router.push({ pathname: '/sign-in', params: { next } });
    else router.push({ pathname: '/report/[reviewId]', params: { reviewId: review.id } });
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <Stack.Screen options={{ title: venueName(v, locale) }} />
      <FlatList
        data={items}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <VenueHeader
            venue={v}
            onWriteReview={openReview}
            onSave={openSave}
            photos={
              <>
                <PhotoStrip
                  photos={stripPhotos}
                  total={Math.max(v.photoCount, stripPhotos.length)}
                  onOpen={(index) => setViewer({ photos: stripPhotos.map(byAuthor), index })}
                  onShowAll={() => router.push({ pathname: '/venue/[id]/photos', params: { id: v.id } })}
                />
                <OwnerPhotoStrip
                  photos={v.ownerPhotos}
                  onOpen={(index) =>
                    setViewer({ photos: v.ownerPhotos.map((p) => ({ ...p, caption: t.ownerPhotos.caption })), index })
                  }
                />
              </>
            }
          />
        }
        ItemSeparatorComponent={Separator}
        renderItem={({ item }) => (
          <ReviewCard
            author={item.author.displayName ?? t.review.anonymous}
            dateLabel={relativeDate(item.createdAt, t, locale)}
            rating={item.rating}
            ratingLabel={fill(t.rating.outOf, { rating: item.rating })}
            text={item.body}
            badge={item.isVerifiedVisit ? <VerifiedVisitBadge /> : undefined}
            media={
              item.photos.length ? (
                <ReviewPhotos
                  photos={item.photos}
                  onOpen={(index) => {
                    const caption = fill(t.photos.by, { name: item.author.displayName ?? t.review.anonymous });
                    setViewer({ photos: item.photos.map((p) => ({ ...p, caption })), index });
                  }}
                />
              ) : undefined
            }
            reportLabel={t.review.report}
            onReport={me?.id === item.author.id ? undefined : () => report(item)}
            reply={<VenueReviewReply review={item} venueId={v.id} isOwner={v.viewer.isOwner} />}
          />
        )}
        ListEmptyComponent={
          reviews.isPending ? (
            <ActivityIndicator color={colors.primary} style={styles.spinner} />
          ) : reviews.isError ? (
            <ErrorState error={reviews.error} onRetry={() => void reviews.refetch()} />
          ) : (
            <Text variant="body" tone="secondary">
              {t.venue.noReviews}
            </Text>
          )
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (reviews.hasNextPage && !reviews.isFetchingNextPage) void reviews.fetchNextPage();
        }}
        ListFooterComponent={
          <View style={styles.footer}>
            {reviews.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}
            <OsmAttribution />
          </View>
        }
      />
      <PhotoViewer photos={viewer?.photos ?? []} index={viewer?.index ?? null} onClose={() => setViewer(null)} />
    </SafeAreaView>
  );
}


function VenueHeader({
  venue: v,
  onWriteReview,
  onSave,
  photos,
}: {
  venue: VenueDetail;
  onWriteReview: () => void;
  onSave: () => void;
  photos: React.ReactNode;
}) {
  const { t, locale } = useI18n();
  const alt = venueAltName(v, locale);
  const price = priceLabel(v.priceLevel);
  const unrated = v.score.value == null;
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <View style={styles.flex}>
          <Text variant="title" accessibilityRole="header">
            {venueName(v, locale)}
          </Text>
          {alt ? (
            <Text variant="caption" tone="secondary">
              {alt}
            </Text>
          ) : null}
        </View>
        <ScoreTile
          score={v.score.value}
          size="lg"
          locale={locale}
          accessibilityLabel={scoreLabel(v.score, t, locale)}
        />
      </View>

      <Text variant="label" tone="secondary">
        {[
          reviewCountLabel(v.score.reviewCount, t, locale),
          ...v.cuisines.map((c) => cuisineName(c, locale)),
          price,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {unrated ? (
        <Text variant="caption" tone="secondary">
          {t.venue.noScoreExplain}
        </Text>
      ) : null}

      {v.status === 'closed' ? <Badge label={t.venue.closed} tone="primary" /> : null}
      {v.isClaimed ? <Badge label={t.venue.claimed} tone="trust" /> : null}

      {photos}

      <View style={styles.actions}>
        {v.status === 'active' && !v.viewer.isOwner ? (
          <View style={styles.flex}>
            <Button label={v.myReview ? t.venue.editReview : t.venue.writeReview} onPress={onWriteReview} />
          </View>
        ) : null}
        <SaveButton saved={(v.myListIds?.length ?? 0) > 0} onPress={onSave} grow={v.status !== 'active' || v.viewer.isOwner} />
      </View>
      <ReserveButton venue={v} />
      {v.viewer.isOwner ? <OwnerVenueActions venue={v} /> : <AdminVenueLink venue={v} />}

      <VenueOffers offers={v.offers} />

      {v.myReview ? <ConfirmVisit review={v.myReview} venueId={v.id} /> : null}

      <Card style={styles.facts}>
        {v.address ? <Fact icon="location-outline" label={t.venue.address} value={v.address} /> : null}
        {v.openingHours ? <Fact icon="time-outline" label={t.venue.hours} value={v.openingHours} /> : null}
        {v.phone ? (
          <Fact
            icon="call-outline"
            label={t.venue.phone}
            value={v.phone}
            onPress={() => {
              trackVenue(v.id, 'call');
              void Linking.openURL(phoneHref(v.phone!));
            }}
          />
        ) : null}
        <Fact
          icon="map-outline"
          label={t.venue.location}
          value={t.venue.showOnMap}
          onPress={() => openInMaps(v, 'show')}
        />
        <Fact
          icon="navigate-outline"
          label={t.venue.directions}
          value={t.venue.directionsValue}
          onPress={() => openInMaps(v, 'directions')}
        />
        {v.website ? (
          <Fact
            icon="globe-outline"
            label={t.venue.website}
            value={websiteLabel(v.website)}
            onPress={() => {
              trackVenue(v.id, 'website');
              void Linking.openURL(websiteHref(v.website!));
            }}
          />
        ) : null}
        {v.menuUrl ? (
          <Fact
            icon="restaurant-outline"
            label={t.venueExtras.menu}
            value={t.venueExtras.menuValue}
            onPress={() => {
              trackVenue(v.id, 'menu');
              void Linking.openURL(v.menuUrl!);
            }}
          />
        ) : null}
      </Card>
      <ClaimLink venue={v} />

      <ShevitsaDivider />
      <Text variant="heading" accessibilityRole="header">
        {t.venue.reviewsTitle}
        {v.score.reviewCount ? (
          <Text variant="heading" tone="secondary">{`  ${formatInteger(v.score.reviewCount, locale)}`}</Text>
        ) : null}
      </Text>
    </View>
  );
}

/** Bookmark-style control: filled when the venue is in any of the person's lists. */
function SaveButton({ saved, onPress, grow }: { saved: boolean; onPress: () => void; grow: boolean }) {
  const { t } = useI18n();
  return (
    <Button
      label={saved ? t.lists.saved : t.lists.save}
      variant="secondary"
      fullWidth={grow}
      accessibilityLabel={`${saved ? t.lists.saved : t.lists.save}: ${t.lists.saveTitle}`}
      leading={<Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={20} color={saved ? colors.primary : colors.text} />}
      onPress={onPress}
    />
  );
}

/** Open the venue in the phone's maps app; fall back to Google Maps on the web if nothing takes the link. */
function openInMaps(v: VenueDetail, mode: MapsLinkMode) {
  const name = v.nameLatin && v.nameLatin !== v.name ? `${v.name} (${v.nameLatin})` : v.name;
  Linking.openURL(mapsUrl(Platform.OS, v.location, name, mode)).catch(() => {
    void Linking.openURL(mapsWebUrl(v.location, mode));
  });
}

function Fact({
  icon,
  label,
  value,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  onPress?: () => void;
}) {
  const content = (
    <>
      <Ionicons name={icon} size={20} color={colors.textSecondary} style={styles.factIcon} />
      <View style={styles.flex}>
        <Text variant="caption" tone="secondary">
          {label}
        </Text>
        <Text variant="body" tone={onPress ? 'primary' : 'default'}>
          {value}
        </Text>
      </View>
    </>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={({ pressed }) => [styles.fact, pressed && { opacity: 0.7 }]}
    >
      {content}
    </Pressable>
  ) : (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, paddingBottom: space.xxl },
  header: { gap: space.md, paddingBottom: space.md },
  actions: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  flex: { flex: 1 },
  facts: { gap: space.sm },
  fact: { flexDirection: 'row', gap: space.sm, minHeight: touch.min, alignItems: 'center' },
  factIcon: { width: 24 },
  spinner: { marginVertical: space.lg },
  footer: { marginTop: space.lg },
});

function Separator() {
  return <View style={{ height: space.sm }} />;
}
