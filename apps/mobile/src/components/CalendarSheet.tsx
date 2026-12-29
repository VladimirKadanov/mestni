import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, colors, space, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { monthOf, monthWeeks, shiftMonth } from '@/lib/calendar';
import { longDate } from '@/lib/format';
import { tapTick } from '@/lib/haptics';
import { BottomSheet } from './BottomSheet';

interface CalendarProps {
  value: string;
  min?: string;
  max?: string;
  onPick: (iso: string) => void;
}

/** A month at a time, for a date further than a few taps away. */
export function CalendarSheet({
  visible,
  title,
  onClose,
  ...calendar
}: CalendarProps & { visible: boolean; title: string; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      {/* Inside the sheet, so it opens at the chosen month every time. */}
      {visible ? <Month {...calendar} /> : null}
    </BottomSheet>
  );
}

function Month({ value, min, max, onPick }: CalendarProps) {
  const { t } = useI18n();
  const [month, setMonth] = useState(monthOf(value));
  const [year = '', number = '1'] = month.split('-');
  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);
  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <Arrow
          icon="chevron-back"
          label={t.browse.previousMonth}
          disabled={!!min && month <= monthOf(min)}
          onPress={() => setMonth(shiftMonth(month, -1))}
        />
        <Text variant="bodyStrong" style={styles.title} accessibilityLiveRegion="polite">
          {`${t.dates.months[Number(number) - 1]} ${year}`}
        </Text>
        <Arrow
          icon="chevron-forward"
          label={t.browse.nextMonth}
          disabled={!!max && month >= monthOf(max)}
          onPress={() => setMonth(shiftMonth(month, 1))}
        />
      </View>
      <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <Text key={d} variant="caption" tone="secondary" style={styles.weekday}>
            {t.dates.weekdays[d]}
          </Text>
        ))}
      </View>
      {monthWeeks(month).map((week, i) => (
        <View key={i} style={styles.week}>
          {week.map((day, j) => {
            if (!day) return <View key={j} style={styles.cell} />;
            const selected = day === value;
            const off = !allowed(day);
            return (
              <Pressable
                key={j}
                accessibilityRole="button"
                accessibilityLabel={longDate(day, t)}
                accessibilityState={{ selected, disabled: off }}
                disabled={off}
                onPress={() => {
                  tapTick();
                  onPick(day);
                }}
                style={styles.cell}
              >
                <View style={[styles.day, selected && styles.selected]}>
                  <Text
                    variant={selected ? 'bodyStrong' : 'body'}
                    style={[selected && { color: colors.textOnPrimary }, off && styles.off]}
                  >
                    {Number(day.slice(8))}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Arrow({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'chevron-back' | 'chevron-forward';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.arrow, disabled && styles.off]}
    >
      <Ionicons name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { alignSelf: 'center', width: '100%', maxWidth: 420, paddingBottom: space.xs },
  head: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, textAlign: 'center' },
  arrow: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: space.xxs },
  cell: { flex: 1, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: colors.primary },
  off: { opacity: 0.35 },
});
