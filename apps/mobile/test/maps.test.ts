import { describe, expect, it } from 'vitest';
import { palette } from '@mestni/ui/src/theme/tokens';
import { canShowMap, mapProviderFor, mapsUrl, mapsWebUrl, markerLook } from '@/lib/maps';

describe('map provider', () => {
  it('uses Apple Maps on iPhone and Google Maps on Android', () => {
    expect(mapProviderFor('ios')).toBe('apple');
    expect(mapProviderFor('android')).toBe('google');
    expect(mapProviderFor('web')).toBeNull();
  });

  it('needs a Google key on Android, nothing on iPhone, and never maps on the web', () => {
    const none = { googleIos: false, googleAndroid: false };
    expect(canShowMap('ios', none)).toBe(true);
    expect(canShowMap('android', none)).toBe(false);
    expect(canShowMap('android', { googleIos: false, googleAndroid: true })).toBe(true);
    expect(canShowMap('web', { googleIos: true, googleAndroid: true })).toBe(false);
  });
});

describe('markerLook', () => {
  it('shows honey with two decimals for 4.00 and up', () => {
    const m = markerLook(4.314, 'bg');
    expect(m.band).toBe('top');
    expect(m.label).toBe('4,31');
    expect(m.background).toBe(palette.honey);
    expect(markerLook(4, 'en').label).toBe('4.00');
    expect(markerLook(4, 'en').band).toBe('top');
  });

  it('shows paprika from 3.50 and sand below', () => {
    expect(markerLook(3.5, 'en')).toMatchObject({ band: 'good', label: '3.50', background: palette.paprika, text: palette.white });
    expect(markerLook(3.49, 'en')).toMatchObject({ band: 'standard', label: '3.49', background: palette.sand });
  });

  it('gives hidden scores a neutral marker without a number', () => {
    const m = markerLook(null, 'bg');
    expect(m.band).toBe('unrated');
    expect(m.label).not.toMatch(/\d/);
    expect(m.background).toBe(palette.white);
  });
});

describe('mapsUrl', () => {
  const at = { lat: 42.6977, lng: 23.3219 };

  it('opens Apple Maps on iPhone', () => {
    expect(mapsUrl('ios', at, 'Щастливеца', 'show')).toBe(
      'https://maps.apple.com/?ll=42.6977,23.3219&q=%D0%A9%D0%B0%D1%81%D1%82%D0%BB%D0%B8%D0%B2%D0%B5%D1%86%D0%B0',
    );
    expect(mapsUrl('ios', at, 'A & B', 'directions')).toBe('https://maps.apple.com/?daddr=42.6977,23.3219&q=A%20%26%20B');
  });

  it('uses a geo: intent on Android and Google directions', () => {
    expect(mapsUrl('android', at, 'Bistro', 'show')).toBe('geo:42.6977,23.3219?q=42.6977,23.3219(Bistro)');
    expect(mapsUrl('android', at, 'Хаджидрагановите къщи (Hadjidraganov)', 'show')).toMatch(/\(%D0%A5.*%28Hadjidraganov%29\)$/);
    expect(mapsUrl('android', at, 'Bistro', 'directions')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=42.6977,23.3219',
    );
  });

  it('falls back to Google Maps on the web', () => {
    expect(mapsUrl('web', at, 'x', 'show')).toBe('https://www.google.com/maps/search/?api=1&query=42.6977,23.3219');
    expect(mapsWebUrl(at, 'directions')).toBe('https://www.google.com/maps/dir/?api=1&destination=42.6977,23.3219');
  });
});
