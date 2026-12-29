'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { LocateFixed } from 'lucide-react';
import type { Map as LibreMap, Marker } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { strings, type Locale } from '@/i18n/strings';
import { fill } from '@/i18n/translate';
import type { VenueSummary } from '@/lib/types';
import { bboxParam, type Start } from '~/lib/geo';
import { locate, type LocateProblem } from '~/lib/locate';
import { openMap, pinFor, press } from '~/lib/maplibre';
import { href } from '~/lib/routes';
import { webStrings } from '~/lib/strings';
import { VenueCard } from './VenueCard';

type Note = 'loading' | 'tooLarge' | 'none' | 'zoomIn' | 'network' | null;

/** The list beside the map stops here: the API sends the best first. */
const LISTED = 40;

/** The venues of the visible area as score markers, and as a list beside them on a wide screen. */
export function MapView({
  locale,
  start,
  cuisine,
  listHref,
  problems,
}: {
  locale: Locale;
  start: Start;
  cuisine: string | null;
  listHref: string;
  problems: Record<LocateProblem, string>;
}) {
  const t = strings[locale];
  const w = webStrings[locale];
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState<Note>('loading');
  const [seen, setSeen] = useState<VenueSummary[]>([]);
  const [picked, setPicked] = useState<VenueSummary | null>(null);
  const [problem, setProblem] = useState<LocateProblem | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    let gone = false;
    let request: AbortController | null = null;
    const markers = new Map<string, Marker>();
    setPicked(null);
    setSeen([]);

    void (async () => {
      const opened = await openMap(box.current!, { locale, start, onFail: () => setFailed(true) });
      if (!opened) return;
      const { lib, map: m } = opened;
      if (gone) return m.remove();
      map.current = m;

      const load = async () => {
        const b = m.getBounds();
        const bbox = bboxParam({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() });
        request?.abort();
        if (!bbox) return setNote('tooLarge');
        request = new AbortController();
        try {
          const q = new URLSearchParams({ bbox, ...(cuisine ? { cuisine } : {}) });
          const res = await fetch(`/api/map-venues?${q}`, { signal: request.signal });
          if (!res.ok) throw new Error(String(res.status));
          const { items, more } = (await res.json()) as { items: VenueSummary[]; more: boolean };
          show(items);
          setSeen(items);
          setNote(more ? 'zoomIn' : items.length ? null : 'none');
        } catch (err) {
          if ((err as Error).name !== 'AbortError') setNote('network');
        }
      };

      const show = (items: VenueSummary[]) => {
        const now = new Set(items.map((v) => v.id));
        for (const [id, marker] of markers) {
          if (!now.has(id)) {
            marker.remove();
            markers.delete(id);
          }
        }
        for (const v of items) {
          if (markers.has(v.id)) continue;
          const el = pinFor(v, locale);
          el.dataset.pin = v.id;
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            press(box.current, el);
            setPicked(v);
          });
          markers.set(v.id, new lib.Marker({ element: el }).setLngLat([v.location.lng, v.location.lat]).addTo(m));
        }
      };

      m.on('click', () => {
        press(box.current, null);
        setPicked(null);
      });
      m.on('moveend', () => void load());
      void load();
    })();

    return () => {
      gone = true;
      request?.abort();
      map.current?.remove();
      map.current = null;
    };
    // `strings[locale]` rather than the `t` prop: a prop from the server is a new object on every refresh.
  }, [cuisine, locale, start.lat, start.lng, start.zoom]);

  const locateMe = async () => {
    setLocating(true);
    setProblem(null);
    const at = await locate({ precise: false });
    setLocating(false);
    if ('problem' in at) return setProblem(at.problem);
    map.current?.flyTo({ center: [at.lng, at.lat], zoom: 15 });
  };

  if (failed) {
    return (
      <div className="map-failed">
        <p>{w.map.failed}</p>
        <a className="btn" href={listHref}>
          {w.map.asList}
        </a>
      </div>
    );
  }
  const notes: Record<NonNullable<Note>, string> = {
    loading: t.map.loading,
    tooLarge: t.map.tooLarge,
    none: t.map.none,
    zoomIn: fill(t.map.zoomIn, { count: 200 }),
    network: t.errors.network,
  };
  const i18n = { locale, t, w, to: (p: string) => href(locale, p) };
  const light = (id: string, on: boolean) => box.current?.querySelector(`[data-pin="${id}"]`)?.classList.toggle('lit', on);
  return (
    <div className="map-area">
      <ul className="map-list" aria-label={w.map.listed}>
        {seen.slice(0, LISTED).map((v) => (
          <li key={v.id} onMouseEnter={() => light(v.id, true)} onMouseLeave={() => light(v.id, false)}>
            <VenueCard venue={v} i18n={i18n} heading="h2" />
          </li>
        ))}
      </ul>
      <div className="map-box">
        <div ref={box} className="canvas" role="region" aria-label={w.map.label} />
        <button className="chip map-locate" onClick={locateMe} disabled={locating}>
          <LocateFixed size={18} aria-hidden /> {locating ? t.near.locating : w.map.locate}
        </button>
        {problem || note ? (
          <p className="map-note" role="status">
            {problem ? problems[problem] : notes[note!]}
          </p>
        ) : null}
        {picked ? (
          <div className="map-picked">
            <VenueCard venue={picked} i18n={i18n} heading="h2" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
