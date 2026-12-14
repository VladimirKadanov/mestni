import { StyleSheet, View } from 'react-native';
import { Text, fontFamily } from '@mestni/ui';
import { markerLook } from '@/lib/maps';

/** The pin's face: the score in its band colour, or a plain dot when there is no score yet. */
export function ScoreMarkerFace({
  score,
  locale,
  selected = false,
}: {
  score: number | null;
  locale: string;
  selected?: boolean;
}) {
  const look = markerLook(score, locale);
  const unrated = look.band === 'unrated';
  return (
    <View style={styles.wrap} collapsable={false}>
      <View
        style={[
          styles.pill,
          unrated && styles.dot,
          { backgroundColor: look.background, borderColor: selected ? look.text : look.border },
          selected && styles.selected,
        ]}
      >
        <Text style={[styles.label, { color: look.text }, unrated && styles.dotLabel]} numberOfLines={1}>
          {look.label}
        </Text>
      </View>
      <View style={[styles.tail, { borderTopColor: selected ? look.text : look.border }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  pill: {
    minWidth: 44,
    height: 26,
    paddingHorizontal: 6,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { minWidth: 22, width: 22, height: 22, borderRadius: 11, paddingHorizontal: 0 },
  selected: { transform: [{ scale: 1.15 }] },
  label: { fontFamily: fontFamily.extrabold, fontSize: 14, lineHeight: 17, fontVariant: ['tabular-nums'] },
  dotLabel: { fontSize: 16, lineHeight: 18 },
  tail: {
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: -1,
  },
});
