import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { palette, radius } from '@mestni/ui/src/theme/tokens';
import type { VenueDetail } from '@/lib/types';
import { isStripeUrl, money, tidyInvoice, validateInvoice } from '~/lib/billing';
import { bboxParam, mapStart } from '~/lib/geo';
import { hoursLines } from '~/lib/hours';
import { venueJsonLd } from '~/lib/jsonld';
import { photoSrc } from '~/lib/photos';
import { effectiveSort, readSearch, sortsFor } from '~/lib/search';
import { webStrings } from '~/lib/strings';

describe('opening hours', () => {
  it('puts the days in Bulgarian and English', () => {
    expect(hoursLines('Mo-Fr 11:00-23:00; Sa,Su 12:00-23:00', 'bg')).toEqual(['пн–пт 11:00–23:00', 'сб, нд 12:00–23:00']);
    expect(hoursLines('Mo-Fr 11:00-23:00; PH off', 'en')).toEqual(['Mon–Fri 11:00–23:00', 'holidays closed']);
    expect(hoursLines('24/7', 'bg')).toEqual(['Денонощно']);
  });
  it('leaves what it does not know as written', () => {
    expect(hoursLines('Mo-Su 10:00+ "по заявка"', 'bg')).toEqual(['пн–нд 10:00+ "по заявка"']);
    expect(hoursLines('sunrise-sunset', 'bg')).toEqual(['sunrise–sunset']);
  });
});

describe('search address', () => {
  it('reads what makes sense and drops the rest', () => {
    expect(readSearch({ q: ' супа ', cuisine: 'bulgarian', sort: 'top' })).toEqual({ q: 'супа', cuisine: 'bulgarian', sort: 'top' });
    expect(readSearch({ sort: 'drop table', lat: '42.7' })).toEqual({});
    expect(readSearch({ lat: '142', lng: '23' })).toEqual({});
    expect(readSearch({ lat: '42.7', lng: '23.3', radius: '7' }).near).toEqual({ lat: 42.7, lng: 23.3, radiusM: 3000 });
  });
  it('offers a sort only when it can work', () => {
    expect(readSearch({ sort: 'distance' }).sort).toBeUndefined();
    expect(readSearch({ sort: 'relevance' }).sort).toBeUndefined();
    expect(sortsFor({})).toEqual(['top', 'reviews', 'newest']);
    expect(effectiveSort({})).toBe('top');
    expect(effectiveSort({ q: 'a' })).toBe('relevance');
    expect(effectiveSort({ near: { lat: 1, lng: 1, radiusM: 1000 } })).toBe('distance');
  });
});

describe('map', () => {
  const sofia = { lat: 42.697, lng: 23.322 };
  it('opens on the city unless the address names a place', () => {
    expect(mapStart(undefined, undefined, undefined, sofia)).toEqual({ ...sofia, zoom: 13 });
    expect(mapStart('42.6', '23.3', '17', sofia)).toEqual({ lat: 42.6, lng: 23.3, zoom: 17 });
    expect(mapStart('42.6', '23.3', '99', sofia).zoom).toBe(15);
    expect(mapStart('abc', '23.3', undefined, sofia)).toEqual({ ...sofia, zoom: 13 });
  });
  it('asks only for boxes the API takes', () => {
    expect(bboxParam({ west: 23.28, south: 42.67, east: 23.36, north: 42.71 })).toBe('23.28000,42.67000,23.36000,42.71000');
    expect(bboxParam({ west: 10, south: 42, east: 23, north: 43 })).toBeNull();
    expect(bboxParam({ west: 23, south: 42, east: 23, north: 43 })).toBeNull();
  });
});

describe('photos', () => {
  it('serves API photos from this site', () => {
    const id = '3f0c1f1e-0000-4000-8000-000000000001';
    expect(photoSrc(`/v1/photos/${id}/thumb`)).toBe(`/photos/${id}/thumb`);
    expect(photoSrc(`https://api.example/v1/photos/${id}/large`)).toBe(`/photos/${id}/large`);
  });
});

describe('structured data', () => {
  const venue = {
    id: 'x', name: 'Механа </script><script>alert(1)</script>', nameLatin: null, address: null, cuisines: [], phone: null, priceLevel: 2,
    menuUrl: null, coverPhoto: null, location: { lat: 1, lng: 2 }, score: { value: null, reviewCount: 2 },
  } as unknown as VenueDetail;
  it('cannot end the script tag', () => {
    expect(venueJsonLd(venue, 'u', 's', 'София')).not.toContain('<');
  });
  it('has a rating only once the score is shown', () => {
    expect(venueJsonLd(venue, 'u', 's', 'София')).not.toContain('aggregateRating');
    const scored = { ...venue, score: { value: 4.306, reviewCount: 5 } };
    expect(JSON.parse(venueJsonLd(scored, 'u', 's', 'София')).aggregateRating).toMatchObject({ ratingValue: '4.31', reviewCount: 5 });
  });
});

describe('design tokens', () => {
  const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');
  const value = (name: string) => new RegExp(`--${name}: ([^;]+);`).exec(css)?.[1];
  it('match packages/ui', () => {
    for (const [name, hex] of Object.entries(palette)) {
      expect(value(name.replace(/([A-Z])/g, '-$1').toLowerCase()), name).toBe(hex);
    }
    expect(value('r-sm')).toBe(`${radius.sm}px`);
    expect(value('r-control')).toBe(`${radius.control}px`);
    expect(value('r-card')).toBe(`${radius.card}px`);
  });
});

describe('words', () => {
  const holes = (o: unknown): unknown =>
    typeof o === 'string' ? [...o.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort() : Object.fromEntries(Object.entries(o as object).map(([k, v]) => [k, holes(v)]));
  it('have the same placeholders in both languages', () => {
    expect(holes(webStrings.en)).toEqual(holes(webStrings.bg));
  });
});

describe('paid plan', () => {
  const ok = { companyName: 'Механа ООД', eik: '123456789', vatNumber: '', address: 'София, ул. Шипка 1', email: 'a@b.bg' };
  it('checks the invoice details', () => {
    expect(validateInvoice(ok)).toEqual([]);
    expect(validateInvoice(tidyInvoice({ ...ok, eik: '123 456 789', vatNumber: 'bg 123456789' }))).toEqual([]);
    expect(validateInvoice({ companyName: '', eik: '12345', vatNumber: '123', address: '', email: 'a' })).toEqual([
      'companyName',
      'eik',
      'vatNumber',
      'address',
      'email',
    ]);
  });
  it('writes prices without empty cents', () => {
    expect(money(2900, 'EUR', 'en')).toBe('€29');
    expect(money(2950, 'EUR', 'bg').replace(/\s/g, ' ')).toBe('29,50 €');
  });
  it('sends people only to Stripe', () => {
    expect(isStripeUrl('https://checkout.stripe.com/c/pay/cs_test')).toBe(true);
    for (const bad of ['http://checkout.stripe.com/', 'https://checkout.stripe.com.evil.example/', 'javascript:alert(1)', '']) expect(isStripeUrl(bad)).toBe(false);
  });
});
