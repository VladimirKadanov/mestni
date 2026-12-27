'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Locale, Strings } from '@/i18n/strings';
import { fill, plural } from '@/i18n/translate';
import { errorCode } from '@/lib/errors';
import { photoErrorMessage } from '@/lib/photos';
import { uploadPhoto } from '~/lib/upload';
import { PhotoPicker, usePicked } from './PhotoPicker';

type Words = Pick<Strings, 'claim' | 'myClaims' | 'photos' | 'errors' | 'common'>;

/** Proof images for a claim that waits for review. */
export function ProofUploader({ locale, claimId, left, t }: { locale: Locale; claimId: string; left: number; t: Words }) {
  const router = useRouter();
  const { picked, add, remove, fail } = usePicked();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const room = Math.max(0, left - picked.length);
  const send = async () => {
    if (!picked.length) return setError(t.claim.proofRequired);
    setError(null);
    for (const [i, p] of picked.entries()) {
      setBusy(fill(t.myClaims.uploading, { current: i + 1, total: picked.length }));
      try {
        await uploadPhoto('claim', claimId, p.file);
        remove(p.key);
      } catch (err) {
        const code = errorCode(err) ?? undefined;
        fail(
          p.key,
          code === 'proof_limit_reached' ? t.myClaims.proofLimit : code === 'claim_not_pending' ? t.myClaims.notPending : photoErrorMessage(code, t as Strings),
        );
      }
    }
    setBusy(null);
    router.refresh();
  };
  return (
    <div className="stack-sm">
      <PhotoPicker
        picked={picked}
        room={room}
        disabled={!!busy}
        onAdd={(files) => add(files, room)}
        onRemove={remove}
        words={{ label: t.myClaims.addProof, hint: plural(t.myClaims.addMore, room, locale), remove: t.photos.remove }}
      />
      {error ? (
        <p className="msg" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <button className="btn" onClick={send} disabled={!!busy}>
          {busy ?? t.claim.submit}
        </button>
      </div>
    </div>
  );
}
