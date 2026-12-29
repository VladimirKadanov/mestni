import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Text, colors, space, touch } from '@mestni/ui';
import { venueOpenState } from '@/components/OpenStatus';
import { useI18n } from '@/i18n/I18nProvider';
import { sofiaISODate, websiteLabel } from '@/lib/format';
import { closedOnHolidays, dayHours, openLabel, parseHours, readableHours, weekdayOf } from '@/lib/openingHours';
import type { VenueDetail } from '@/lib/types';
import { callVenue, openMenu, openVenueInMaps, openWebsite } from './venueLinks';

/** Address, hours, phone, website and menu, in one card. */
export function VenueFacts({ venue: v }: { venue: VenueDetail }) {
  const { t } = useI18n();
  return (
    <Card style={styles.card}>
      <Fact
        icon="location-outline"
        label={v.address ? t.venue.address : t.venue.location}
        value={v.address || t.venue.showOnMap}
        onPress={() => openVenueInMaps(v, 'show')}
      />
      {v.openingHours ? <Hours raw={v.openingHours} /> : null}
      {v.phone ? <Fact icon="call-outline" label={t.venue.phone} value={v.phone} onPress={() => callVenue(v)} /> : null}
      {v.website ? (
        <Fact icon="globe-outline" label={t.venue.website} value={websiteLabel(v.website)} onPress={() => openWebsite(v)} />
      ) : null}
      {v.menuUrl ? (
        <Fact
          icon="restaurant-outline"
          label={t.venueExtras.menu}
          value={t.venueExtras.menuValue}
          onPress={() => openMenu(v)}
        />
      ) : null}
    </Card>
  );
}

/** Open or closed now, and the whole week on a tap. Hours that can't be read show as they are, in words. */
function Hours({ raw }: { raw: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const week = parseHours(raw);
  const state = venueOpenState(raw);
  if (!week || !state) return <Fact icon="time-outline" label={t.venue.hours} value={readableHours(raw, t)} />;
  const today = weekdayOf(sofiaISODate());
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t.venue.hours}: ${openLabel(state, t)}`}
        accessibilityHint={open ? t.hours.hideWeek : t.hours.showWeek}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [styles.fact, pressed && { opacity: 0.7 }]}
      >
        <Ionicons name="time-outline" size={20} color={colors.textSecondary} style={styles.icon} />
        <View style={styles.flex}>
          <Text variant="caption" tone="secondary">
            {t.venue.hours}
          </Text>
          <Text variant="body">{`${t.hours.days[today]}: ${dayHours(week[today]!, t)}`}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textSecondary} />
      </Pressable>
      {open ? (
        <View style={styles.week}>
          {week.map((spans, day) => {
            const now = day === today;
            return (
              <View key={day} style={styles.day} accessible accessibilityLabel={`${t.hours.days[day]}: ${dayHours(spans, t)}`}>
                <Text variant={now ? 'bodyStrong' : 'body'}>{t.hours.days[day]}</Text>
                <Text variant={now ? 'bodyStrong' : 'body'} tone={spans.length ? 'default' : 'secondary'} style={styles.times}>
                  {dayHours(spans, t)}
                </Text>
              </View>
            );
          })}
          {closedOnHolidays(raw) ? <Text variant="body">{t.hours.holidaysOff}</Text> : null}
          <Text variant="caption" tone="secondary">
            {t.hours.check}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Fact({
  icon,
  label,
  value,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  onPress?: () => void;
}) {
  const content = (
    <>
      <Ionicons name={icon} size={20} color={colors.textSecondary} style={styles.icon} />
      <View style={styles.flex}>
        <Text variant="caption" tone="secondary">
          {label}
        </Text>
        <Text variant="body" tone={onPress ? 'primary' : 'default'}>
          {value}
        </Text>
      </View>
    </>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={({ pressed }) => [styles.fact, pressed && { opacity: 0.7 }]}
    >
      {content}
    </Pressable>
  ) : (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  fact: { flexDirection: 'row', gap: space.sm, minHeight: touch.min, alignItems: 'center' },
  icon: { width: 24 },
  flex: { flex: 1 },
  week: { gap: space.xs, paddingLeft: 24 + space.sm, paddingTop: space.xs },
  day: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  times: { flexShrink: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
