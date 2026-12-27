/** Browser side of photo uploads: make the picture small, then send it. */
import { ApiError } from '@/lib/errors';
import { UPLOAD_JPEG_QUALITY, UPLOAD_MAX_SIDE } from '@/lib/photos';

/** What the file picker offers. Safari turns iPhone HEIC photos into JPEG for these. */
export const ACCEPT = 'image/jpeg,image/png,image/webp';

/**
 * Redraw the picture as a JPEG of at most 2048 px, like the app does: quick
 * to send, and its metadata (such as where it was taken) stays behind.
 */
export async function shrink(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ApiError(0, 'invalid_image', 'The browser could not read the picture');
  }
  const scale = Math.min(1, UPLOAD_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new ApiError(0, 'invalid_image', 'Could not save the picture'))),
      'image/jpeg',
      UPLOAD_JPEG_QUALITY,
    ),
  );
}

export async function uploadPhoto(kind: 'review' | 'claim' | 'venue', id: string, file: File): Promise<void> {
  const form = new FormData();
  form.append('file', await shrink(file), 'photo.jpg');
  let res: Response;
  try {
    res = await fetch(`/api/uploads/${kind}/${id}`, { method: 'POST', body: form });
  } catch (err) {
    throw ApiError.network(err);
  }
  if (!res.ok) throw ApiError.from(await res.json().catch(() => undefined), res);
}
