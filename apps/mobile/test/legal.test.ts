import { describe, expect, it } from 'vitest';
import { legalUrl } from '@/lib/legal';

describe('legalUrl', () => {
  it('serves Bulgarian from the root and English under /en/', () => {
    expect(legalUrl('privacy', 'bg')).toBe('https://vladimirkadanov.github.io/mestni/privacy/');
    expect(legalUrl('terms', 'en')).toBe('https://vladimirkadanov.github.io/mestni/en/terms/');
  });
});
