import { StyleSheet, View, type ViewProps } from 'react-native';
import { colors, radius, shadow, space } from '../theme/tokens';

/** White surface on the linen background. */
export function Card({ style, ...rest }: ViewProps) {
  return <View {...rest} style={[styles.card, style]} />;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.md, ...shadow.card },
});
