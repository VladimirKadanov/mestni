import { Pressable, StyleSheet } from 'react-native';
import { colors, fontFamily, radius, space } from '../theme/tokens';
import { Text } from './Text';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** Something before the label, e.g. an icon. */
  leading?: React.ReactNode;
}

/** Filter chip, e.g. the city filter on discovery. */
export function Chip({ label, selected = false, onPress, leading }: ChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: selected ? colors.chipSelected : pressed ? colors.border : colors.field },
      ]}
    >
      {leading}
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
    // Not a fixed height: the text grows with the phone's text size.
    minHeight: 36,
    paddingVertical: 6,
    paddingHorizontal: space.sm + 2,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});

