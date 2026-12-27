'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Locale, Strings } from '@/i18n/strings';
import { fill, plural } from '@/i18n/translate';
import { errorCode } from '@/lib/errors';
import { MAX_PHOTOS_PER_REVIEW, photoErrorMessage, photosLeft } from '@/lib/photos';
import { saveReview, type ReviewDraft } from '~/actions/venue';
import type { WebStrings } from '~/lib/strings';
import { uploadPhoto } from '~/lib/upload';
import { PhotoPicker, usePicked } from './PhotoPicker';

type Words = Pick<Strings, 'review' | 'rating' | 'photos' | 'errors'>;

/**
 * Rating, date, text and photos. The review is saved first (a photo needs its
 * id), then photos go up one at a time; the ones that fail can be tried again
 * or left out, and the review stays saved.
 */
export function ReviewForm({
  locale,
  venueId,
  reviewId,
  initial,
  photoCount,
  today,
  yesterday,
  back,
  t,
  w,
}: {
  locale: Locale;
  venueId: string;
  reviewId: string | null;
  initial: ReviewDraft;
  photoCount: number;
  today: string;
  yesterday: string;
  back: string;
  t: Words;
  w: WebStrings['review'];
}) {
  const router = useRouter();
  const [rating, setRating] = useState(initial.rating);
  const [visitedOn, setVisitedOn] = useState(initial.visitedOn);
  const [body, setBody] = useState(initial.body);
  const { picked, add, remove, fail } = usePicked();
  const [uploaded, setUploaded] = useState(0);
  const [savedId, setSavedId] = useState(reviewId);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(0);
  // `photoCount` catches up when the page refreshes after a save: from then on it includes these uploads.
  const [countedFrom, setCountedFrom] = useState(photoCount);
  if (countedFrom !== photoCount) {
    setCountedFrom(photoCount);
    setUploaded(0);
  }
  const room = photosLeft(photoCount + uploaded, picked.length);

  const submit = async () => {
    setError(null);
    setFailed(0);
    if (!rating) return setError(t.review.ratingRequired);
    setBusy(w.saving);
    let id: string;
    try {
      const res = await saveReview(locale, venueId, savedId, { rating, body, visitedOn });
      // Nothing comes back when the session ended: the page is on its way to sign-in.
      if (!res) return;
      if ('error' in res) {
        setBusy(null);
        return setError(res.error);
      }
      id = res.reviewId;
      setSavedId(id);
    } catch {
      setBusy(null);
      return setError(t.errors.network);
    }
    let bad = 0;
    for (const [i, p] of picked.entries()) {
      setBusy(fill(t.photos.uploading, { current: i + 1, total: picked.length }));
      try {
        await uploadPhoto('review', id, p.file);
        remove(p.key);
        setUploaded((n) => n + 1);
      } catch (err) {
        bad += 1;
        fail(p.key, photoErrorMessage(errorCode(err) ?? undefined, t as Strings));
      }
    }
    if (bad) {
      setBusy(null);
      return setFailed(bad);
    }
    router.push(back);
    router.refresh();
  };

  return (
    <form
      className="stack-lg"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void submit();
      }}
    >
      <fieldset className="stack-sm">
        <legend>{t.review.ratingQuestion}</legend>
        <div className="rate">
          {t.rating.labels.map((label, i) => (
            <label key={label}>
              <input type="radio" name="rating" value={i + 1} checked={rating === i + 1} onChange={() => setRating(i + 1)} />
              <b>{i + 1}</b>
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="stack-sm">
        <legend>{t.review.visitedOn}</legend>
        <div className="row">
          {(
            [
              [today, t.review.today],
              [yesterday, t.review.yesterday],
            ] as const
          ).map(([day, label]) => (
            <button key={day} type="button" className="chip" aria-pressed={visitedOn === day} onClick={() => setVisitedOn(day)}>
              {label}
            </button>
          ))}
          <input
            className="input"
            style={{ width: 'auto' }}
            type="date"
            aria-label={w.chooseDate}
            max={today}
            required
            value={visitedOn}
            onChange={(e) => setVisitedOn(e.target.value)}
          />
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor="body">{t.review.bodyLabel}</label>
        <textarea
          className="input"
          id="body"
          maxLength={4000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t.review.bodyPlaceholder}
        />
      </div>

      <PhotoPicker
        picked={picked}
        room={room}
        disabled={!!busy}
        onAdd={(files) => add(files, room)}
        onRemove={remove}
        words={{
          label: t.photos.add,
          hint: `${fill(t.photos.hint, { max: MAX_PHOTOS_PER_REVIEW })} ${w.photosAfterSave}`,
          remove: t.photos.remove,
        }}
      />

      {error ? (
        <p className="msg" role="alert">
          {error}
        </p>
      ) : null}
      {failed ? (
        <p className="msg" role="alert">
          {plural(t.photos.savedWithFailures, failed, locale)}
        </p>
      ) : null}
      <div className="row">
        <button className="btn" disabled={!!busy}>
          {busy ?? (failed ? t.photos.retry : savedId ? t.review.update : t.review.submit)}
        </button>
        {failed && !busy ? <a href={back}>{t.photos.skip}</a> : null}
      </div>
    </form>
  );
}
