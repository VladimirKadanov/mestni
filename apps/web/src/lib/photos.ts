import type { Strings } from '@/i18n/strings';
import type { PhotoWords } from '~/components/Photos';
/**
 * Photos are served from this site's own address (app/photos), which fetches
 * them from the API. The API may send its URLs with or without a host.
 */
export function photoSrc(url: string): string {
  const m = /^(?:https?:\/\/[^/]+)?\/v1\/photos\/([0-9a-f-]{36})\/(large|thumb)$/i.exec(url);
  return m ? `/photos/${m[1]}/${m[2]}` : url;
}

/** What the photo viewer's buttons say. */
export const viewerWords = (t: Strings): PhotoWords => ({ photoOf: t.photos.photoOf, close: t.common.close, previous: t.photos.previous, next: t.photos.next });
