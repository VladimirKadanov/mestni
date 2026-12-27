'use client';

import { useEffect, useRef, type ReactNode } from 'react';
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
  return (
    <span
      style={{ display: 'contents' }}
      onClickCapture={(e) => {
        if ((e.target as Element).closest('a')) countEvent(venueId, type);
      }}
    >
      {children}
    </span>
  );
}
