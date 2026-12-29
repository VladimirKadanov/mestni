import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Chip, space } from '@mestni/ui';

export interface ChipOption {
  value: string | null;
  label: string;
}

/** One-line, side-scrolling row of filter chips. */
export function ChipRow({
  options,
  selected,
  onSelect,
  label,
  before,
}: {
  options: ChipOption[];
  selected: string | null;
  onSelect: (value: string | null) => void;
  label: string;
  /** A chip of another kind before the choices, e.g. Near me. */
  before?: ReactNode;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.scroll}
      accessibilityLabel={label}
      keyboardShouldPersistTaps="handled"
    >
      {before}
      {options.map((o) => (
        <Chip key={o.value ?? '_all'} label={o.label} selected={o.value === selected} onPress={() => onSelect(o.value)} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Bleed to the screen edges so chips scroll under the side padding.
  scroll: { marginHorizontal: -space.md, flexGrow: 0 },
  row: { gap: space.xs, paddingHorizontal: space.md },
});
