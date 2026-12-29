import type { ExpressionSpecification, Map as LibreMap } from 'maplibre-gl';
import { formatScore, scoreBand } from '@mestni/ui/src/theme/tokens';
import { strings, type Locale } from '@/i18n/strings';
import { scoreLabel, venueName } from '@/lib/format';
import type { VenueSummary } from '@/lib/types';
import type { Start } from './geo';

/** Free map tiles from OpenStreetMap data, no key and no cookies: https://openfreemap.org */
const STYLE = 'https://tiles.openfreemap.org/styles/positron';

export type MapLib = typeof import('maplibre-gl');

/** Loads the map library and draws an empty map. Null when the browser can't (no WebGL). */
export async function openMap(
  el: HTMLElement,
  { locale, start, still = false, onFail }: { locale: Locale; start: Start; /** A picture that can't be moved. */ still?: boolean; onFail: () => void },
): Promise<{ lib: MapLib; map: LibreMap } | null> {
  const lib = await import('maplibre-gl');
  // The page may have moved on while the library was loading.
  if (!el.isConnected) return null;
  // The library looks for its worker next to its own file, which the bundler has moved.
  lib.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);
  let map: LibreMap;
  try {
    map = new lib.Map({
      container: el,
      style: STYLE,
      center: [start.lng, start.lat],
      zoom: start.zoom,
      attributionControl: {
        compact: still,
        customAttribution:
          '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
      },
      dragRotate: false,
      pitchWithRotate: false,
      interactive: !still,
    });
  } catch {
    onFail();
    return null;
  }
  if (!still) {
    map.touchZoomRotate.disableRotation();
    map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
  }
  let styled = false;
  map.on('style.load', () => {
    styled = true;
    // Street and place names as written in Bulgaria, or in Latin letters in English.
    const name: ExpressionSpecification = locale === 'bg' ? ['coalesce', ['get', 'name:bg'], ['get', 'name']] : ['coalesce', ['get', 'name:latin'], ['get', 'name']];
    for (const layer of map.getStyle().layers) {
      if (layer.type === 'symbol' && JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name')) {
        map.setLayoutProperty(layer.id, 'text-field', name);
      }
    }
  });
  map.on('error', () => {
    if (!styled) onFail();
  });
  return { lib, map };
}

/** A venue's score as a map marker. */
export function pinFor(v: VenueSummary, locale: Locale, tag: 'button' | 'span' = 'button'): HTMLElement {
  const el = document.createElement(tag);
  if (el instanceof HTMLButtonElement) el.type = 'button';
  el.className = `pin ${scoreBand(v.score.value)}`;
  el.textContent = v.score.value == null ? '' : formatScore(v.score.value, locale);
  el.setAttribute('aria-label', `${venueName(v, locale)}. ${scoreLabel(v.score, strings[locale], locale)}`);
  return el;
}

export function press(root: HTMLElement | null, pin: HTMLElement | null): void {
  for (const other of root?.querySelectorAll('.pin[aria-pressed]') ?? []) other.removeAttribute('aria-pressed');
  pin?.setAttribute('aria-pressed', 'true');
}
