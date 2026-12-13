import { describe, expect, it } from 'vitest';
import { colors, formatScore, palette, scoreBand, scoreColors } from '../src/theme/tokens';

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('scoreBand', () => {
  it('maps scores to bands at the 4.00 and 3.50 thresholds', () => {
    expect(scoreBand(4.31)).toBe('top');
    expect(scoreBand(4.0)).toBe('top');
    expect(scoreBand(3.99)).toBe('good');
    expect(scoreBand(3.5)).toBe('good');
    expect(scoreBand(3.49)).toBe('standard');
    expect(scoreBand(1)).toBe('standard');
  });

  it('treats missing scores as unrated', () => {
    expect(scoreBand(null)).toBe('unrated');
    expect(scoreBand(undefined)).toBe('unrated');
    expect(scoreBand(Number.NaN)).toBe('unrated');
  });
});

describe('formatScore', () => {
  it('uses a decimal comma in Bulgarian and a point in English', () => {
    expect(formatScore(4.3125, 'bg')).toBe('4,31');
    expect(formatScore(4.3125, 'bg-BG')).toBe('4,31');
    expect(formatScore(4.3125, 'en')).toBe('4.31');
  });

  it('always shows two decimals and clamps to 0–5', () => {
    expect(formatScore(4, 'en')).toBe('4.00');
    expect(formatScore(7, 'en')).toBe('5.00');
    expect(formatScore(-1, 'en')).toBe('0.00');
  });

  it('shows a placeholder when unrated', () => {
    expect(formatScore(null, 'bg')).toBe('–,––');
    expect(formatScore(null, 'en')).toBe('–.––');
  });
});

describe('contrast (WCAG AA, 4.5:1 for text)', () => {
  const pairs: [string, string, string][] = [
    ['text on background', colors.text, colors.background],
    ['text on field', colors.text, colors.field],
    ['secondary on background', colors.textSecondary, colors.background],
    ['secondary on surface', colors.textSecondary, colors.surface],
    ['secondary on field', colors.textSecondary, colors.field],
    ['muted on background', colors.textMuted, colors.background],
    ['muted on surface', colors.textMuted, colors.surface],
    ['white on primary', colors.textOnPrimary, colors.primary],
    ['white on primary pressed', colors.textOnPrimary, colors.primaryPressed],
    ['primary on background', colors.primary, colors.background],
    ['primary on field', colors.primary, colors.field],
    ['primary on tint', colors.primary, colors.primaryTint],
    ['trust on tint', colors.trust, colors.trustTint],
    ['chip selected', colors.chipSelectedText, colors.chipSelected],
    ['score top', scoreColors.top.text, scoreColors.top.background],
    ['score good', scoreColors.good.text, scoreColors.good.background],
    ['score standard', scoreColors.standard.text, scoreColors.standard.background],
    ['score unrated on background', scoreColors.unrated.text, palette.linen],
  ];

  it.each(pairs)('%s', (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('muted text fails on field, as documented', () => {
    expect(contrast(colors.textMuted, colors.field)).toBeLessThan(4.5);
  });
});
