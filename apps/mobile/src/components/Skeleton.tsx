import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';

/** Venue rows still on their way: the list's shape, gently pulsing (still when motion is reduced). */
export function VenueListSkeleton({ rows = 5 }: { rows?: number }) {
  const { t } = useI18n();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence(
        [0.55, 1].map((toValue) =>
          Animated.timing(opacity, { toValue, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
        ),
      ),
    );
    let gone = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => true)
      .then((still) => {
        if (!still && !gone) pulse.start();
      });
    return () => {
      gone = true;
      pulse.stop();
    };
  }, [opacity]);

  return (
    <Animated.View style={[styles.list, { opacity }]} accessible accessibilityLabel={t.common.loading}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.card}>
          <View style={styles.thumb} />
          <View style={styles.text}>
            <View style={[styles.line, { width: `${70 - (i % 3) * 12}%`, height: 16 }]} />
            <View style={[styles.line, { width: '45%' }]} />
            <View style={[styles.line, { width: '32%' }]} />
          </View>
          <View style={styles.score} />
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    padding: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
  },
  thumb: { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: colors.field },
  text: { flex: 1, gap: space.xs },
  line: { height: 12, borderRadius: 6, backgroundColor: colors.field },
  score: { width: 58, height: 39, borderRadius: 12, backgroundColor: colors.field },
});
