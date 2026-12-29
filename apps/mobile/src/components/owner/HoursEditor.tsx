import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Button, Card, Text, colors, radius, space, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { tapTick } from '@/lib/haptics';
import {
  DEFAULT_SPAN,
  clock,
  dayHours,
  moveEnd,
  parseHours,
  readableHours,
  rewriteHours,
  withBreak,
  withoutBreak,
  type Span,
  type Week,
} from '@/lib/openingHours';

const CLOSED_WEEK: Week = [[], [], [], [], [], [], []];

/**
 * Opening hours day by day: a switch per day, and the hours of the day that
 * was tapped. Reads and writes the `opening_hours` text the server keeps.
 */
export function HoursEditor({ value, onChange, error }: { value: string; onChange: (text: string) => void; error?: string }) {
  const { t, fill } = useI18n();
  const [open, setOpen] = useState<number | null>(null);
  // The text the form started with: "closed on public holidays" is kept from it.
  const [before] = useState(value);
  const week = value.trim() ? parseHours(value) : CLOSED_WEEK;

  const title = (
    <Text variant="label" tone="secondary" accessibilityRole="header">
      {t.venueEdit.hours}
    </Text>
  );
  if (!week) {
    return (
      <View style={styles.block}>
        {title}
        <Text variant="body">{fill(t.hours.fallback, { hours: readableHours(value, t) })}</Text>
        <Button label={t.hours.startOver} variant="secondary" fullWidth={false} onPress={() => onChange('')} />
      </View>
    );
  }

  const setDay = (day: number, spans: Span[]) => {
    tapTick();
    onChange(rewriteHours(week.map((d, i) => (i === day ? spans : d)), before));
  };
  const toggle = (day: number, on: boolean) => {
    // Like the nearest open day before it (or any), so a week takes few taps.
    const like = [1, 2, 3, 4, 5, 6].map((n) => week[(day - n + 7) % 7]!).find((d) => d.length);
    setDay(day, on ? (like ?? [DEFAULT_SPAN]) : []);
    setOpen(on ? day : null);
  };

  return (
    <View style={styles.block}>
      {title}
      <Text variant="caption" tone="secondary">
        {t.hours.editHint}
      </Text>
      <Card style={styles.card}>
        {week.map((spans, day) => {
          const name = t.hours.days[day]!;
          const on = spans.length > 0;
          const expanded = on && open === day;
          return (
            <View key={day} style={day > 0 && styles.divider}>
              <View style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${name}, ${dayHours(spans, t)}`}
                  accessibilityState={{ expanded, disabled: !on }}
                  disabled={!on}
                  onPress={() => setOpen(expanded ? null : day)}
                  style={styles.day}
                >
                  <View style={styles.flex}>
                    <Text variant="bodyStrong">{name}</Text>
                    <Text variant="caption" tone="secondary">
                      {dayHours(spans, t)}
                    </Text>
                  </View>
                  {on ? (
                    <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
                  ) : null}
                </Pressable>
                <Switch
                  accessibilityLabel={name}
                  value={on}
                  onValueChange={(v) => toggle(day, v)}
                  trackColor={{ true: colors.trust, false: colors.border }}
                  thumbColor={colors.surface}
                  // react-native-web only: its own teal otherwise.
                  {...({ activeThumbColor: colors.surface } as object)}
                />
              </View>
              {expanded ? (
                <DayEditor
                  spans={spans}
                  onChange={(next) => setDay(day, next)}
                  onCopy={() => {
                    tapTick();
                    onChange(rewriteHours(week.map((d) => (d.length ? spans : d)), before));
                    setOpen(null);
                  }}
                />
              ) : null}
            </View>
          );
        })}
      </Card>
      {error ? (
        <Text variant="caption" tone="primary" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function DayEditor({ spans, onChange, onCopy }: { spans: Span[]; onChange: (spans: Span[]) => void; onCopy: () => void }) {
  const { t } = useI18n();
  const last = spans.length - 1;
  const split = withBreak(spans);
  const time = (label: string, index: number, end: 'from' | 'to') => {
    const less = moveEnd(spans, index, end, -30);
    const more = moveEnd(spans, index, end, 30);
    return (
      <TimeStepper
        label={label}
        value={clock(spans[index]![end], end === 'to')}
        onLess={less ? () => onChange(less) : undefined}
        onMore={more ? () => onChange(more) : undefined}
      />
    );
  };
  return (
    <View style={styles.editor}>
      <View style={styles.pair}>
        {time(t.hours.opensAt, 0, 'from')}
        {time(t.hours.closesAt, last, 'to')}
      </View>
      {spans.slice(1).map((_, i) => (
        <View key={i} style={styles.break}>
          <Text variant="caption" tone="secondary">
            {t.hours.break}
          </Text>
          <View style={styles.pair}>
            {time(`${t.hours.break}: ${t.hours.closesAt}`, i, 'to')}
            {time(`${t.hours.break}: ${t.hours.opensAt}`, i + 1, 'from')}
          </View>
          <Link label={t.hours.removeBreak} onPress={() => onChange(withoutBreak(spans, i + 1))} />
        </View>
      ))}
      {split ? <Link label={t.hours.addBreak} onPress={() => onChange(split)} /> : null}
      <Link label={t.hours.copyToAll} onPress={onCopy} />
    </View>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
      <Text variant="label" tone="primary">
        {label}
      </Text>
    </Pressable>
  );
}

function TimeStepper({
  label,
  value,
  onLess,
  onMore,
}: {
  label: string;
  value: string;
  onLess?: () => void;
  onMore?: () => void;
}) {
  const { t } = useI18n();
  const button = (icon: 'add' | 'remove', hint: string, onPress?: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value}, ${hint}`}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && { backgroundColor: colors.border }, !onPress && { opacity: 0.35 }]}
    >
      <Ionicons name={icon} size={18} color={colors.text} />
    </Pressable>
  );
  return (
    <View style={styles.time}>
      <Text variant="caption" tone="secondary" numberOfLines={1}>
        {label.split(': ').at(-1)}
      </Text>
      <View style={styles.stepper}>
        {button('remove', t.hours.earlier, onLess)}
        <Text variant="bodyStrong" style={styles.value} accessibilityLiveRegion="polite">
          {value}
        </Text>
        {button('add', t.hours.later, onMore)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.xs },
  card: { paddingVertical: space.xxs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 60 },
  day: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 60 },
  flex: { flex: 1 },
  editor: { gap: space.xs, paddingBottom: space.sm },
  break: { gap: space.xxs, paddingTop: space.xs },
  // One under the other on a narrow phone or with large text.
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  time: { flex: 1, minWidth: 140, gap: space.xxs },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  value: { flex: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  button: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.field,
  },
  link: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start' },
});
