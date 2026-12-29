import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, RatingBars, ShevitsaMark, Text, colors, space } from '@mestni/ui';
import { LegalLinks } from '@/components/LegalLinks';
import { MenuList, MenuRow } from '@/components/MenuList';
import { OsmAttribution } from '@/components/OsmAttribution';
import { ProfileOwnerSection } from '@/components/owner/ProfileOwnerSection';
import { OwnerReply } from '@/components/reviews/OwnerReply';
import { VerifiedVisitBadge } from '@/components/reviews/VerifiedVisitBadge';
import { Screen } from '@/components/Screen';
import { useToast } from '@/components/Toast';
import { useI18n } from '@/i18n/I18nProvider';
import { LOCALES } from '@/i18n/strings';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmDestructive } from '@/lib/confirm';
import { errorMessage } from '@/lib/errors';
import { relativeDate, venueName } from '@/lib/format';
import { myClaimsKey } from '@/lib/ownerQueries';
import { useMyReviews } from '@/lib/queries';
import { signInMethodsLabel } from '@/lib/socialAuth';
import { usePullToRefresh } from '@/lib/usePullToRefresh';

export default function ProfileScreen() {
  const { t, locale, setLocale, plural, fill } = useI18n();
  const router = useRouter();
  const { isSignedIn, me, meError, refetchMe, signOut, forgetSession } = useAuth();
  const myReviews = useMyReviews(isSignedIn);
  const queryClient = useQueryClient();
  const refreshClaims = () => queryClient.refetchQueries({ queryKey: myClaimsKey, type: 'active' });
  const pull = usePullToRefresh(refetchMe, myReviews.refetch, refreshClaims);
  const toast = useToast();
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const reviews = myReviews.data?.pages.flatMap((p) => p.items) ?? [];

  const confirmDelete = () =>
    confirmDestructive({
      title: t.profile.deleteConfirmTitle,
      message: t.profile.deleteConfirmBody,
      confirmLabel: t.common.delete,
      cancelLabel: t.common.cancel,
      onConfirm: () => {
        setDeleteError(null);
        // The server ends every session with the account; just forget ours.
        call(api.DELETE('/v1/me')).then(() => forgetSession(), setDeleteError);
      },
    });

  return (
    <Screen
      scroll
      refreshControl={isSignedIn ? <RefreshControl {...pull} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}
    >
      <Text variant="title" accessibilityRole="header">
        {t.profile.title}
      </Text>

      {!isSignedIn ? (
        <Card style={styles.card}>
          <ShevitsaMark size={35} />
          <Text variant="heading">{t.profile.signedOutTitle}</Text>
          <Text variant="body" tone="secondary">
            {t.profile.signedOutBody}
          </Text>
          <Button label={t.auth.signIn} onPress={() => router.push('/sign-in')} />
        </Card>
      ) : (
        <>
          {meError ? (
            <LoadError error={meError} onRetry={() => void refetchMe()} />
          ) : (
            <View style={styles.identity}>
              <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {me ? (
                  <Text variant="title" tone="onPrimary">
                    {(me.displayName ?? me.email).trim().charAt(0).toLocaleUpperCase(locale)}
                  </Text>
                ) : null}
              </View>
              <View style={styles.flex}>
                <Text variant="heading">{me?.displayName ?? me?.email ?? ''}</Text>
                {me ? (
                  <Text variant="caption" tone="secondary">
                    {[me.displayName ? me.email : null, plural(t.profile.reviewCount, me.reviewCount)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                ) : null}
                {me?.signInMethods?.length ? (
                  <Text variant="caption" tone="muted">
                    {fill(t.socialAuth.methodsLine, { methods: signInMethodsLabel(me.signInMethods, t) })}
                  </Text>
                ) : null}
              </View>
            </View>
          )}

          <MenuList>
            <MenuRow
              icon="bookmark-outline"
              title={t.lists.title}
              subtitle={t.lists.profileEntry}
              onPress={() => router.push('/lists')}
            />
            <MenuRow
              icon="calendar-outline"
              title={t.reservations.mine}
              subtitle={t.reservations.mineEntry}
              onPress={() => router.push('/reservations')}
            />
          </MenuList>
          {me ? <ProfileOwnerSection me={me} /> : null}

          <Text variant="overline" tone="secondary">
            {t.profile.myReviews}
          </Text>
          {myReviews.isError && !meError ? (
            <LoadError error={myReviews.error} onRetry={() => void myReviews.refetch()} />
          ) : null}
          {myReviews.isSuccess && reviews.length === 0 ? (
            <Text variant="body" tone="secondary">
              {t.profile.noReviews}
            </Text>
          ) : null}
          {reviews.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={`${venueName(r.venue, locale)}, ${fill(t.rating.outOf, { rating: r.rating })}`}
              onPress={() => router.push({ pathname: '/venue/[id]', params: { id: r.venue.id } })}
            >
              <Card style={styles.review}>
                <View style={styles.reviewHead}>
                  <Text variant="bodyStrong" style={styles.flex} numberOfLines={1}>
                    {venueName(r.venue, locale)}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    {relativeDate(r.createdAt, t, locale)}
                  </Text>
                </View>
                <RatingBars value={r.rating} accessibilityLabel={fill(t.rating.outOf, { rating: r.rating })} />
                {r.body ? (
                  <Text variant="caption" numberOfLines={2}>
                    {r.body}
                  </Text>
                ) : null}
                {r.isVerifiedVisit ? <VerifiedVisitBadge /> : null}
                {r.ownerReply ? <OwnerReply reply={r.ownerReply} compact /> : null}
              </Card>
            </Pressable>
          ))}
          {myReviews.hasNextPage ? (
            <Button
              label={t.venue.loadMore}
              variant="ghost"
              loading={myReviews.isFetchingNextPage}
              onPress={() => void myReviews.fetchNextPage()}
            />
          ) : null}
        </>
      )}

      <View style={styles.settings}>
        <Text variant="overline" tone="secondary" accessibilityRole="header">
          {t.profile.language}
        </Text>
        <View style={styles.row} accessibilityRole="radiogroup">
          {LOCALES.map((l) => (
            <Chip key={l} label={t.language[l]} selected={locale === l} onPress={() => setLocale(l)} />
          ))}
        </View>
      </View>

      {isSignedIn ? (
        <MenuList title={t.browse.account}>
          <MenuRow icon="create-outline" title={t.profile.editName} onPress={() => router.push('/display-name')} />
          <MenuRow
            icon="log-out-outline"
            title={t.profile.signOut}
            tone="quiet"
            onPress={() => {
              signOut();
              toast(t.toast.signedOut);
            }}
          />
          <MenuRow icon="trash-outline" title={t.profile.deleteAccount} tone="danger" onPress={confirmDelete} />
        </MenuList>
      ) : null}
      {deleteError ? (
        <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
          {errorMessage(deleteError, t)}
        </Text>
      ) : null}

      <Text variant="overline" tone="secondary" style={styles.about}>
        {t.about.title}
      </Text>
      <Text variant="caption" tone="secondary">
        {t.tagline}
      </Text>
      <OsmAttribution withNote />
      <LegalLinks />
      <Text variant="caption" tone="muted">
        {fill(t.about.version, { version: Constants.expoConfig?.version ?? '' })}
      </Text>
    </Screen>
  );
}

/** What could not be loaded, in place: the settings below it still work. */
function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <Card style={styles.card}>
      <Text variant="body" tone="secondary" accessibilityLiveRegion="polite">
        {errorMessage(error, t)}
      </Text>
      <Button label={t.common.retry} variant="secondary" fullWidth={false} onPress={onRetry} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  settings: { gap: space.xs },
  review: { gap: space.xs },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: space.xs },
  about: { marginTop: space.lg },
});
