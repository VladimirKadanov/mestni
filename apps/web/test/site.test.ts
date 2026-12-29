import { describe, expect, it } from 'vitest';
import { cityOf, inCity } from '~/lib/city';
import { appleName, authorizeUrl, readStart, socialReturnUrl, type SocialStart } from '~/lib/social';
import { motif, SIZE } from '@/lib/stitch';

describe('embroidery', () => {
  it('is always the same for one place and differs between places', () => {
    expect(motif('d2e0fd6e')).toEqual(motif('d2e0fd6e'));
    const shapes = new Set(Array.from({ length: 200 }, (_, i) => JSON.stringify(motif(`venue-${i}`))));
    expect(shapes.size).toBeGreaterThan(190);
  });

  it('is mirrored both ways and never empty', () => {
    for (let i = 0; i < 100; i++) {
      const { cells } = motif(`v${i}`);
      expect(cells).toHaveLength(SIZE);
      expect(cells.map((r) => [...r].reverse())).toEqual(cells);
      expect([...cells].reverse()).toEqual(cells);
      expect(cells.flat().filter(Boolean).length).toBeGreaterThan(30);
    }
  });
});

describe('changing the city', () => {
  const slugs = ['sofia', 'varna'];
  it('stays on the same kind of page', () => {
    expect(inCity('/sofia/offers', '', 'varna', slugs)).toBe('/varna/offers');
    expect(inCity('/sofia/rankings/pizza', '', 'varna', slugs)).toBe('/varna/rankings');
    expect(inCity('/profile', '', 'varna', slugs)).toBe('/varna');
  });
  it('keeps the search but not the old place on the map', () => {
    expect(inCity('/search', 'q=риба&city=sofia&lat=42&lng=23&sort=distance&cursor=x', 'varna', slugs)).toBe(
      `/search?${new URLSearchParams({ q: 'риба', city: 'varna' })}`,
    );
  });
  it('reads the city from the address', () => {
    expect(cityOf('/varna/offers', null, slugs)).toBe('varna');
    expect(cityOf('/search', 'varna', slugs)).toBe('varna');
    expect(cityOf('/search', 'nowhere', slugs)).toBeNull();
    expect(cityOf('/venue/1', 'varna', slugs)).toBeNull();
  });
});

describe('sign-in with Google and Apple', () => {
  const start: SocialStart = { provider: 'google', state: 's1', nonce: 'n1', next: '/lists', locale: 'en' };
  const site = 'https://mestni.example';

  it('asks for an identity token by form post', () => {
    const g = new URL(authorizeUrl(start, 'web-id', site));
    expect(g.origin).toBe('https://accounts.google.com');
    expect(Object.fromEntries(g.searchParams)).toMatchObject({
      client_id: 'web-id',
      redirect_uri: `${site}/api/auth/google`,
      response_type: 'id_token',
      response_mode: 'form_post',
      scope: 'openid email',
      state: 's1',
      nonce: 'n1',
    });
    const a = new URL(authorizeUrl({ ...start, provider: 'apple' }, 'web-id', site));
    expect(a.origin).toBe('https://appleid.apple.com');
    expect(a.searchParams.get('response_type')).toBe('code id_token');
    expect(a.searchParams.get('redirect_uri')).toBe(socialReturnUrl(site, 'apple'));
    // Apple reads a plus sign as a plus sign.
    expect(a.search).not.toContain('+');
  });

  it('accepts only the cookie it wrote', () => {
    expect(readStart(JSON.stringify(start))).toEqual(start);
    for (const bad of [undefined, '', '{', 'null', '[]', JSON.stringify({ ...start, state: '' }), JSON.stringify({ ...start, provider: 'x' }), JSON.stringify({ ...start, locale: 'de' })]) {
      expect(readStart(bad)).toBeNull();
    }
  });

  it("reads Apple's one-time name", () => {
    expect(appleName('{"name":{"firstName":"Мария","lastName":"Иванова"},"email":"x"}')).toEqual({ givenName: 'Мария', familyName: 'Иванова' });
    expect(appleName('{"name":{"firstName":5}}')).toEqual({ givenName: undefined, familyName: undefined });
    for (const bad of [null, '', 'x', 'null', '{}']) expect(appleName(bad)).toBeNull();
  });
});
