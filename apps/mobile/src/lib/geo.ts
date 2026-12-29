/**
 * Map and distance maths. Plain TypeScript (no React Native) so it is
 * unit-tested in Node.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

/** What a map reports when it stops moving (react-native-maps' Region shape). */
export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

/** The area the map shows, in the forms the API understands. */
export interface MapArea {
  center: LatLng;
  /** Circle around `center` that covers the visible rectangle, clamped to the API's limits. */
  radiusM: number;
  /** west, south, east, north, as the map shows it (not clamped). See `bboxParam`. */
  bbox: [number, number, number, number];
}

/** GET /v1/venues accepts radiusM from 100 to 50 000. */
export const MIN_RADIUS_M = 100;
export const MAX_RADIUS_M = 50_000;

/** Near me: 3 km by default, and the steps the person can widen it to. */
export const DEFAULT_NEAR_RADIUS_M = 3000;
export const NEAR_RADII_M = [1000, 3000, 5000, 10_000] as const;

/** Sofia's centre, used before the city list has loaded. */
export const SOFIA_CENTER: LatLng = { lat: 42.6977, lng: 23.3219 };

const EARTH_RADIUS_M = 6_371_008.8;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The city and its surroundings, not the next city: Plovdiv is 130 km from Sofia. */
const CITY_REACH_M = 30_000;

/** Whether someone at `at` is in (or just outside) the city around `center`. */
export function isAroundCity(at: LatLng, center: LatLng): boolean {
  return haversineM(at, center) <= CITY_REACH_M;
}

export function clampRadius(m: number): number {
  return Math.round(Math.min(MAX_RADIUS_M, Math.max(MIN_RADIUS_M, m)));
}

/** The visible map as centre + covering radius + bounding box. */
export function regionToArea(r: MapRegion): MapArea {
  const center = { lat: r.latitude, lng: r.longitude };
  const halfLat = Math.abs(r.latitudeDelta) / 2;
  const halfLng = Math.abs(r.longitudeDelta) / 2;
  const south = Math.max(-90, r.latitude - halfLat);
  const north = Math.min(90, r.latitude + halfLat);
  const west = r.longitude - halfLng;
  const east = r.longitude + halfLng;
  // The farthest visible point from the centre is a corner; the one nearer
  // the pole is closer, so measure to the one nearer the equator.
  const cornerLat = Math.abs(south) > Math.abs(north) ? north : south;
  const radiusM = clampRadius(haversineM(center, { lat: cornerLat, lng: east }));
  return { center, radiusM, bbox: [west, south, east, north] };
}

/** A region that shows a circle of `radiusM` around `center` (for the camera). */
export function regionForRadius(center: LatLng, radiusM: number): MapRegion {
  const latitudeDelta = ((radiusM * 2) / 111_320) * 1.1;
  const longitudeDelta = latitudeDelta / Math.max(0.1, Math.cos(rad(center.lat)));
  return { latitude: center.lat, longitude: center.lng, latitudeDelta, longitudeDelta };
}

/** The area of a circle around `center` (for lists that stand in for the map). */
export function areaAround(center: LatLng, radiusM: number): MapArea {
  const r = clampRadius(radiusM);
  const dLat = r / 111_320;
  const dLng = dLat / Math.max(0.1, Math.cos(rad(center.lat)));
  return { center, radiusM: r, bbox: [center.lng - dLng, center.lat - dLat, center.lng + dLng, center.lat + dLat] };
}

/**
 * Whether the map moved enough to fetch again: the centre moved more than a
 * fifth of the radius, or the zoom changed by more than a quarter. Small
 * nudges keep the markers that are already there.
 */
export function areaChanged(prev: MapArea | null, next: MapArea): boolean {
  if (!prev) return true;
  const moved = haversineM(prev.center, next.center);
  // Compare the box, not the radius: the radius stops at 50 km, the box doesn't.
  const zoom = bboxSpan(next.bbox) / Math.max(1e-9, bboxSpan(prev.bbox));
  return moved > prev.radiusM * 0.2 || zoom > 1.25 || zoom < 0.8;
}

function bboxSpan([west, south, east, north]: MapArea['bbox']): number {
  return Math.max(east - west, north - south);
}

/** GET /v1/venues accepts a bbox of at most 10 degrees each way. */
export const MAX_BBOX_SPAN_DEG = 10;

/**
 * The `bbox` query value (`west,south,east,north`) for the visible area, or
 * null when the API would refuse it: wider or taller than 10 degrees, or
 * across the antimeridian. The map then asks the person to zoom in instead
 * of calling the API.
 *
 * Coordinates are rounded outwards to 4 decimals (about 10 m), so the box
 * still covers the screen and small differences share a cache entry.
 */
export function bboxParam(bbox: MapArea['bbox']): string | null {
  const [w, s, e, n] = bbox;
  if (![w, s, e, n].every(Number.isFinite)) return null;
  if (w < -180 || e > 180) return null;
  const west = Math.floor(w * 10_000) / 10_000;
  const south = Math.max(-90, Math.floor(s * 10_000) / 10_000);
  const east = Math.ceil(e * 10_000) / 10_000;
  const north = Math.min(90, Math.ceil(n * 10_000) / 10_000);
  if (!(west < east && south < north)) return null;
  if (east - west > MAX_BBOX_SPAN_DEG || north - south > MAX_BBOX_SPAN_DEG) return null;
  return [west, south, east, north].map(fmtCoord).join(',');
}

/** Up to 4 decimals without float noise or trailing zeros ("23.28", not "23.280000000000001"). */
function fmtCoord(v: number): string {
  return String(Number(v.toFixed(4)));
}

/** Round coordinates for query keys and URLs: about 10 m, enough for a map query. */
export function roundCoord(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}
