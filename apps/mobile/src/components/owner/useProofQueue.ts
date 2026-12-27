import { useRef, useState } from 'react';
import { runUploads, setStatus, toUpload, uploadProgress, type LocalPhoto } from '@/lib/photos';
import { uploadClaimProof, type PreparedPhoto } from '@/lib/photoUpload';

/**
 * Picked photos and their upload, one at a time ("2 of 3"): to a claim as
 * proof, or wherever `send` puts them (`upload` gets the id to send to).
 * Failed ones stay in the list for another try.
 */
export function useProofQueue(send: (id: string, photo: PreparedPhoto) => Promise<unknown> = uploadClaimProof) {
  const [photos, setPhotosState] = useState<LocalPhoto[]>([]);
  const ref = useRef(photos);
  const update = (fn: (prev: LocalPhoto[]) => LocalPhoto[]) => {
    ref.current = fn(ref.current);
    setPhotosState(ref.current);
  };
  const [round, setRound] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  /** Upload what is still pending or failed; resolves with how many failed. */
  const upload = async (targetId: string): Promise<number> => {
    const queue = toUpload(ref.current);
    if (!queue.length) return 0;
    setRound(queue.map((p) => p.key));
    setUploading(true);
    try {
      const { failed } = await runUploads(
        queue,
        (p) => send(targetId, p),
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
