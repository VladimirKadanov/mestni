import { Pressable, StyleSheet } from 'react-native';
import { colors, fontFamily, radius, space } from '../theme/tokens';
import { Text } from './Text';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
}

/** Filter chip, e.g. the city filter on discovery. */
export function Chip({ label, selected = false, onPress }: ChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={[styles.chip, { backgroundColor: selected ? colors.chipSelected : colors.field }]}
    >
      <Text
        variant="label"
        style={{
          fontSize: 15,
          fontFamily: selected ? fontFamily.bold : fontFamily.semibold,
          color: selected ? colors.chipSelectedText : colors.text,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 36,
    paddingHorizontal: space.sm + 2,
    borderRadius: radius.pill,
    justifyContent: 'center',
  },
});

