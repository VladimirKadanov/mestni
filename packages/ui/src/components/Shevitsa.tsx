import { View } from 'react-native';
import { colors, palette } from '../theme/tokens';

/** The 7×7 stitch grid of the mark: 1 = paprika, 2 = pine centre. */
const MARK: readonly (readonly number[])[] = [
  [0, 0, 0, 1, 0, 0, 0],
  [0, 0, 1, 0, 1, 0, 0],
  [0, 1, 0, 0, 0, 1, 0],
  [1, 0, 0, 2, 0, 0, 1],
  [0, 1, 0, 0, 0, 1, 0],
  [0, 0, 1, 0, 1, 0, 0],
  [0, 0, 0, 1, 0, 0, 0],
];

export interface ShevitsaMarkProps {
  /** Width and height in points. Use a multiple of 7 for crisp stitches. */
  size?: number;
  color?: string;
  centre?: string;
}

/**
 * The Mestni mark: one shevitsa (Bulgarian embroidery) diamond, which also
 * reads as a map pin. Built from Views, so no SVG dependency is needed.
 */
export function ShevitsaMark({ size = 28, color = colors.primary, centre = colors.trust }: ShevitsaMarkProps) {
  const cell = size / 7;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      {MARK.map((row, y) => (
        <View key={y} style={{ flexDirection: 'row' }}>
          {row.map((v, x) => (
            <View
              key={x}
              style={{
                width: cell,
                height: cell,
                backgroundColor: v === 1 ? color : v === 2 ? centre : 'transparent',
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

export interface ShevitsaDividerProps {
  /** Number of stitch motifs. */
  count?: number;
  /** Size of one stitch in points. */
  stitch?: number;
  color?: string;
}

/** A row of small stitch chevrons. Use once per screen at most. */
export function ShevitsaDivider({ count = 5, stitch = 6, color = palette.paprika }: ShevitsaDividerProps) {
  const cells = (top: boolean) =>
    Array.from({ length: count }).flatMap((_, i) => [
      <View key={`${i}a`} style={{ width: stitch, height: stitch, backgroundColor: top ? 'transparent' : color }} />,
      <View key={`${i}b`} style={{ width: stitch, height: stitch, backgroundColor: top ? color : 'transparent' }} />,
      <View key={`${i}c`} style={{ width: stitch, height: stitch, backgroundColor: top ? 'transparent' : color }} />,
      <View key={`${i}d`} style={{ width: stitch * 2, height: stitch }} />,
    ]);
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={{ flexDirection: 'row' }}>{cells(true)}</View>
      <View style={{ flexDirection: 'row' }}>{cells(false)}</View>
    </View>
  );
}
