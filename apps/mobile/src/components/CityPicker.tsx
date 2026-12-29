import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Card, Text, colors, radius, space, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { cityName } from '@/lib/format';
import { tapTick } from '@/lib/haptics';
import { usePrefs } from '@/lib/prefs';
import { useCities } from '@/lib/queries';
import { BottomSheet } from './BottomSheet';

/** The chosen city, as a button that opens the list of cities. Nothing while there is only one. */
export function CityPicker({ inHeader = false }: { inHeader?: boolean }) {
  const { t, locale, fill } = useI18n();
  const { city, setCity } = usePrefs();
  const cities = useCities();
  const [open, setOpen] = useState(false);
  const current = cities.data?.find((c) => c.slug === city);
  if (!cities.data || cities.data.length < 2) return null;
  const name = current ? cityName(current, locale) : t.browse.chooseCity;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={fill(t.browse.cityButton, { city: name })}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.button, inHeader && styles.inHeader, pressed && { backgroundColor: colors.border }]}
      >
        <Ionicons name="location" size={16} color={colors.primary} />
        <Text variant="label" style={styles.name}>
          {name}
        </Text>
        <Ionicons name="chevron-down" size={16} color={colors.textSecondary} />
      </Pressable>
      <BottomSheet visible={open} title={t.browse.chooseCity} onClose={() => setOpen(false)}>
        <Card style={styles.card}>
          {cities.data.map((c, i) => {
            const selected = c.slug === city;
            return (
              <Pressable
                key={c.slug}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  tapTick();
                  setCity(c.slug);
                  setOpen(false);
                }}
                style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && { opacity: 0.6 }]}
              >
                <Text variant={selected ? 'bodyStrong' : 'body'} style={styles.flex}>
                  {cityName(c, locale)}
                </Text>
                {selected ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </Card>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: touch.min - 4,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.field,
  },
  // The browser preview's header has no margin at its end; the phones' own do.
  inHeader: Platform.select({ web: { marginRight: space.md }, default: {} }),
  name: { fontSize: 15 },
  card: { paddingVertical: space.xxs },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: touch.control },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1 },
});
