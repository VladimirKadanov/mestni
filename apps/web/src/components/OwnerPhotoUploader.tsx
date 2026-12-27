'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Strings } from '@/i18n/strings';
import { fill } from '@/i18n/translate';
import { errorCode } from '@/lib/errors';
import { photoErrorMessage } from '@/lib/photos';
import { MAX_OWNER_PHOTOS } from '@/lib/revenue';
import { uploadPhoto } from '~/lib/upload';
import { PhotoPicker, usePicked } from './PhotoPicker';

/** Photos published by the venue itself. */
export function OwnerPhotoUploader({ venueId, count, t }: { venueId: string; count: number; t: Pick<Strings, 'managePhotos' | 'photos' | 'errors'> }) {
  const router = useRouter();
  const { picked, add, remove, fail } = usePicked();
  const [busy, setBusy] = useState<string | null>(null);
  const room = Math.max(0, MAX_OWNER_PHOTOS - count - picked.length);
  const send = async () => {
    for (const [i, p] of picked.entries()) {
      setBusy(fill(t.managePhotos.uploading, { current: i + 1, total: picked.length }));
      try {
        await uploadPhoto('venue', venueId, p.file);
        remove(p.key);
      } catch (err) {
        const code = errorCode(err) ?? undefined;
        fail(p.key, code === 'photo_limit_reached' ? fill(t.managePhotos.limit, { max: MAX_OWNER_PHOTOS }) : photoErrorMessage(code, t as Strings));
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
        words={{ label: t.managePhotos.add, hint: fill(t.photos.limit, { max: room }), remove: t.photos.remove }}
      />
      {picked.length ? (
        <div>
          <button className="btn" onClick={send} disabled={!!busy}>
            {busy ?? t.managePhotos.upload}
          </button>
        </div>
      ) : null}
    </div>
  );
}
