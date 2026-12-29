import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, ReviewCard, ScoreTile, ShevitsaDivider, Text, colors, space } from '@mestni/ui';
import { OsmAttribution } from '@/components/OsmAttribution';
import { AdminVenueLink, ClaimLink, OwnerVenueActions, VenueReviewReply } from '@/components/owner/VenueOwnerParts';
import { PhotoStrip, ReviewPhotos } from '@/components/photos/PhotoStrip';
import { PhotoViewer, type ViewerPhoto } from '@/components/photos/PhotoViewer';
import { ConfirmVisit } from '@/components/reviews/ConfirmVisit';
import { VerifiedVisitBadge } from '@/components/reviews/VerifiedVisitBadge';
import { OwnerPhotoStrip, ReserveButton, VenueOffers } from '@/components/revenue/VenueRevenueParts';
import { OpenStatus, venueOpenState } from '@/components/OpenStatus';
import { ErrorState, Loading } from '@/components/StateView';
import { QuickActions } from '@/components/venue/QuickActions';
import { ShareButton } from '@/components/venue/ShareButton';
import { VenueFacts } from '@/components/venue/VenueFacts';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import {
  cuisineName,
  formatInteger,
  priceLabel,
  relativeDate,
  reviewCountLabel,
  scoreLabel,
  venueAltName,
  venueName,
} from '@/lib/format';
import { useVenue, useVenuePhotos, useVenueReviews } from '@/lib/queries';
import type { Review, VenueDetail, VenuePhoto } from '@/lib/types';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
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
  const pull = usePullToRefresh(venue.refetch, reviews.refetch);
  const [scrolled, setScrolled] = useState(false);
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
      <Stack.Screen
        options={{ title: scrolled ? venueName(v, locale) : '', headerRight: () => <ShareButton venue={v} /> }}
      />
      <FlatList
        data={items}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.content}
        // The name moves to the header once the big one is off the screen.
        onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 56)}
        scrollEventThrottle={32}
        refreshing={pull.refreshing}
        onRefresh={pull.onRefresh}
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
  const open = v.status === 'active' ? venueOpenState(v.openingHours) : null;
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

      <View style={styles.about}>
        <Text variant="label" tone="secondary">
          {[reviewCountLabel(v.score.reviewCount, t, locale), ...v.cuisines.map((c) => cuisineName(c, locale)), price]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {open ? <OpenStatus state={open} /> : null}
        {v.status === 'closed' || v.isClaimed ? (
          <View style={styles.badges}>
            {v.status === 'closed' ? <Badge label={t.venue.closed} tone="primary" /> : null}
            {v.isClaimed ? <Badge label={t.venue.claimed} tone="trust" /> : null}
          </View>
        ) : null}
        {unrated ? (
          <Text variant="caption" tone="secondary">
            {t.venue.noScoreExplain}
          </Text>
        ) : null}
      </View>

      <QuickActions venue={v} />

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

      <VenueFacts venue={v} />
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, paddingBottom: space.xxl },
  header: { gap: space.md, paddingBottom: space.md },
  actions: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  about: { gap: space.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  flex: { flex: 1 },
  spinner: { marginVertical: space.lg },
  footer: { marginTop: space.lg },
});

function Separator() {
  return <View style={{ height: space.sm }} />;
}
