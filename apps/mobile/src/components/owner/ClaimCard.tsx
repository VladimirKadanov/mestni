import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Text, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { confirmDestructive } from '@/lib/confirm';
import { longDate, sofiaISODate, venueName } from '@/lib/format';
import { claimStatusLabel, claimStatusTone, ownerErrorMessage, proofsLeft } from '@/lib/owner';
import { myClaimsKey, useWithdrawClaim } from '@/lib/ownerQueries';
import type { Claim } from '@/lib/types';
import { ProofPicker } from './ProofPicker';
import { useProofQueue } from './useProofQueue';

/** One of the person's claims: status, the team's note, missing proof, withdraw. */
export function ClaimCard({ claim }: { claim: Claim }) {
  const { t, locale, fill, plural } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const withdraw = useWithdrawClaim();
  const proofs = useProofQueue();
  const left = proofsLeft(claim);
  const pending = claim.status === 'pending';
  const toSend = proofs.photos.filter((p) => p.status !== 'done');

  const send = async () => {
    await proofs.upload(claim.id);
    proofs.clearDone();
    void qc.invalidateQueries({ queryKey: myClaimsKey });
  };

  const confirmWithdraw = () =>
    confirmDestructive({
      title: t.myClaims.withdrawConfirmTitle,
      message: t.myClaims.withdrawConfirmBody,
      confirmLabel: t.myClaims.withdrawConfirm,
      cancelLabel: t.common.cancel,
      onConfirm: () => withdraw.mutate(claim.id),
    });

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text variant="bodyStrong" style={styles.flex}>
          {venueName(claim.venue, locale)}
        </Text>
        <Badge label={claimStatusLabel(claim.status, t)} tone={claimStatusTone(claim.status)} />
      </View>
      <Text variant="caption" tone="secondary">
        {[
          fill(t.myClaims.sentOn, { date: longDate(sofiaISODate(new Date(claim.createdAt)), t) }),
          // A withdrawal sets decidedAt too, but it isn't a decision.
          claim.decidedAt && claim.status !== 'withdrawn' ? fill(t.myClaims.decidedOn, { date: longDate(sofiaISODate(new Date(claim.decidedAt)), t) }) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>

      {claim.decisionNote ? (
        <View style={styles.note}>
          <Text variant="label" tone="secondary">
            {t.myClaims.teamNote}
          </Text>
          <Text variant="body">{claim.decisionNote}</Text>
        </View>
      ) : null}

      {claim.status === 'approved' ? (
        <>
          <Text variant="body">{t.myClaims.approvedHint}</Text>
          <Button
            label={t.myClaims.openVenue}
            variant="secondary"
            onPress={() => router.push({ pathname: '/venue/[id]', params: { id: claim.venue.id } })}
          />
        </>
      ) : null}

      {pending ? (
        <>
          <Text variant="caption" tone={claim.proofCount ? 'secondary' : 'primary'}>
            {claim.proofCount
              ? [plural(t.myClaims.proofs, claim.proofCount), left > 0 ? plural(t.myClaims.addMore, left) : null]
                  .filter(Boolean)
                  .join(' ')
              : t.myClaims.noProofs}
          </Text>
          {left > 0 || proofs.photos.length ? (
            <ProofPicker
              photos={proofs.photos}
              max={left}
              onAdd={proofs.add}
              onRemove={proofs.remove}
              disabled={proofs.uploading}
            />
          ) : null}
          {proofs.uploading && proofs.progress ? (
            <Text variant="bodyStrong" accessibilityLiveRegion="polite">
              {fill(t.myClaims.uploading, { current: proofs.progress.current, total: proofs.progress.total })}
            </Text>
          ) : null}
          {toSend.length ? (
            <Button label={t.myClaims.addProof} loading={proofs.uploading} onPress={() => void send()} />
          ) : null}
          <Button label={t.myClaims.withdraw} variant="ghost" loading={withdraw.isPending} onPress={confirmWithdraw} />
          {withdraw.error ? (
            <Text variant="caption" tone="primary">
              {ownerErrorMessage(withdraw.error, t)}
            </Text>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  note: { gap: space.xxs },
});
