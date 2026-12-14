import { describe, expect, it } from 'vitest';
import { cuisineChips } from '@/lib/cuisines';

const c = (slug: string, venueCount?: number) => ({ slug, nameBg: slug, nameEn: slug, ...(venueCount != null ? { venueCount } : {}) });

describe('cuisineChips', () => {
  it('hides empty cuisines and puts the biggest first', () => {
    const out = cuisineChips([c('asian', 3), c('bulgarian', 40), c('greek', 0), c('italian', 12)]);
    expect(out.map((x) => x.slug)).toEqual(['bulgarian', 'italian', 'asian']);
  });

  it('breaks ties by slug', () => {
    expect(cuisineChips([c('b', 2), c('a', 2)]).map((x) => x.slug)).toEqual(['a', 'b']);
  });

  it('keeps the selected cuisine even when it is empty', () => {
    expect(cuisineChips([c('greek', 0), c('bulgarian', 4)], 'greek').map((x) => x.slug)).toEqual(['bulgarian', 'greek']);
  });

  it('keeps everything in order when the server sent no counts', () => {
    expect(cuisineChips([c('b'), c('a')]).map((x) => x.slug)).toEqual(['b', 'a']);
  });
});
