import { describe, expect, it } from 'vitest';
import {
  isAroundCity,
  MAX_RADIUS_M,
  MIN_RADIUS_M,
  SOFIA_CENTER,
  areaAround,
  areaChanged,
  bboxParam,
  clampRadius,
  haversineM,
  regionForRadius,
  regionToArea,
} from '@/lib/geo';

describe('haversineM', () => {
  it('is zero for the same point', () => {
    expect(haversineM(SOFIA_CENTER, SOFIA_CENTER)).toBe(0);
  });

  it('measures Sofia to Plovdiv as about 133 km', () => {
    const plovdiv = { lat: 42.1354, lng: 24.7453 };
    expect(haversineM(SOFIA_CENTER, plovdiv) / 1000).toBeGreaterThan(130);
    expect(haversineM(SOFIA_CENTER, plovdiv) / 1000).toBeLessThan(136);
  });

  it('gives about 111 km for one degree of latitude', () => {
    const d = haversineM({ lat: 42, lng: 23 }, { lat: 43, lng: 23 });
    expect(Math.round(d / 1000)).toBe(111);
  });
});

describe('regionToArea', () => {
  it('covers the visible rectangle with a circle to its corner', () => {
    // About 2.2 km tall and 1.6 km wide around central Sofia.
    const area = regionToArea({ latitude: 42.6977, longitude: 23.3219, latitudeDelta: 0.02, longitudeDelta: 0.02 });
    expect(area.center).toEqual(SOFIA_CENTER);
    const halfHeight = 0.01 * 111_195;
    const halfWidth = 0.01 * 111_195 * Math.cos((42.6977 * Math.PI) / 180);
    const corner = Math.hypot(halfHeight, halfWidth);
    expect(Math.abs(area.radiusM - corner)).toBeLessThan(15);
  });

  it('returns the bounding box as west, south, east, north', () => {
    const area = regionToArea({ latitude: 42.7, longitude: 23.3, latitudeDelta: 0.2, longitudeDelta: 0.4 });
    const [w, s, e, n] = area.bbox;
    expect(w).toBeCloseTo(23.1);
    expect(s).toBeCloseTo(42.6);
    expect(e).toBeCloseTo(23.5);
    expect(n).toBeCloseTo(42.8);
  });

  it('caps the radius at the API maximum when zoomed far out', () => {
    const area = regionToArea({ latitude: 42.7, longitude: 25, latitudeDelta: 4, longitudeDelta: 8 });
    expect(area.radiusM).toBe(MAX_RADIUS_M);
  });

  it('never asks for less than the API minimum', () => {
    const area = regionToArea({ latitude: 42.7, longitude: 23.3, latitudeDelta: 0.0001, longitudeDelta: 0.0001 });
    expect(area.radiusM).toBe(MIN_RADIUS_M);
  });

  it('round-trips with regionForRadius within the padding', () => {
    const area = regionToArea(regionForRadius(SOFIA_CENTER, 3000));
    // The region shows a 3 km circle with 10 % padding, so the corner is farther.
    expect(area.radiusM).toBeGreaterThan(3000 * Math.SQRT2);
    expect(area.radiusM).toBeLessThan(3000 * Math.SQRT2 * 1.2);
  });
});

it('isAroundCity: the suburbs count, the next city does not', () => {
  expect(isAroundCity({ lat: 42.62, lng: 23.4 }, SOFIA_CENTER)).toBe(true);
  expect(isAroundCity(SOFIA_CENTER, { lat: 42.1354, lng: 24.7453 })).toBe(false);
});

describe('clampRadius', () => {
  it('rounds and clamps to 100..50 000', () => {
    expect(clampRadius(12.3)).toBe(100);
    expect(clampRadius(2999.6)).toBe(3000);
    expect(clampRadius(80_000)).toBe(50_000);
  });
});

describe('areaChanged', () => {
  const base = regionToArea(regionForRadius(SOFIA_CENTER, 3000));

  it('always fetches the first time', () => {
    expect(areaChanged(null, base)).toBe(true);
  });

  it('ignores a small nudge', () => {
    const nudged = regionToArea(regionForRadius({ lat: SOFIA_CENTER.lat + 0.002, lng: SOFIA_CENTER.lng }, 3000));
    expect(areaChanged(base, nudged)).toBe(false);
  });

  it('fetches after a real pan or zoom', () => {
    const panned = regionToArea(regionForRadius({ lat: SOFIA_CENTER.lat + 0.03, lng: SOFIA_CENTER.lng }, 3000));
    const zoomedOut = regionToArea(regionForRadius(SOFIA_CENTER, 6000));
    const zoomedIn = regionToArea(regionForRadius(SOFIA_CENTER, 1500));
    expect(areaChanged(base, panned)).toBe(true);
    expect(areaChanged(base, zoomedOut)).toBe(true);
    expect(areaChanged(base, zoomedIn)).toBe(true);
  });
});

describe('areaAround', () => {
  it('builds a circle and the box around it', () => {
    const a = areaAround(SOFIA_CENTER, 3000);
    expect(a.radiusM).toBe(3000);
    const [w, s, e, n] = a.bbox;
    expect(haversineM({ lat: s, lng: SOFIA_CENTER.lng }, { lat: n, lng: SOFIA_CENTER.lng })).toBeCloseTo(6000, -2);
    expect(haversineM({ lat: SOFIA_CENTER.lat, lng: w }, { lat: SOFIA_CENTER.lat, lng: e })).toBeCloseTo(6000, -2);
  });
});

describe('areaChanged past the radius cap', () => {
  it('notices zooming out even when the radius is already at its maximum', () => {
    const wide = regionToArea({ latitude: 42.7, longitude: 25, latitudeDelta: 4, longitudeDelta: 8 });
    const wider = regionToArea({ latitude: 42.7, longitude: 25, latitudeDelta: 8, longitudeDelta: 16 });
    expect(wide.radiusM).toBe(wider.radiusM);
    expect(areaChanged(wide, wider)).toBe(true);
  });
});

describe('bboxParam', () => {
  it('formats west,south,east,north rounded outwards to 4 decimals', () => {
    expect(bboxParam([23.28004, 42.67009, 23.35991, 42.70991])).toBe('23.28,42.67,23.36,42.71');
  });

  it('keeps the box covering the visible area', () => {
    const box = [23.123456, 42.654321, 23.234567, 42.765432] as const;
    const [w, s, e, n] = bboxParam([...box])!.split(',').map(Number) as [number, number, number, number];
    expect(w).toBeLessThanOrEqual(box[0]);
    expect(s).toBeLessThanOrEqual(box[1]);
    expect(e).toBeGreaterThanOrEqual(box[2]);
    expect(n).toBeGreaterThanOrEqual(box[3]);
  });

  it('builds a valid box from a map region', () => {
    const area = regionToArea(regionForRadius(SOFIA_CENTER, 2000));
    const parts = bboxParam(area.bbox)!.split(',').map(Number);
    expect(parts).toHaveLength(4);
    expect(parts[0]!).toBeLessThan(parts[2]!);
    expect(parts[1]!).toBeLessThan(parts[3]!);
  });

  it('refuses boxes the API would reject: over 10 degrees, inverted or across the antimeridian', () => {
    expect(bboxParam([20, 40, 30.5, 45])).toBeNull();
    expect(bboxParam([20, 35, 25, 45.5])).toBeNull();
    expect(bboxParam([20, 40, 30, 45])).toBe('20,40,30,45');
    expect(bboxParam([25, 40, 20, 45])).toBeNull();
    expect(bboxParam([179, 40, 181, 45])).toBeNull();
    expect(bboxParam([Number.NaN, 40, 20, 45])).toBeNull();
  });

  it('clamps latitude to the poles', () => {
    expect(bboxParam([10, 85, 12, 95])).toBe('10,85,12,90');
  });
});
