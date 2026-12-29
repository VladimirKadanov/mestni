import { describe, expect, it } from 'vitest';
import { MAX_RECENT, addRecent, parseRecent } from '@/lib/recentSearches';

describe('recent searches', () => {
  it('puts the newest first, once', () => {
    expect(addRecent(['суши', 'пица'], ' Пица ')).toEqual(['Пица', 'суши']);
  });
  it('ignores single letters and keeps a few', () => {
    expect(addRecent(['суши'], 'п')).toEqual(['суши']);
    const many = ['aa', 'bb', 'cc', 'dd', 'ee', 'ff', 'gg'].reduce<string[]>(addRecent, []);
    expect(many).toHaveLength(MAX_RECENT);
    expect(many[0]).toBe('gg');
  });
  it('survives broken storage', () => {
    expect(parseRecent('{')).toEqual([]);
    expect(parseRecent('[1,"a"]')).toEqual(['a']);
    expect(parseRecent(null)).toEqual([]);
  });
});
