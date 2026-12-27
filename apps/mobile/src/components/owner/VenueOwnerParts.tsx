import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Text, colors, space, touch } from '@mestni/ui';
import { OwnerReply } from '@/components/reviews/OwnerReply';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { canClaim } from '@/lib/owner';
import type { Review, VenueDetail } from '@/lib/types';
import { OwnerReplyControls } from './OwnerReplyControls';

/**
 * Venue-page pieces for owners and would-be owners. The venue page only
 * places them; everything they do lives here.
 */

/** Shown instead of "Write a review" to the venue's owner: why, and "Edit details". */
export function OwnerVenueActions({ venue }: { venue: VenueDetail }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <View style={styles.owner}>
      <Text variant="bodyStrong">{t.owner.youOwn}</Text>
      <Text variant="caption" tone="secondary">
        {t.owner.cannotReview}
      </Text>
      <Button
        label={t.manage.open}
        accessibilityLabel={`${t.manage.open}: ${t.manage.openHint}`}
        leading={<Ionicons name="stats-chart-outline" size={18} color={colors.textOnPrimary} />}
        onPress={() => router.push({ pathname: '/venue/[id]/manage', params: { id: venue.id } })}
      />
      <Button
        label={t.owner.editDetails}
        variant="secondary"
        leading={<Ionicons name="create-outline" size={18} color={colors.text} />}
        onPress={() => router.push({ pathname: '/venue/[id]/edit', params: { id: venue.id } })}
      />
    </View>
  );
}

/** For administrators on other people's venues: plan, offers, photos. */
export function AdminVenueLink({ venue }: { venue: VenueDetail }) {
  const { t } = useI18n();
  const router = useRouter();
  const { me } = useAuth();
  if (me?.role !== 'admin' || venue.viewer.isOwner) return null;
  return (
    <Button
      label={t.manage.openAdmin}
      variant="ghost"
      fullWidth={false}
      onPress={() => router.push({ pathname: '/venue/[id]/manage', params: { id: venue.id } })}
    />
  );
}

/** The quiet "Are you the owner?" link under the venue's details. Needs sign-in, not a display name. */
export function ClaimLink({ venue }: { venue: VenueDetail }) {
  const { t } = useI18n();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  if (!canClaim(venue)) return null;
  const open = () => {
    if (!isSignedIn) router.push({ pathname: '/sign-in', params: { next: `/venue/${venue.id}/claim` } });
    else router.push({ pathname: '/venue/[id]/claim', params: { id: venue.id } });
  };
  return (
    <Pressable accessibilityRole="link" onPress={open} hitSlop={6} style={styles.link}>
      <Text variant="caption" tone="secondary" style={styles.underline}>
        {t.claim.link}
      </Text>
    </Pressable>
  );
}

/**
 * The `reply` slot of a review on the venue page. Everyone sees the venue's
 * reply the same way (the shared `OwnerReply`); the venue's owner also gets
 * Reply / Edit reply / Delete reply, passed as its `actions`.
 */
export function VenueReviewReply({ review, venueId, isOwner }: { review: Review; venueId: string; isOwner: boolean }) {
  const controls = isOwner ? <OwnerReplyControls review={review} venueId={venueId} /> : undefined;
  if (review.ownerReply) return <OwnerReply reply={review.ownerReply} actions={controls} />;
  return controls ?? null;
}

const styles = StyleSheet.create({
  owner: { gap: space.xs },
  link: { alignSelf: 'flex-start', minHeight: touch.min, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
});
