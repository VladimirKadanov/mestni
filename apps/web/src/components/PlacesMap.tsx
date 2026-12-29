'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import type { Map as LibreMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { Locale } from '@/i18n/strings';
import type { VenueSummary } from '@/lib/types';
import { openMap, pinFor, press } from '~/lib/maplibre';

/**
 * These venues on a map: the search results beside their list, or one venue
 * as a still picture. Loads only once it is really on the screen (the results'
 * map isn't on a phone), and disappears if it can't be drawn: the list says it all.
 */
export function PlacesMap({ venues, locale, still = false, label }: { venues: readonly VenueSummary[]; locale: Locale; still?: boolean; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const ids = venues.map((v) => v.id).join();

  useEffect(() => {
    const el = box.current;
    if (!el || !venues.length) return;
    let gone = false;
    let map: LibreMap | null = null;
    const pins = new Map<string, HTMLElement>();
    const cardOf = (id: string) => document.querySelector<HTMLElement>(`main [data-venue="${id}"]`);

    const draw = async () => {
      const first = venues[0]!.location;
      const opened = await openMap(el, { locale, still, start: { ...first, zoom: still ? 15 : 13 }, onFail: () => setFailed(true) });
      if (!opened) return;
      if (gone) return opened.map.remove();
      map = opened.map;
      const bounds = new opened.lib.LngLatBounds();
      for (const v of venues) {
        const at: [number, number] = [v.location.lng, v.location.lat];
        const pin = pinFor(v, locale, still ? 'span' : 'button');
        if (still) pin.setAttribute('role', 'img');
        else {
          pin.addEventListener('click', () => {
            press(el, pin);
            cardOf(v.id)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
            for (const lit of document.querySelectorAll('.venue.lit')) lit.classList.remove('lit');
            cardOf(v.id)?.classList.add('lit');
          });
        }
        pins.set(v.id, pin);
        new opened.lib.Marker({ element: pin }).setLngLat(at).addTo(map);
        bounds.extend(at);
      }
      if (venues.length > 1) map.fitBounds(bounds, { padding: 56, maxZoom: 16, animate: false });
    };

    const onScreen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      onScreen.disconnect();
      void draw();
    });
    onScreen.observe(el);

    // The card under the pointer lights its marker.
    let last: HTMLElement | undefined;
    const over = (e: Event) => {
      const id = (e.target as Element).closest<HTMLElement>('[data-venue]')?.dataset.venue;
      const pin = id ? pins.get(id) : undefined;
      if (pin === last) return;
      last?.classList.remove('lit');
      pin?.classList.add('lit');
      last = pin;
    };
    if (!still) document.addEventListener('mouseover', over);

    return () => {
      gone = true;
      onScreen.disconnect();
      document.removeEventListener('mouseover', over);
      map?.remove();
    };
    // The same places in a new array (every refresh makes one) are the same map.
  }, [ids, locale, still]);

  if (failed) return null;
  return <div ref={box} className={still ? 'mini-map' : 'map-box'} role="region" aria-label={label} />;
}
