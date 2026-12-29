import { motif, type Ground, type Motif } from '~/lib/stitch';

/** All cells of one thread as unit squares. */
const squares = (m: Motif, thread: 1 | 2) => m.cells.flatMap((row, y) => row.map((c, x) => (c === thread ? `M${x} ${y}h1v1h-1z` : ''))).join('');

/**
 * An embroidered cover for whatever `seed` names (a venue, a city, a
 * cuisine). `band` repeats the motif to fill any shape; without it there is
 * one, in a square. Decoration only: the name is always next to it.
 */
export function Stitch({ seed, ground, band = false, className = '' }: { seed: string; ground?: Ground; band?: boolean; className?: string }) {
  const m = motif(seed);
  const threads = (
    <>
      <path className="t1" d={squares(m, 1)} />
      <path className="t2" d={squares(m, 2)} />
    </>
  );
  const cls = `stitch on-${ground ?? m.ground} ${className}`;
  if (!band) {
    return (
      <svg className={cls} viewBox="-1.5 -1.5 18 18" aria-hidden="true">
        {threads}
      </svg>
    );
  }
  const id = `stitch-${seed}`;
  return (
    <svg className={cls} viewBox="0 0 480 16" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <pattern id={id} x="232" y="0" width="16" height="16" patternUnits="userSpaceOnUse">
        <g transform="translate(.5 .5)">{threads}</g>
      </pattern>
      <rect width="480" height="16" fill={`url(#${id})`} />
    </svg>
  );
}
