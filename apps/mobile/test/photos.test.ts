import { describe, expect, it } from 'vitest';
import { strings } from '@/i18n/strings';
import { ApiError } from '@/lib/errors';
import {
  MAX_PHOTOS_PER_REVIEW,
  photoErrorMessage,
  photosLeft,
  resolvePhotoUrl,
  runUploads,
  setStatus,
  toUpload,
  uploadProgress,
  type LocalPhoto,
  type UploadStatus,
} from '@/lib/photos';

describe('resolvePhotoUrl', () => {
  const base = 'http://192.168.1.5:3000';

  it('puts path-absolute URLs on the API base', () => {
    expect(resolvePhotoUrl('/v1/photos/abc/thumb', base)).toBe('http://192.168.1.5:3000/v1/photos/abc/thumb');
    expect(resolvePhotoUrl('/v1/photos/abc/thumb', `${base}/`)).toBe('http://192.168.1.5:3000/v1/photos/abc/thumb');
    expect(resolvePhotoUrl('v1/photos/abc/large', 'https://api.mestni.app')).toBe('https://api.mestni.app/v1/photos/abc/large');
  });

  it('keeps absolute and local URLs', () => {
    expect(resolvePhotoUrl('https://api.mestni.app/v1/photos/a/large', base)).toBe('https://api.mestni.app/v1/photos/a/large');
    expect(resolvePhotoUrl('file:///tmp/x.jpg', base)).toBe('file:///tmp/x.jpg');
    expect(resolvePhotoUrl('blob:http://localhost:8081/123', base)).toBe('blob:http://localhost:8081/123');
    expect(resolvePhotoUrl('data:image/jpeg;base64,AAA', base)).toBe('data:image/jpeg;base64,AAA');
    expect(resolvePhotoUrl('//cdn.example/x.jpg', base)).toBe('https://cdn.example/x.jpg');
  });
});

describe('photosLeft', () => {
  it('counts down from 6 and never goes negative', () => {
    expect(photosLeft(0, 0)).toBe(MAX_PHOTOS_PER_REVIEW);
    expect(photosLeft(2, 3)).toBe(1);
    expect(photosLeft(4, 4)).toBe(0);
  });
});

const photo = (key: string, status: UploadStatus = 'pending'): LocalPhoto => ({ key, uri: `file:///${key}.jpg`, width: 1, height: 1, status });

describe('upload queue', () => {
  it('reports "2 of 4" for the photo being sent in this round', () => {
    let items = ['a', 'b', 'c', 'd'].map((k) => photo(k));
    const round = items.map((p) => p.key);
    expect(uploadProgress(round, items)).toBeNull();
    items = setStatus(setStatus(items, 'a', 'done'), 'b', 'uploading');
    expect(uploadProgress(round, items)).toEqual({ current: 2, total: 4 });
  });

  it('counts only the retried photos in a retry round', () => {
    const items = [photo('a', 'done'), photo('b', 'uploading'), photo('c', 'failed')];
    expect(uploadProgress(['b', 'c'], items)).toEqual({ current: 1, total: 2 });
  });

  it('picks pending and failed photos to upload, in order', () => {
    const items = [photo('a', 'done'), photo('b', 'failed'), photo('c')];
    expect(toUpload(items).map((p) => p.key)).toEqual(['b', 'c']);
  });

  it('keeps and clears the error code with the status', () => {
    const failed = setStatus([photo('a')], 'a', 'failed', 'photo_too_large');
    expect(failed[0]).toMatchObject({ status: 'failed', error: 'photo_too_large' });
    expect(setStatus(failed, 'a', 'uploading')[0]!.error).toBeUndefined();
  });

  it('uploads one at a time and carries on after a failure', async () => {
    const log: string[] = [];
    let active = 0;
    const { failed } = await runUploads(
      [photo('a'), photo('b'), photo('c')],
      async (p) => {
        active++;
        expect(active).toBe(1);
        await new Promise((r) => setTimeout(r, 1));
        active--;
        if (p.key === 'b') throw new ApiError(413, 'photo_too_large', 'too large');
      },
      (key, status, error) => log.push(`${key}:${status}${error ? `:${error}` : ''}`),
    );
    expect(failed).toEqual(['b']);
    expect(log).toEqual(['a:uploading', 'a:done', 'b:uploading', 'b:failed:photo_too_large', 'c:uploading', 'c:done']);
  });

  it('stops once the review is full', async () => {
    const sent: string[] = [];
    const { failed } = await runUploads(
      [photo('a'), photo('b'), photo('c')],
      async (p) => {
        sent.push(p.key);
        if (p.key === 'a') throw new ApiError(422, 'photo_limit_reached', 'full');
      },
      () => {},
    );
    expect(sent).toEqual(['a']);
    expect(failed).toEqual(['a', 'b', 'c']);
  });

  it('treats a non-API failure (the image could not be prepared) as prepare_failed', async () => {
    const codes: (string | undefined)[] = [];
    await runUploads([photo('a')], async () => { throw new Error('decode'); }, (_k, s, e) => s === 'failed' && codes.push(e));
    expect(codes).toEqual(['prepare_failed']);
  });
});

describe('photoErrorMessage', () => {
  it('maps every upload error code to its own sentence', () => {
    const t = strings.bg;
    expect(photoErrorMessage('photo_too_large', t)).toBe(t.photos.tooLarge);
    expect(photoErrorMessage('unsupported_image_type', t)).toBe(t.photos.unsupported);
    expect(photoErrorMessage('invalid_image', t)).toBe(t.photos.invalid);
    expect(photoErrorMessage('image_too_large', t)).toBe(t.photos.tooManyPixels);
    expect(photoErrorMessage('photo_limit_reached', t)).toBe(t.photos.limitReached);
    expect(photoErrorMessage('photo_storage_unavailable', t)).toBe(t.photos.storageUnavailable);
    expect(photoErrorMessage('network_error', t)).toBe(t.errors.network);
    expect(photoErrorMessage('something_new', t)).toBe(t.photos.failed);
  });
});
