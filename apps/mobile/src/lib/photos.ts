/**
 * Review photos: URLs, limits and the upload queue.
 * Plain TypeScript (no React Native) so it is unit-tested in Node.
 */
import type { Strings } from '@/i18n/strings';
import { ApiError } from './errors';

/** The API keeps at most this many photos per review. */
export const MAX_PHOTOS_PER_REVIEW = 6;
/** What we upload: a JPEG at most this many pixels on the longer side (the server's `large` size)… */
export const UPLOAD_MAX_SIDE = 2048;
/** …at this JPEG quality. A 2048 px photo is then about 0.5–1.5 MB, far below the 10 MB limit. */
export const UPLOAD_JPEG_QUALITY = 0.8;

/**
 * Photo URLs may be path-absolute (`/v1/photos/…/thumb`) when the server has
 * no PUBLIC_BASE_URL: resolve them against the API's base URL. Absolute URLs
 * (and local `file:`, `blob:`, `data:` ones) are returned as they are.
 */
export function resolvePhotoUrl(url: string, apiBase: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  if (url.startsWith('//')) return `https:${url}`;
  const base = apiBase.replace(/\/+$/, '');
  return url.startsWith('/') ? `${base}${url}` : `${base}/${url}`;
}

/** How many more photos the review can take. */
export function photosLeft(kept: number, added: number): number {
  return Math.max(0, MAX_PHOTOS_PER_REVIEW - kept - added);
}

// ------------------------------------------------------------------ queue

export type UploadStatus = 'pending' | 'uploading' | 'done' | 'failed';

/** A photo picked in the form, waiting to be uploaded once the review is saved. */
export interface LocalPhoto {
  key: string;
  /** Local URI of the prepared JPEG (file:, blob: or data:). */
  uri: string;
  width: number;
  height: number;
  status: UploadStatus;
  /** API error code of the last failed attempt. */
  error?: string;
}

/** Mark one photo's state. */
export function setStatus(items: LocalPhoto[], key: string, status: UploadStatus, error?: string): LocalPhoto[] {
  return items.map((p) => (p.key === key ? { ...p, status, ...(error ? { error } : { error: undefined }) } : p));
}

/** What still needs uploading, in the order the person picked them. */
export function toUpload(items: LocalPhoto[]): LocalPhoto[] {
  return items.filter((p) => p.status === 'pending' || p.status === 'failed');
}

export interface UploadProgress {
  /** 1-based number of the photo being uploaded now, e.g. 2 in "2 of 4". */
  current: number;
  total: number;
}

/**
 * Progress for "2 of 4": `total` is this round's photos (finished ones from an
 * earlier round don't count again), `current` the one being sent.
 */
export function uploadProgress(round: readonly string[], items: LocalPhoto[]): UploadProgress | null {
  const inRound = items.filter((p) => round.includes(p.key));
  const idx = inRound.findIndex((p) => p.status === 'uploading');
  if (idx < 0) return null;
  return { current: idx + 1, total: inRound.length };
}

/**
 * Upload the given photos one at a time (the API takes one image per
 * request), reporting each state change. A failure doesn't stop the rest:
 * the person later retries or skips just the failed ones.
 */
export async function runUploads(
  photos: LocalPhoto[],
  upload: (p: LocalPhoto) => Promise<unknown>,
  onChange: (key: string, status: UploadStatus, error?: string) => void,
): Promise<{ failed: string[] }> {
  const failed: string[] = [];
  for (const p of photos) {
    onChange(p.key, 'uploading');
    try {
      await upload(p);
      onChange(p.key, 'done');
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'prepare_failed';
      failed.push(p.key);
      onChange(p.key, 'failed', code);
      // No point sending more to a full review.
      if (code === 'photo_limit_reached' || code === 'unauthorized') {
        for (const rest of photos.slice(photos.indexOf(p) + 1)) {
          failed.push(rest.key);
          onChange(rest.key, 'failed', code);
        }
        break;
      }
    }
  }
  return { failed };
}

/** A sentence for a failed photo, by API error code. */
export function photoErrorMessage(code: string | undefined, t: Strings): string {
  switch (code) {
    case 'photo_too_large':
      return t.photos.tooLarge;
    case 'unsupported_image_type':
      return t.photos.unsupported;
    case 'invalid_image':
    case 'prepare_failed':
      return t.photos.invalid;
    case 'image_too_large':
      return t.photos.tooManyPixels;
    case 'photo_limit_reached':
      return t.photos.limitReached;
    case 'photo_storage_unavailable':
      return t.photos.storageUnavailable;
    case 'rate_limited':
      return t.errors.rateLimited;
    case 'unauthorized':
      return t.errors.unauthorized;
    case 'network_error':
    case 'timeout':
      return t.errors.network;
    default:
      return t.photos.failed;
  }
}
