'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const EVERY_MS = 3000;
const TRIES = 20;

/** After paying: Stripe tells the API a moment later, so ask again until the page shows the plan. */
export function WaitForPlan({ waiting, slow, back, backText }: { waiting: string; slow: string; back: string; backText: string }) {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  const over = tries >= TRIES;
  useEffect(() => {
    if (over) return;
    const timer = setTimeout(() => {
      router.refresh();
      setTries((n) => n + 1);
    }, EVERY_MS);
    return () => clearTimeout(timer);
  }, [tries, over, router]);
  return (
    <p className="msg good" role="status">
      {over ? (
        <>
          {slow} <a href={back}>{backText}</a>
        </>
      ) : (
        waiting
      )}
    </p>
  );
}
