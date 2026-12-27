import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ShevitsaMark, Text, colors, palette, radius, shadow, space, touch } from '@mestni/ui';
import { ChipRow } from '@/components/ChipRow';
import { HighlightCard } from '@/components/revenue/HighlightCard';
import { NearMeControls } from '@/components/NearMeControls';
import type { EmptyAction } from '@/components/StateView';
import { VenueList } from '@/components/VenueList';
import { useI18n } from '@/i18n/I18nProvider';
import { cuisineChips } from '@/lib/cuisines';
import { cityName, cuisineName, radiusLabel } from '@/lib/format';
import { usePrefs } from '@/lib/prefs';
import { useCities, useCuisines, useVenueSearch } from '@/lib/queries';
import { useNearMe } from '@/lib/useNearMe';

/** Discovery: the best places in the chosen city, or the nearest ones, filterable by cuisine. */
export default function DiscoverScreen() {
  const { t, locale, fill } = useI18n();
  const router = useRouter();
  const { city, setCity } = usePrefs();
  const [cuisine, setCuisine] = useState<string | null>(null);

  const cities = useCities();
  const cuisines = useCuisines(city);
  const near = useNearMe();
  // Near me looks around the person wherever they are, so it drops the city.
  const venues = useVenueSearch({ ...(near.params ?? { city, sort: 'top' }), ...(cuisine ? { cuisine } : {}) });

  const currentCity = cities.data?.find((c) => c.slug === city);
  const cuisineObj = cuisines.data?.find((c) => c.slug === cuisine);
  const radius = radiusLabel(near.radiusM, locale);

  const emptyActions: EmptyAction[] = [];
  if (near.active && near.widerRadiusM) {
    const wider = near.widerRadiusM;
    emptyActions.push({ label: fill(t.near.widen, { distance: radiusLabel(wider, locale) }), onPress: () => near.setRadiusM(wider) });
  }
  if (cuisine) emptyActions.push({ label: t.filters.clearCuisine, onPress: () => setCuisine(null) });
  const emptyMessage = near.active
    ? fill(t.near.empty, { distance: radius })
    : cuisineObj
      ? fill(t.filters.cuisineEmpty, { cuisine: cuisineName(cuisineObj, locale) })
      : t.discover.empty;
  const header = (
    <View style={styles.header}>
      <View style={styles.brand}>
        <ShevitsaMark size={21} />
        <Text variant="overline" tone="primary">
          {t.appName}
        </Text>
      </View>
      <Text variant="display" accessibilityRole="header">
        {t.discover.title}
      </Text>

      <Pressable
        accessibilityRole="search"
        accessibilityLabel={t.search.fieldLabel}
        onPress={() => router.navigate('/search')}
        style={({ pressed }) => [styles.searchPill, pressed && { opacity: 0.8 }]}
      >
        <Ionicons name="search" size={20} color={colors.textSecondary} />
        <Text variant="body" tone="secondary">
          {t.discover.searchPlaceholder}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${fill(t.rankings.entryTitle, { city: currentCity ? cityName(currentCity, locale) : '' })}. ${t.rankings.entryBody}`}
        onPress={() => router.push('/rankings')}
        style={({ pressed }) => [styles.rankings, pressed && { backgroundColor: colors.field }]}
      >
        <View style={styles.trophy}>
          <Ionicons name="trophy" size={20} color={colors.text} />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">
            {currentCity ? fill(t.rankings.entryTitle, { city: cityName(currentCity, locale) }) : t.rankings.title}
          </Text>
          <Text variant="caption" tone="secondary">
            {t.rankings.entryBody}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${fill(t.offers.entry, { city: currentCity ? cityName(currentCity, locale) : '' })}. ${t.offers.entryBody}`}
        onPress={() => router.push('/offers')}
        style={({ pressed }) => [styles.offers, pressed && { opacity: 0.6 }]}
      >
        <Ionicons name="pricetag-outline" size={18} color={colors.primary} />
        <Text variant="bodyStrong" tone="primary">
          {currentCity ? fill(t.offers.entry, { city: cityName(currentCity, locale) }) : t.offers.title}
        </Text>
      </Pressable>

      {cities.data && cities.data.length > 1 && !near.active ? (
        <ChipRow
          label={t.discover.cityLabel}
          options={cities.data.map((c) => ({ value: c.slug, label: cityName(c, locale) }))}
          selected={city}
          onSelect={(slug) => {
            if (slug) setCity(slug);
          }}
        />
      ) : null}

      <ChipRow
        label={t.near.sortLabel}
        options={[
          { value: 'top', label: t.near.top },
          { value: 'near', label: t.near.toggle },
        ]}
        selected={near.on ? 'near' : 'top'}
        onSelect={(v) => (v === 'near' ? near.turnOn() : near.turnOff())}
      />
      <NearMeControls near={near} />

      {cuisines.data?.length ? (
        <ChipRow
          label={t.discover.cuisineLabel}
          options={[
            { value: null, label: t.common.all },
            ...cuisineChips(cuisines.data, cuisine).map((c) => ({ value: c.slug, label: cuisineName(c, locale) })),
          ]}
          selected={cuisine}
          onSelect={setCuisine}
        />
      ) : null}

      <HighlightCard city={city} cuisine={cuisine} enabled={!near.on} />

      {near.active ? (
        <Text variant="overline" tone="secondary" style={styles.section}>
          {fill(t.near.within, { distance: radius })}
        </Text>
      ) : currentCity && !near.on ? (
        <Text variant="overline" tone="secondary" style={styles.section}>
          {fill(t.discover.topIn, { city: cityName(currentCity, locale) })}
        </Text>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      <VenueList query={venues} header={header} emptyMessage={emptyMessage} emptyActions={emptyActions} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { gap: space.md, paddingBottom: space.sm },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: touch.control,
    paddingHorizontal: space.md,
    borderRadius: radius.control,
    backgroundColor: colors.field,
  },
  section: { marginTop: space.xs },
  rankings: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  offers: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: touch.min, paddingHorizontal: space.sm },
  trophy: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.honey,
  },
  flex: { flex: 1 },
});
