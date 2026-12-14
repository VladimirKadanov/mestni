import sharp from 'sharp';
import type { FastifyRequest } from 'fastify';
import type { Queryable } from '../db.js';
import { ApiError } from './errors.js';
import type { ObjectStorage } from './storage.js';

// Don't keep decoded images in sharp's cache between requests.
sharp.cache(false);

export const PHOTO_VARIANTS = { large: 2048, thumb: 480 } as const;
export type PhotoVariant = keyof typeof PHOTO_VARIANTS;

/**
 * Decompression-bomb guard: images with more pixels than this are refused
 * before they are decoded (50 MP is above any normal phone photo).
 */
export const MAX_INPUT_PIXELS = 50_000_000;

/** Object key of one variant; `storageKey` is review_photos.storage_key. */
export const variantKey = (storageKey: string, variant: PhotoVariant) => `${storageKey}/${variant}.jpg`;

export type ImageType = 'jpeg' | 'png' | 'webp';

/** Image type from the file's first bytes; the client's content type and file name are ignored. */
export function sniffImageType(buf: Buffer): ImageType | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png';
  }
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    return 'webp';
  }
  return null;
}

export interface ProcessedVariant {
  data: Buffer;
  width: number;
  height: number;
}

/**
 * Turns an upload into the stored JPEG variants: rotated upright by its EXIF
 * orientation, transparency flattened onto white, and with all metadata
 * (EXIF incl. GPS, XMP, IPTC, ICC) dropped. sharp drops metadata unless told
 * to keep it; never add withMetadata()/keepExif() here.
 */
export async function processPhoto(input: Buffer): Promise<Record<PhotoVariant, ProcessedVariant>> {
  return processImage(input, PHOTO_VARIANTS);
}

/** processPhoto with any set of sizes (longer side in pixels); claim proofs use one. */
export async function processImage<K extends string>(
  input: Buffer,
  sizes: Record<K, number>,
): Promise<Record<K, ProcessedVariant>> {
  if (!sniffImageType(input)) {
    throw new ApiError(415, 'unsupported_image_type', 'Only JPEG, PNG and WebP images are accepted');
  }
  try {
    const base = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
      .rotate()
      .flatten({ background: '#ffffff' });
    const render = async (size: number): Promise<ProcessedVariant> => {
      const { data, info } = await base
        .clone()
        .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 82, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
      return { data, width: info.width, height: info.height };
    };
    const names = Object.keys(sizes) as K[];
    const rendered = await Promise.all(names.map((n) => render(sizes[n])));
    return Object.fromEntries(names.map((n, i) => [n, rendered[i]])) as Record<K, ProcessedVariant>;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/pixel limit/i.test(message)) {
      throw new ApiError(422, 'image_too_large', 'The image has too many pixels');
    }
    throw new ApiError(422, 'invalid_image', 'The image could not be read');
  }
}

/**
 * Reads the one image of a multipart upload (field "file"), with the size and
 * part limits set in app.ts mapped to API errors.
 */
export async function readImageUpload(req: FastifyRequest, maxBytes: number): Promise<Buffer> {
  if (!req.isMultipart()) {
    throw new ApiError(400, 'validation_error', 'Send the image as multipart/form-data in the field "file"');
  }
  try {
    const file = await req.file();
    if (!file || file.fieldname !== 'file') {
      throw new ApiError(400, 'validation_error', 'Send the image in the multipart field "file"', [
        { path: 'file', message: 'Required' },
      ]);
    }
    return await file.toBuffer();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const code = (err as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') {
      throw new ApiError(413, 'photo_too_large', `The image is larger than ${Math.floor(maxBytes / 1024 / 1024)} MB`);
    }
    if (code === 'FST_FILES_LIMIT' || code === 'FST_PARTS_LIMIT' || code === 'FST_FIELDS_LIMIT') {
      throw new ApiError(400, 'validation_error', 'Send exactly one image per request, in the field "file"');
    }
    throw err;
  }
}

export const storageUnavailable = () =>
  new ApiError(503, 'photo_storage_unavailable', 'Photo uploads are not available right now');

/** Enough of a logger for best-effort file deletes (FastifyBaseLogger fits). */
export interface ErrorLog {
  error(obj: object, msg: string): void;
}

/**
 * Deletes the stored files of photos whose rows are already gone. Best effort:
 * runs after the database commit, logs and swallows failures.
 */
export async function deleteStoredPhotos(
  storage: ObjectStorage | null,
  storageKeys: string[],
  log: ErrorLog,
): Promise<void> {
  const keys = storageKeys.flatMap((k) => (Object.keys(PHOTO_VARIANTS) as PhotoVariant[]).map((v) => variantKey(k, v)));
  await deleteStoredFiles(storage, keys, log);
}

/** Deletes stored objects by their exact keys; same best-effort rules as deleteStoredPhotos. */
export async function deleteStoredFiles(storage: ObjectStorage | null, keys: string[], log: ErrorLog): Promise<void> {
  if (!storage || keys.length === 0) return;
  // A few at a time, so deleting an account with many photos doesn't flood storage.
  for (let i = 0; i < keys.length; i += 10) {
    const results = await Promise.allSettled(keys.slice(i, i + 10).map((k) => storage.delete(k)));
    results.forEach((r, j) => {
      if (r.status === 'rejected') {
        log.error({ err: r.reason, key: keys[i + j] }, 'could not delete stored photo; delete it by hand');
      }
    });
  }
}

/** Storage keys of the photos of the given reviews (call before deleting the rows). */
export async function photoKeysOfReviews(db: Queryable, where: string, params: unknown[]): Promise<string[]> {
  const { rows } = await db.query<{ storage_key: string }>(
    `select ph.storage_key from review_photos ph join reviews rv on rv.id = ph.review_id where ${where}`,
    params,
  );
  return rows.map((r) => r.storage_key);
}
