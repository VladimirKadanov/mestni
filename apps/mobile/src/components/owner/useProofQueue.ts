import { useRef, useState } from 'react';
import { runUploads, setStatus, toUpload, uploadProgress, type LocalPhoto } from '@/lib/photos';
import { uploadClaimProof } from '@/lib/photoUpload';

/**
 * Picked proof photos and their upload to a claim, one at a time ("2 of 3").
 * Failed ones stay in the list for another try.
 */
export function useProofQueue() {
  const [photos, setPhotosState] = useState<LocalPhoto[]>([]);
  const ref = useRef(photos);
  const update = (fn: (prev: LocalPhoto[]) => LocalPhoto[]) => {
    ref.current = fn(ref.current);
    setPhotosState(ref.current);
  };
  const [round, setRound] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  /** Upload what is still pending or failed; resolves with how many failed. */
  const upload = async (claimId: string): Promise<number> => {
    const queue = toUpload(ref.current);
    if (!queue.length) return 0;
    setRound(queue.map((p) => p.key));
    setUploading(true);
    try {
      const { failed } = await runUploads(
        queue,
        (p) => uploadClaimProof(claimId, p),
        (key, status, error) => update((prev) => setStatus(prev, key, status, error)),
      );
      return failed.length;
    } finally {
      setUploading(false);
    }
  };

  return {
    photos,
    uploading,
    progress: uploadProgress(round, photos),
    add: (more: LocalPhoto[]) => update((prev) => [...prev, ...more]),
    remove: (key: string) => update((prev) => prev.filter((p) => p.key !== key)),
    /** Forget uploaded photos (after a round on the claim's card). */
    clearDone: () => update((prev) => prev.filter((p) => p.status !== 'done')),
    upload,
  };
}
