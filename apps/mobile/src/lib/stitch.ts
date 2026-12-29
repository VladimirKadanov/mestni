// Copied unchanged from apps/web/src/lib/stitch.ts, so a venue has the same pattern on the site and here.
/**
 * An embroidery motif for every venue: most have no photo yet, so each gets
 * its own stitches instead of an empty box. Plain data (no React), drawn by
 * lib/stitchPng.ts (one small image). The same id always gives the same motif.
 *
 * Built the way shevitsa is counted: rings of a diamond around a centre,
 * mirrored eight ways, each ring one of a few traditional fillings.
 */

export const GROUNDS = ['paprika', 'pine', 'sand', 'tint'] as const;
export type Ground = (typeof GROUNDS)[number];

export interface Motif {
  /** The cloth's color. */
  ground: Ground;
  /** SIZE rows of SIZE cells: 0 is bare cloth, 1 the main thread, 2 the accent. */
  cells: (0 | 1 | 2)[][];
}

/** FNV-1a, then xorshift: small, and the same everywhere. */
function random(seed: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  let s = h >>> 0 || 1;
  // The first few numbers of close seeds are close: skip them.
  const next = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 0x1_0000_0000;
  };
  for (let i = 0; i < 4; i++) next();
  return next;
}

/** Whether a ring is stitched at `b`, the distance from the nearest axis (0: on it). */
const FILLINGS: readonly ((b: number, d: number) => boolean)[] = [
  () => true,
  (b) => b % 2 === 0,
  (b) => b !== 1,
  (b) => b <= 1,
  (b, d) => b >= Math.floor(d / 2) - 1,
  (b, d) => b === 0 || b === Math.floor(d / 2),
];

const HALF = 7;
export const SIZE = HALF * 2 + 1;

export function motif(seed: string): Motif {
  const next = random(seed);
  const pick = (n: number) => Math.floor(next() * n);
  const ground = GROUNDS[pick(GROUNDS.length)]!;

  // Ring by ring outward: a filled ring, then usually a gap, so the shape stays readable.
  const rings: { fill: (b: number, d: number) => boolean; accent: boolean }[] = [];
  let gap = false;
  for (let d = 0; d <= HALF; d++) {
    const solid: boolean = d === HALF || !gap;
    rings.push({ fill: solid ? FILLINGS[pick(FILLINGS.length)]! : () => false, accent: next() < 0.3 });
    gap = solid ? next() < 0.55 : false;
  }
  rings[0] = { fill: () => true, accent: true };
  // The corners outside the diamond: a small motif of their own, so rows of them read as one cloth.
  const corner = pick(4);
  const cornerAccent = next() < 0.5;

  const cells = Array.from({ length: SIZE }, (_r, row) =>
    Array.from({ length: SIZE }, (_c, col): 0 | 1 | 2 => {
      const x = Math.abs(col - HALF);
      const y = Math.abs(row - HALF);
      const b = Math.min(x, y);
      const d = x + y;
      if (d <= HALF) return rings[d]!.fill(b, d) ? (rings[d]!.accent ? 2 : 1) : 0;
      const out = 2 * HALF - d; // 0 in the very corner
      const on = [out <= 1, out === 2 || out === 0, out <= 3 && x + y - 2 * b <= 1, out === 3 || out === 0][corner]!;
      return on ? (cornerAccent ? 2 : 1) : 0;
    }),
  );
  return { ground, cells };
}
