import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, colors, radius, shadow, space } from '@mestni/ui';

/** A shortcut on Discover: three of them share a row. `selected` makes it a switch. */
export function Tile({
  icon,
  iconBackground,
  iconColor = colors.text,
  label,
  hint,
  selected,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  iconBackground: string;
  iconColor?: string;
  label: string;
  hint?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={selected == null ? 'button' : 'switch'}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={selected == null ? undefined : { checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, selected && styles.selected, pressed && { opacity: 0.75 }]}
    >
      <View style={[styles.icon, { backgroundColor: iconBackground }]}>
        <Ionicons name={icon} size={18} color={iconColor} />
      </View>
      <Text variant="label" style={[styles.label, selected && { color: colors.chipSelectedText }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingVertical: space.sm,
    paddingHorizontal: space.xxs,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  selected: { backgroundColor: colors.chipSelected },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  label: { textAlign: 'center' },
});
