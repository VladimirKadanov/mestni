/** The Mestni mark (same 7×7 stitches as ShevitsaMark in packages/ui). */
export const MARK_CELLS: readonly (readonly [x: number, y: number])[] = [
  [3, 0], [2, 1], [4, 1], [1, 2], [5, 2], [0, 3], [6, 3], [1, 4], [5, 4], [2, 5], [4, 5], [3, 6],
];

export function Mark({ size = 28, color = 'var(--paprika)' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 7 7" aria-hidden="true" shapeRendering="crispEdges">
      {MARK_CELLS.map(([x, y]) => (
        <rect key={`${x}${y}`} x={x} y={y} width="1" height="1" style={{ fill: color }} />
      ))}
      <rect x="3" y="3" width="1" height="1" style={{ fill: color === 'var(--paprika)' ? 'var(--pine)' : color }} />
    </svg>
  );
}
