'use client';

import { Share2 } from 'lucide-react';
import { useState } from 'react';

/** The phone's own share sheet where there is one, otherwise the link is copied. */
export function Share({ url, title, label, copied }: { url: string; title: string; label: string; copied: string }) {
  const [said, setSaid] = useState('');
  const share = async () => {
    if (navigator.share) {
      // Closing the sheet is not a problem to talk about.
      await navigator.share({ title, url }).catch(() => {});
      return;
    }
    // Without permission to copy, the link itself can still be selected.
    try {
      await navigator.clipboard.writeText(url);
      setSaid(copied);
    } catch {
      setSaid(url);
    }
  };
  return (
    <>
      <button type="button" className="btn second" onClick={() => void share()}>
        <Share2 size={19} aria-hidden /> {label}
      </button>
      <p className="small" role="status">
        {said}
      </p>
    </>
  );
}
