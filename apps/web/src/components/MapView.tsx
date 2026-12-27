'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import type { ExpressionSpecification, Map as LibreMap, Marker } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { formatScore, scoreBand } from '@mestni/ui/src/theme/tokens';
import { strings, type Locale } from '@/i18n/strings';
import { fill } from '@/i18n/translate';
import { scoreLabel, venueName } from '@/lib/format';
import type { VenueSummary } from '@/lib/types';
import { bboxParam, type Start } from '~/lib/geo';
import { locate, type LocateProblem } from '~/lib/locate';
import { href } from '~/lib/routes';
import { webStrings } from '~/lib/strings';
import { VenueCard } from './VenueCard';

/** Free map tiles from OpenStreetMap data, no key and no cookies: https://openfreemap.org */
const STYLE = 'https://tiles.openfreemap.org/styles/positron';

type Note = 'loading' | 'tooLarge' | 'none' | 'zoomIn' | 'network' | null;

/** The venues of the visible area as score markers; pressing one shows its card. */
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
  const [picked, setPicked] = useState<VenueSummary | null>(null);
  const [problem, setProblem] = useState<LocateProblem | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    let gone = false;
    let request: AbortController | null = null;
    const markers = new Map<string, Marker>();

    void (async () => {
      const lib = await import('maplibre-gl');
      if (gone || !box.current) return;
      // The library looks for its worker next to its own file, which the bundler has moved.
      lib.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);
      let m: LibreMap;
      try {
        m = new lib.Map({
          container: box.current,
          style: STYLE,
          center: [start.lng, start.lat],
          zoom: start.zoom,
          attributionControl: {
            compact: false,
            customAttribution:
              '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
          },
          dragRotate: false,
          pitchWithRotate: false,
        });
      } catch {
        // No WebGL in this browser.
        setFailed(true);
        return;
      }
      map.current = m;
      m.touchZoomRotate.disableRotation();
      m.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');

      let styled = false;
      m.on('style.load', () => {
        styled = true;
        // Street and place names as written in Bulgaria, or in Latin letters in English.
        const name: ExpressionSpecification = locale === 'bg' ? ['coalesce', ['get', 'name:bg'], ['get', 'name']] : ['coalesce', ['get', 'name:latin'], ['get', 'name']];
        for (const layer of m.getStyle().layers) {
          if (layer.type === 'symbol' && JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name')) {
            m.setLayoutProperty(layer.id, 'text-field', name);
          }
        }
      });
      m.on('error', () => {
        if (!styled) setFailed(true);
      });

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
          const el = document.createElement('button');
          el.type = 'button';
          el.className = `pin ${scoreBand(v.score.value)}`;
          el.textContent = v.score.value == null ? '' : formatScore(v.score.value, locale);
          el.setAttribute('aria-label', `${venueName(v, locale)}. ${scoreLabel(v.score, strings[locale], locale)}`);
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            for (const other of box.current?.querySelectorAll('.pin[aria-pressed]') ?? []) other.removeAttribute('aria-pressed');
            el.setAttribute('aria-pressed', 'true');
            setPicked(v);
          });
          markers.set(v.id, new lib.Marker({ element: el }).setLngLat([v.location.lng, v.location.lat]).addTo(m));
        }
      };

      m.on('click', () => setPicked(null));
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
      <div className="wrap stack" style={{ paddingBlock: 24 }}>
        <p>{w.map.failed}</p>
        <p>
          <a className="btn" href={listHref}>
            {w.map.asList}
          </a>
        </p>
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
  return (
    <div className="map-box">
      <div ref={box} className="canvas" role="region" aria-label={w.map.label} />
      <button className="chip map-locate" onClick={locateMe} disabled={locating}>
        {locating ? t.near.locating : w.map.locate}
      </button>
      {problem || note ? (
        <p className="map-note" role="status">
          {problem ? problems[problem] : notes[note!]}
        </p>
      ) : null}
      {picked ? (
        <div className="map-picked">
          <VenueCard venue={picked} i18n={{ locale, t, w, to: (p) => href(locale, p) }} />
        </div>
      ) : null}
    </div>
  );
}
