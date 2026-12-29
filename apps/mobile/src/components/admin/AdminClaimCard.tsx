import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Text, TextField, colors, radius, space } from '@mestni/ui';
import type { ViewerPhoto } from '@/components/photos/PhotoViewer';
import { useI18n } from '@/i18n/I18nProvider';
import { API_URL } from '@/lib/api';
import { authHeaders } from '@/lib/apiSession';
import { confirmDestructive } from '@/lib/confirm';
import { longDate, sofiaISODate, venueName } from '@/lib/format';
import { MAX_DECISION_NOTE, claimStatusLabel, claimStatusTone, decisionSummary, ownerErrorMessage } from '@/lib/owner';
import { proofPath, useDecideClaim, useRemoveOwner } from '@/lib/ownerQueries';
import type { AdminClaim } from '@/lib/types';
import { ProofThumb } from './ProofThumb';
import type { ModerationResult } from './AdminReportCard';
import { useLeaveOnForbidden } from './useLeaveOnForbidden';

/**
 * One claim in the admin queue: venue, claimant, contact details, note, proof
 * photos (tap for full screen), and Approve (optional note) / Reject
 * (required note). Approved claims in the history offer "Remove the owner".
 */
export function AdminClaimCard({
  claim,
  onOpenProofs,
  onDone,
}: {
  claim: AdminClaim;
  onOpenProofs: (photos: ViewerPhoto[], index: number) => void;
  onDone: (r: ModerationResult) => void;
}) {
  const { t, locale, fill, plural } = useI18n();
  const router = useRouter();
  const [mode, setMode] = useState<'idle' | 'approve' | 'reject'>('idle');
  const [note, setNote] = useState('');
  const [noteMissing, setNoteMissing] = useState(false);
  const decide = useDecideClaim();
  const removeOwner = useRemoveOwner();
  useLeaveOnForbidden(decide.error, removeOwner.error);
  const pending = claim.status === 'pending';

  // Built once per claim: on the web an image with headers is fetched again when its source object changes.
  const proofs = useMemo<ViewerPhoto[]>(() => {
    const headers = authHeaders();
    return claim.proofIds.map((proofId, i) => {
      const uri = `${API_URL}${proofPath(claim.id, proofId)}`;
      return {
        id: proofId,
        width: 0,
        height: 0,
        urls: { large: uri, thumb: uri },
        headers,
        caption: fill(t.admin.proofOf, { index: i + 1, total: claim.proofIds.length }),
      };
    });
  }, [claim.id, claim.proofIds, fill, t]);
  const thumbSources = useMemo(() => proofs.map((p) => ({ uri: p.urls.thumb, headers: p.headers ?? {} })), [proofs]);

  const submit = () => {
    const text = note.trim();
    if (mode === 'reject' && !text) {
      setNoteMissing(true);
      return;
    }
    decide.mutate(
      { claimId: claim.id, venueId: claim.venue.id, approve: mode === 'approve', note: text },
      {
        onSuccess: (d) => {
          const { lines, warning } = decisionSummary(d, t, (forms, n) => plural(forms, n));
          onDone({ message: lines.join(' '), warning });
        },
      },
    );
  };

  const confirmRemoveOwner = () =>
    confirmDestructive({
      title: t.admin.removeOwnerConfirmTitle,
      message: t.admin.removeOwnerConfirmBody,
      confirmLabel: t.admin.removeOwnerConfirm,
      cancelLabel: t.common.cancel,
      onConfirm: () =>
        removeOwner.mutate(
          { venueId: claim.venue.id, profileId: claim.claimant.id },
          { onSuccess: () => onDone({ message: t.admin.ownerRemoved, warning: null }) },
        ),
    });

  const error = decide.error ?? removeOwner.error;

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text variant="bodyStrong" style={styles.flex}>
          {venueName(claim.venue, locale)}
        </Text>
        <Badge label={claimStatusLabel(claim.status, t)} tone={claimStatusTone(claim.status)} />
      </View>
      <Text variant="caption" tone="secondary">
        {claim.decidedAt
          ? fill(t.admin.decidedOn, { date: longDate(sofiaISODate(new Date(claim.decidedAt)), t) })
          : fill(t.admin.submittedOn, { date: longDate(sofiaISODate(new Date(claim.createdAt)), t) })}
      </Text>
      {pending && claim.venue.isClaimed ? (
        <Text variant="caption" tone="primary">
          {t.admin.venueAlreadyClaimed}
        </Text>
      ) : null}

      <Field label={t.admin.claimant} value={[claim.claimant.displayName, claim.claimant.email].filter(Boolean).join(' · ')} />
      <Field label={t.admin.contact} value={`${claim.contactEmail} · ${claim.contactPhone}`} />
      {claim.note ? <Field label={t.admin.note} value={claim.note} /> : null}
      {claim.decisionNote ? <Field label={t.myClaims.teamNote} value={claim.decisionNote} /> : null}

      <Text variant="label" tone="secondary">
        {t.admin.proofs}
      </Text>
      {proofs.length ? (
        <View style={styles.proofs}>
          {proofs.map((p, i) => (
            <ProofThumb
              key={p.id}
              source={thumbSources[i]!}
              label={fill(t.admin.openProof, { index: i + 1 })}
              onPress={() => onOpenProofs(proofs, i)}
            />
          ))}
        </View>
      ) : (
        <Text variant="caption" tone="secondary">
          {t.admin.noProofs}
        </Text>
      )}

      <Button
        label={t.admin.openVenue}
        variant="ghost"
        fullWidth={false}
        onPress={() => router.push({ pathname: '/venue/[id]', params: { id: claim.venue.id } })}
      />

      {pending && mode === 'idle' ? (
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button label={t.admin.approve} onPress={() => setMode('approve')} />
          </View>
          <View style={styles.flex}>
            <Button label={t.admin.reject} variant="secondary" onPress={() => setMode('reject')} />
          </View>
        </View>
      ) : null}

      {pending && mode !== 'idle' ? (
        <View style={styles.form}>
          <TextField
            label={mode === 'approve' ? t.admin.approveNoteLabel : t.admin.rejectNoteLabel}
            value={note}
            onChangeText={(v) => {
              setNote(v);
              setNoteMissing(false);
            }}
            multiline
            multilineHeight={100}
            maxLength={MAX_DECISION_NOTE}
            helper={t.admin.noteHint}
            error={noteMissing ? t.admin.noteRequired : undefined}
          />
          <Button
            label={mode === 'approve' ? t.admin.confirmApprove : t.admin.confirmReject}
            loading={decide.isPending}
            onPress={submit}
          />
          <Button label={t.common.cancel} variant="ghost" onPress={() => setMode('idle')} />
        </View>
      ) : null}

      {claim.status === 'approved' && claim.venue.isClaimed ? (
        <Button label={t.admin.removeOwner} variant="ghost" loading={removeOwner.isPending} onPress={confirmRemoveOwner} />
      ) : null}

      {error ? (
        <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
          {ownerErrorMessage(error, t)}
        </Text>
      ) : null}
    </Card>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="body" selectable>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  field: { gap: 2 },
  proofs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  actions: { flexDirection: 'row', gap: space.sm },
  form: { gap: space.sm, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.background },
});
