import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Chip, Text, colors, radius, space, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { longDate, shiftISODate } from '@/lib/format';

/** A value between two buttons: number of people, hours, a date. */
export function Stepper({
  label,
  value,
  lessLabel,
  moreLabel,
  onLess,
  onMore,
}: {
  label: string;
  value: string;
  lessLabel: string;
  moreLabel: string;
  /** Leave out at the end of the range: the button is then disabled. */
  onLess?: () => void;
  onMore?: () => void;
}) {
  return (
    <View style={styles.block}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      <View style={styles.row}>
        <StepButton icon="remove" label={`${label}: ${lessLabel}`} onPress={onLess} />
        <Text variant="bodyStrong" style={styles.value} accessibilityLiveRegion="polite">
          {value}
        </Text>
        <StepButton icon="add" label={`${label}: ${moreLabel}`} onPress={onMore} />
      </View>
    </View>
  );
}

function StepButton({ icon, label, onPress }: { icon: 'add' | 'remove'; label: string; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && { backgroundColor: colors.border }, !onPress && { opacity: 0.35 }]}
    >
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}

/** A date with one-day steps, and optional shortcuts under it. */
export function DateStepper({
  label,
  value,
  min,
  max,
  onChange,
  shortcuts = [],
}: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (iso: string) => void;
  shortcuts?: { label: string; value: string }[];
}) {
  const { t } = useI18n();
  const before = shiftISODate(value, -1);
  const after = shiftISODate(value, 1);
  return (
    <View style={styles.block}>
      <Stepper
        label={label}
        value={longDate(value, t)}
        lessLabel={t.review.earlierDay}
        moreLabel={t.review.laterDay}
        onLess={min && before < min ? undefined : () => onChange(before)}
        onMore={max && after > max ? undefined : () => onChange(after)}
      />
      {shortcuts.length ? (
        <View style={styles.chips}>
          {shortcuts.map((s) => (
            <Chip key={s.label} label={s.label} selected={s.value === value} onPress={() => onChange(s.value)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  value: { flex: 1, textAlign: 'center' },
  button: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.field,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
