import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, RatingBars, ShevitsaMark, Text, colors, space } from '@mestni/ui';
import { LegalLinks } from '@/components/LegalLinks';
import { OsmAttribution } from '@/components/OsmAttribution';
import { EntryCard, ProfileOwnerSection } from '@/components/owner/ProfileOwnerSection';
import { OwnerReply } from '@/components/reviews/OwnerReply';
import { VerifiedVisitBadge } from '@/components/reviews/VerifiedVisitBadge';
import { Screen } from '@/components/Screen';
import { useI18n } from '@/i18n/I18nProvider';
import { LOCALES } from '@/i18n/strings';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { relativeDate, venueName } from '@/lib/format';
import { useMyReviews } from '@/lib/queries';
import { signInMethodsLabel } from '@/lib/socialAuth';

export default function ProfileScreen() {
  const { t, locale, setLocale, plural, fill } = useI18n();
  const router = useRouter();
  const { isSignedIn, me, signOut, forgetSession } = useAuth();
  const myReviews = useMyReviews(isSignedIn);
  const reviews = myReviews.data?.pages.flatMap((p) => p.items) ?? [];

  const confirmDelete = () => {
    Alert.alert(t.profile.deleteConfirmTitle, t.profile.deleteConfirmBody, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () => {
          // The server ends every session with the account; just forget ours.
          call(api.DELETE('/v1/me'))
            .then(() => forgetSession())
            .catch((err: unknown) => Alert.alert(errorMessage(err, t)));
        },
      },
    ]);
  };

  return (
    <Screen scroll>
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
          <Card style={styles.card}>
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
            <Button label={t.profile.editName} variant="secondary" onPress={() => router.push('/display-name')} />
          </Card>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t.lists.title}: ${t.lists.profileEntry}`}
            onPress={() => router.push('/lists')}
          >
            <Card style={styles.entry}>
              <Ionicons name="bookmark-outline" size={24} color={colors.primary} />
              <View style={styles.flex}>
                <Text variant="bodyStrong">{t.lists.title}</Text>
                <Text variant="caption" tone="secondary">
                  {t.lists.profileEntry}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
            </Card>
          </Pressable>
          <EntryCard
            icon="calendar-outline"
            title={t.reservations.mine}
            subtitle={t.reservations.mineEntry}
            onPress={() => router.push('/reservations')}
          />
          {me ? <ProfileOwnerSection me={me} /> : null}

          <Text variant="overline" tone="secondary">
            {t.profile.myReviews}
          </Text>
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

      <Text variant="overline" tone="secondary">
        {t.profile.language}
      </Text>
      <View style={styles.row}>
        {LOCALES.map((l) => (
          <Chip key={l} label={t.language[l]} selected={locale === l} onPress={() => setLocale(l)} />
        ))}
      </View>

      {isSignedIn ? (
        <View style={styles.footer}>
          <Button label={t.profile.signOut} variant="secondary" onPress={() => void signOut()} />
          <Button label={t.profile.deleteAccount} variant="ghost" onPress={confirmDelete} />
        </View>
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

const styles = StyleSheet.create({
  card: { gap: space.sm },
  entry: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  review: { gap: space.xs },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: space.xs },
  footer: { gap: space.xs, marginTop: space.md },
  about: { marginTop: space.lg },
});
