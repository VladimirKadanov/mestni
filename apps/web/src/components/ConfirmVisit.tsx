'use client';

import { useState } from 'react';
import type { Locale } from '@/i18n/strings';
import { confirmVisit } from '~/actions/venue';
import { locate, type LocateProblem } from '~/lib/locate';

/** "Confirm your visit": sends where the person is once, only after they press. */
export function ConfirmVisit({
  locale,
  reviewId,
  words,
}: {
  locale: Locale;
  reviewId: string;
  words: { explain: string; confirm: string; busy: string; problems: Record<LocateProblem, string> };
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    const at = await locate({ precise: true });
    if ('problem' in at) setError(words.problems[at.problem]);
    else {
      // On success the page refreshes and this card gives way to the badge.
      const res = await confirmVisit(locale, reviewId, at).catch(() => ({ error: words.problems.unavailable }));
      if (res.error) setError(res.error);
    }
    setBusy(false);
  };
  return (
    <div className="card stack-sm">
      <p>{words.explain}</p>
      {error ? (
        <p className="msg" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <button className="btn second slim" onClick={go} disabled={busy}>
          {busy ? words.busy : words.confirm}
        </button>
      </div>
    </div>
  );
}
