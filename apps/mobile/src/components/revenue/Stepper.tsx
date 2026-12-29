import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Chip, Text, colors, radius, space, touch } from '@mestni/ui';
import { CalendarSheet } from '@/components/CalendarSheet';
import { useI18n } from '@/i18n/I18nProvider';
import { longDate, shiftISODate } from '@/lib/format';
import { tapTick } from '@/lib/haptics';

/** A value between two buttons: number of people, hours, a date. */
export function Stepper({
  label,
  value,
  lessLabel,
  moreLabel,
  onLess,
  onMore,
  onPressValue,
  pressValueHint,
}: {
  label: string;
  value: string;
  /** Another way to choose, e.g. a calendar. */
  onPressValue?: () => void;
  pressValueHint?: string;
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
        {onPressValue ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={value}
            accessibilityHint={pressValueHint}
            onPress={onPressValue}
            style={({ pressed }) => [styles.pick, pressed && { backgroundColor: colors.border }]}
          >
            <Ionicons name="calendar-outline" size={18} color={colors.primary} />
            <Text variant="bodyStrong" style={styles.pickText} accessibilityLiveRegion="polite">
              {value}
            </Text>
          </Pressable>
        ) : (
          <Text variant="bodyStrong" style={styles.value} accessibilityLiveRegion="polite">
            {value}
          </Text>
        )}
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
      onPress={
        onPress &&
        (() => {
          tapTick();
          onPress();
        })
      }
      style={({ pressed }) => [styles.button, pressed && { backgroundColor: colors.border }, !onPress && { opacity: 0.35 }]}
    >
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}

/** A date with one-day steps, a calendar for the far ones, and optional shortcuts under it. */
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
  const [calendar, setCalendar] = useState(false);
  const before = shiftISODate(value, -1);
  const after = shiftISODate(value, 1);
  return (
    <View style={styles.block}>
      <Stepper
        label={label}
        value={longDate(value, t)}
        onPressValue={() => setCalendar(true)}
        pressValueHint={t.browse.pickDate}
        lessLabel={t.review.earlierDay}
        moreLabel={t.review.laterDay}
        onLess={min && before < min ? undefined : () => onChange(before)}
        onMore={max && after > max ? undefined : () => onChange(after)}
      />
      <CalendarSheet
        visible={calendar}
        title={label}
        value={value}
        min={min}
        max={max}
        onClose={() => setCalendar(false)}
        onPick={(iso) => {
          setCalendar(false);
          onChange(iso);
        }}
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
  pick: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    minHeight: touch.min,
    paddingHorizontal: space.xs,
    borderRadius: radius.control,
    backgroundColor: colors.field,
  },
  pickText: { flexShrink: 1, textAlign: 'center' },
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
