'use client';

import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { countEvent, type VenueEvent } from '~/lib/events';

/** Counts once, when half of what is inside has really been on the screen (or the page itself, with nothing inside). */
export function CountView({ venueId, type, children }: { venueId: string; type: VenueEvent; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const counted = useRef<string>(null);
  useEffect(() => {
    if (counted.current === venueId) return;
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        counted.current = venueId;
        countEvent(venueId, type);
      },
      { threshold: children ? 0.5 : 0 },
    );
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, [venueId, type]);
  return (
    <div ref={box} style={children ? undefined : { position: 'absolute' }}>
      {children}
    </div>
  );
}

/** Counts a tap on the link inside. */
export function CountTap({ venueId, type, children }: { venueId: string; type: VenueEvent; children: ReactNode }) {
  const tap = (e: MouseEvent) => {
    if ((e.target as Element).closest('a')) countEvent(venueId, type);
  };
  return (
    <span
      style={{ display: 'contents' }}
      onClickCapture={tap}
      // The middle button opens a new tab.
      onAuxClickCapture={(e) => e.button === 1 && tap(e)}
    >
      {children}
    </span>
  );
}
