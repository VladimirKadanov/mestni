import { StyleSheet, View } from 'react-native';
import { fontFamily, formatScore, radius, scoreBand, scoreColors } from '../theme/tokens';
import { Text } from './Text';

export type ScoreTileSize = 'sm' | 'md' | 'lg';

const sizes: Record<ScoreTileSize, { minWidth: number; padV: number; padH: number; font: number; radius: number }> = {
  sm: { minWidth: 58, padV: 8, padH: 10, font: 20, radius: 12 },
  md: { minWidth: 76, padV: 10, padH: 14, font: 28, radius: radius.control },
  lg: { minWidth: 84, padV: 10, padH: 14, font: 32, radius: radius.control },
};

export interface ScoreTileProps {
  /** Weighted venue score 0–5, or null when the venue has too few reviews. */
  score: number | null | undefined;
  size?: ScoreTileSize;
  /** 'bg' gives 4,31; 'en' gives 4.31. */
  locale?: string;
  /** Spoken label, e.g. "Оценка 4,31 от 5" / "Not enough reviews yet". */
  accessibilityLabel?: string;
}

/** The venue score: a number in a tile whose color shows its band. No stars. */
export function ScoreTile({ score, size = 'sm', locale = 'bg', accessibilityLabel }: ScoreTileProps) {
  const band = scoreBand(score);
  const c = scoreColors[band];
  const s = sizes[size];
  const unrated = band === 'unrated';
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? formatScore(score, locale)}
      style={[
        styles.tile,
        {
          minWidth: s.minWidth,
          paddingVertical: s.padV,
          paddingHorizontal: s.padH,
          borderRadius: s.radius,
          backgroundColor: c.background,
        },
        unrated && { borderWidth: 2, borderStyle: 'dashed', borderColor: c.border },
      ]}
    >
      <Text
        style={{
          fontFamily: unrated ? fontFamily.bold : fontFamily.extrabold,
          fontSize: unrated ? Math.round(s.font * 0.8) : s.font,
          lineHeight: Math.round(s.font * 1.15),
          color: c.text,
          fontVariant: ['tabular-nums'],
        }}
      >
        {formatScore(score, locale)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
});
