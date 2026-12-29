import { describe, expect, it } from 'vitest';
import { href, one, safeNext, splitLocale, withQuery } from '~/lib/routes';

describe('addresses', () => {
  it('keeps Bulgarian at the root and English under /en', () => {
    expect(href('bg', '/')).toBe('/');
    expect(href('bg', '/search')).toBe('/search');
    expect(href('en', '/')).toBe('/en');
    expect(href('en', '/search?q=a')).toBe('/en/search?q=a');
  });

  it('splits an address back, also the internal /bg form', () => {
    expect(splitLocale('/')).toEqual({ locale: 'bg', path: '/' });
    expect(splitLocale('/en')).toEqual({ locale: 'en', path: '/' });
    expect(splitLocale('/bg/venue/1')).toEqual({ locale: 'bg', path: '/venue/1' });
    expect(splitLocale('/english-pub')).toEqual({ locale: 'bg', path: '/english-pub' });
  });

  it('leaves out empty query values', () => {
    expect(withQuery('/search', { q: 'баница', city: '', cuisine: null, radius: 3000 })).toBe(
      '/search?q=%D0%B1%D0%B0%D0%BD%D0%B8%D1%86%D0%B0&radius=3000',
    );
    expect(withQuery('/search', {})).toBe('/search');
  });
});

describe('one', () => {
  it('takes the first value, trimmed and without control characters', () => {
    expect(one(['a', 'b'])).toBe('a');
    expect(one(' a\u0000b ')).toBe('a b');
    expect(one('\u0000')).toBeUndefined();
    expect(one(undefined)).toBeUndefined();
  });
});

describe('safeNext', () => {
  it('accepts paths on this site', () => {
    expect(safeNext('/venue/1/review')).toBe('/venue/1/review');
    expect(safeNext('/en/search?q=a#b')).toBe('/en/search?q=a#b');
  });

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '/\n/evil.example', '/.//evil.example', '/a/..//evil.example', 'javascript:alert(1)', '', null, undefined])(
    'refuses %j',
    (next) => {
      expect(safeNext(next)).toBe('/');
    },
  );
});
