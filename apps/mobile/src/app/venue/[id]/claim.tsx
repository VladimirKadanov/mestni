import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, StyleSheet, View } from 'react-native';
import { Button, Text, TextField, colors, radius, space } from '@mestni/ui';
import { ProofPicker } from '@/components/owner/ProofPicker';
import { useProofQueue } from '@/components/owner/useProofQueue';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { errorCode } from '@/lib/errors';
import { venueName } from '@/lib/format';
import { legalUrl } from '@/lib/legal';
import {
  MAX_CLAIM_NOTE,
  MAX_PROOFS_PER_CLAIM,
  canClaim,
  claimBody,
  ownerErrorMessage,
  serverFields,
  validateClaim,
  type ClaimField,
} from '@/lib/owner';
import { useCreateClaim } from '@/lib/ownerQueries';
import { useVenue } from '@/lib/queries';
import { photoErrorMessage } from '@/lib/photos';
import type { Claim, VenueDetail } from '@/lib/types';

/** "Are you the owner?": contact details and 1–3 proof photos (modal). */
export default function ClaimScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const venue = useVenue(id);
  if (venue.isPending) return <Loading />;
  if (venue.isError) return <ErrorState error={venue.error} onRetry={() => void venue.refetch()} />;
  return <ClaimForm venue={venue.data} />;
}

type Phase = 'form' | 'creating' | 'uploading' | 'partial' | 'done';
const FIELDS: readonly ClaimField[] = ['contactEmail', 'contactPhone', 'note'];

function ClaimForm({ venue }: { venue: VenueDetail }) {
  const { t, locale, fill, plural } = useI18n();
  const router = useRouter();
  const { me } = useAuth();
  const [email, setEmail] = useState(me?.email ?? '');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [shown, setShown] = useState<ClaimField[]>([]);
  const [phase, setPhase] = useState<Phase>('form');
  const [claim, setClaim] = useState<Claim | null>(null);
  const proofs = useProofQueue();
  const create = useCreateClaim(venue.id);

  const close = () =>
    router.canGoBack() ? router.back() : router.replace({ pathname: '/venue/[id]', params: { id: venue.id } });

  const uploadProofs = async (c: Claim) => {
    setPhase('uploading');
    const failed = await proofs.upload(c.id);
    setPhase(failed ? 'partial' : 'done');
  };

  const submit = () => {
    const draft = { contactEmail: email, contactPhone: phone, note, photoCount: proofs.photos.length };
    const bad = validateClaim(draft);
    setShown(bad);
    if (bad.length) return;
    setPhase('creating');
    create.mutate(claimBody(draft), {
      onSuccess: (c) => {
        setClaim(c);
        void uploadProofs(c);
      },
      onError: (err) => {
        setPhase('form');
        if (errorCode(err) === 'unauthorized') {
          router.push({ pathname: '/sign-in', params: { next: `/venue/${venue.id}/claim` } });
        }
        setShown(serverFields(err, FIELDS));
      },
    });
  };

  if (phase === 'done') {
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: t.claim.title }} />
        <Text variant="heading" accessibilityRole="header">
          {t.claim.sentTitle}
        </Text>
        <Text variant="body">{fill(t.claim.sentBody, { email: claim?.contactEmail ?? email })}</Text>
        <Button label={t.common.close} onPress={close} />
        <Button label={t.claim.toMyClaims} variant="ghost" onPress={() => router.replace('/claims')} />
      </Screen>
    );
  }

  if (!canClaim(venue) && !claim) {
    return (
      <Screen edges={['bottom']}>
        <Text variant="body">{venue.viewer.isOwner ? t.myClaims.approvedHint : t.claim.venueClaimed}</Text>
        <Button label={t.common.close} onPress={close} />
      </Screen>
    );
  }

  const busy = phase === 'creating' || phase === 'uploading';
  const createError = create.error && errorCode(create.error) !== 'unauthorized' ? create.error : null;
  const createMessage =
    createError == null
      ? null
      : errorCode(createError) === 'rate_limited'
        ? t.claim.rateLimited
        : errorCode(createError) === 'validation_error'
          ? t.venueEdit.invalid
          : ownerErrorMessage(createError, t);
  const failed = proofs.photos.filter((p) => p.status === 'failed');
  const status =
    phase === 'creating'
      ? t.claim.creating
      : phase === 'uploading' && proofs.progress
        ? fill(t.myClaims.uploading, { current: proofs.progress.current, total: proofs.progress.total })
        : null;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: t.claim.title }} />
      <Screen scroll edges={['bottom']} contentStyle={styles.content}>
        <Text variant="heading">{venueName(venue, locale)}</Text>
        <Text variant="body" tone="secondary">
          {fill(t.claim.intro, { venue: venueName(venue, locale) })}
        </Text>

        <TextField
          label={t.claim.emailLabel}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          inputMode="email"
          editable={!claim && !busy}
          error={shown.includes('contactEmail') ? t.claim.emailInvalid : undefined}
        />
        <TextField
          label={t.claim.phoneLabel}
          placeholder={t.claim.phonePlaceholder}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          inputMode="tel"
          autoComplete="tel"
          editable={!claim && !busy}
          error={shown.includes('contactPhone') ? t.claim.phoneInvalid : undefined}
        />
        <TextField
          label={t.claim.noteLabel}
          placeholder={t.claim.notePlaceholder}
          value={note}
          onChangeText={setNote}
          multiline
          multilineHeight={100}
          maxLength={MAX_CLAIM_NOTE}
          editable={!claim && !busy}
        />

        <View style={styles.block}>
          <Text variant="label" tone="secondary">
            {t.claim.proofTitle}
          </Text>
          <Text variant="body">{t.claim.proofExplain}</Text>
          <ProofPicker
            photos={proofs.photos}
            max={MAX_PROOFS_PER_CLAIM}
            onAdd={(p) => {
              proofs.add(p);
              setShown((s) => s.filter((f) => f !== 'photos'));
            }}
            onRemove={proofs.remove}
            disabled={busy || phase === 'partial'}
          />
          <Text variant="caption" tone="secondary">
            {fill(t.claim.proofHint, { max: MAX_PROOFS_PER_CLAIM })} {t.claim.proofPrivacy}
          </Text>
          {shown.includes('photos') ? (
            <Text variant="caption" tone="primary" accessibilityLiveRegion="polite">
              {t.claim.proofRequired}
            </Text>
          ) : null}
        </View>

        <Text variant="caption" tone="secondary">
          {t.claim.termsNote}{' '}
          <Text
            variant="caption"
            tone="primary"
            accessibilityRole="link"
            style={styles.underline}
            onPress={() => void Linking.openURL(legalUrl('terms', locale))}
          >
            {t.claim.termsLink}
          </Text>
          .
        </Text>

        {createMessage ? (
          <View style={styles.block} accessibilityLiveRegion="polite">
            <Text variant="body" tone="primary">
              {createMessage}
            </Text>
            {errorCode(createError) === 'claim_pending' ? (
              <Button label={t.claim.toMyClaims} variant="secondary" onPress={() => router.replace('/claims')} />
            ) : null}
          </View>
        ) : null}

        {status ? (
          <Text variant="bodyStrong" accessibilityLiveRegion="polite">
            {status}
          </Text>
        ) : null}

        {phase === 'partial' && claim ? (
          <View style={styles.failed} accessibilityLiveRegion="polite">
            <Text variant="bodyStrong">{plural(t.claim.savedWithFailures, failed.length)}</Text>
            {[...new Set(failed.map((p) => photoErrorMessage(p.error, t)))].map((reason) => (
              <Text key={reason} variant="body">
                {reason}
              </Text>
            ))}
            <Text variant="caption">{t.claim.addLater}</Text>
            <Button label={t.photos.retry} onPress={() => void uploadProofs(claim)} />
            <Button label={t.claim.continue} variant="secondary" onPress={() => setPhase('done')} />
          </View>
        ) : (
          <Button label={t.claim.submit} loading={busy} onPress={submit} />
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  content: { gap: space.lg, paddingBottom: space.xxl },
  block: { gap: space.xs },
  underline: { textDecorationLine: 'underline' },
  failed: { gap: space.sm, padding: space.md, borderRadius: radius.card, backgroundColor: colors.primaryTint },
});
