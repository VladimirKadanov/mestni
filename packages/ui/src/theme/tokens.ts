/**
 * Mestni design tokens.
 *
 * Plain values only (no React Native imports), so the API, tests and any
 * future web surface can import them too. Every text/background pair used
 * by the components is checked for WCAG AA contrast in test/tokens.test.ts.
 */

/** Raw palette. Names follow the Bulgarian kitchen table the look is built on. */
export const palette = {
  paprika: '#B23A1E',
  paprikaDark: '#8E2C15',
  paprikaTint: '#FBE9E3',
  pine: '#2E5B4B',
  pineTint: '#E3EEE9',
  honey: '#E3A72F',
  ink: '#231C17',
  ink2: '#5E534B',
  ink3: '#7A6E65',
  linen: '#FAF5EE',
  sand: '#EFE6DA',
  stitch: '#E2D7C9',
  hairline: '#F1EAE0',
  dashed: '#C9BBAA',
  white: '#FFFFFF',
} as const;

/** Semantic colors. Components use these, never the raw palette. */
export const colors = {
  background: palette.linen,
  surface: palette.white,
  field: palette.sand,
  text: palette.ink,
  textSecondary: palette.ink2,
  /** Only on `background` or `surface`: fails AA on `field`. */
  textMuted: palette.ink3,
  textOnPrimary: palette.white,
  primary: palette.paprika,
  primaryPressed: palette.paprikaDark,
  primaryTint: palette.paprikaTint,
  trust: palette.pine,
  trustTint: palette.pineTint,
  border: palette.stitch,
  divider: palette.hairline,
  focus: palette.ink,
  error: palette.paprikaDark,
  ratingOn: palette.paprika,
  ratingOff: palette.stitch,
  chipSelected: palette.ink,
  chipSelectedText: palette.linen,
} as const;

/** 4 pt spacing scale. */
export const space = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  control: 14,
  card: 18,
  pill: 999,
} as const;

/** Minimum touch target (Apple HIG 44pt, Material 48dp: we use 44 and 52 for primary actions). */
export const touch = {
  min: 44,
  control: 52,
} as const;

/**
 * Font family names as registered by `useMestniFonts()`.
 * Custom fonts on Android do not synthesize weights, so each weight is its
 * own family and components never set `fontWeight` alongside these.
 */
export const fontFamily = {
  regular: 'SofiaSans_400Regular',
  medium: 'SofiaSans_500Medium',
  semibold: 'SofiaSans_600SemiBold',
  bold: 'SofiaSans_700Bold',
  extrabold: 'SofiaSans_800ExtraBold',
  displayBold: 'SofiaSansCondensed_700Bold',
  display: 'SofiaSansCondensed_800ExtraBold',
} as const;

export type TypeVariant =
  | 'display'
  | 'title'
  | 'heading'
  | 'body'
  | 'bodyStrong'
  | 'label'
  | 'caption'
  | 'overline'
  | 'button';

export interface TypeStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
  textTransform?: 'uppercase';
}

export const typography: Record<TypeVariant, TypeStyle> = {
  display: { fontFamily: fontFamily.display, fontSize: 34, lineHeight: 36 },
  title: { fontFamily: fontFamily.extrabold, fontSize: 28, lineHeight: 32 },
  heading: { fontFamily: fontFamily.bold, fontSize: 20, lineHeight: 25 },
  body: { fontFamily: fontFamily.regular, fontSize: 17, lineHeight: 25 },
  bodyStrong: { fontFamily: fontFamily.bold, fontSize: 17, lineHeight: 23 },
  label: { fontFamily: fontFamily.semibold, fontSize: 14, lineHeight: 18 },
  caption: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20 },
  overline: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  button: { fontFamily: fontFamily.bold, fontSize: 17, lineHeight: 22 },
};

export const shadow = {
  card: {
    shadowColor: palette.ink,
    shadowOpacity: 0.08,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
} as const;

/* ------------------------------------------------------------------ */
/* Score                                                               */
/* ------------------------------------------------------------------ */

export type ScoreBand = 'top' | 'good' | 'standard' | 'unrated';

/**
 * Band thresholds. `top` (honey) is kept rare on purpose so it means
 * something. `unrated` is for venues the server has not given a score yet
 * (too few reviews); the threshold for that lives on the server.
 */
export const scoreBands = {
  top: 4.0,
  good: 3.5,
} as const;

export function scoreBand(score: number | null | undefined): ScoreBand {
  if (score == null || Number.isNaN(score)) return 'unrated';
  if (score >= scoreBands.top) return 'top';
  if (score >= scoreBands.good) return 'good';
  return 'standard';
}

export const scoreColors: Record<ScoreBand, { background: string; text: string; border?: string }> = {
  top: { background: palette.honey, text: palette.ink },
  good: { background: palette.paprika, text: palette.white },
  standard: { background: palette.sand, text: palette.ink },
  unrated: { background: 'transparent', text: palette.ink2, border: palette.dashed },
};

/**
 * Two decimals, with the decimal separator of the language:
 * Bulgarian writes 4,31 and English 4.31. Unrated shows an em-dash
 * placeholder rather than a misleading number.
 */
export function formatScore(score: number | null | undefined, locale: string = 'bg'): string {
  if (score == null || Number.isNaN(score)) return '–.––'.replace('.', decimalSeparator(locale));
  const clamped = Math.min(5, Math.max(0, score));
  return clamped.toFixed(2).replace('.', decimalSeparator(locale));
}

function decimalSeparator(locale: string): string {
  return locale.toLowerCase().startsWith('bg') ? ',' : '.';
}

export const tokens = {
  palette,
  colors,
  space,
  radius,
  touch,
  fontFamily,
  typography,
  shadow,
  scoreBands,
  scoreColors,
} as const;

export type Tokens = typeof tokens;
