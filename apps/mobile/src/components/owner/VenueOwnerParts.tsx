import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Text, colors, space, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { canClaim } from '@/lib/owner';
import type { Review, VenueDetail } from '@/lib/types';
import { OwnerReplyControls } from './OwnerReplyControls';
import { OwnerReplyPreview } from './OwnerReplyPreview';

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
        label={t.owner.editDetails}
        variant="secondary"
        leading={<Ionicons name="create-outline" size={18} color={colors.text} />}
        onPress={() => router.push({ pathname: '/venue/[id]/edit', params: { id: venue.id } })}
      />
    </View>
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

/** Under each review on the owner's venue page: the reply (if any) with the owner's controls. */
export function OwnerReviewReply({ review, venueId }: { review: Review; venueId: string }) {
  const controls = <OwnerReplyControls review={review} venueId={venueId} />;
  return review.ownerReply ? (
    <OwnerReplyPreview reply={review.ownerReply} actions={controls} />
  ) : (
    <View style={styles.bare}>{controls}</View>
  );
}

const styles = StyleSheet.create({
  owner: { gap: space.xs },
  link: { alignSelf: 'flex-start', minHeight: touch.min, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
  bare: { marginLeft: space.md },
});
