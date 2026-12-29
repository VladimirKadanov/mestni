import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ShevitsaMark, Text, colors, palette, radius, space, touch } from '@mestni/ui';
import { ChipRow } from '@/components/ChipRow';
import { CityPicker } from '@/components/CityPicker';
import { Tile } from '@/components/Tile';
import { HighlightCard } from '@/components/revenue/HighlightCard';
import { NearMeControls } from '@/components/NearMeControls';
import type { EmptyAction } from '@/components/StateView';
import { VenueList } from '@/components/VenueList';
import { useI18n } from '@/i18n/I18nProvider';
import { cuisineChips } from '@/lib/cuisines';
import { cityName, cuisineName, radiusLabel } from '@/lib/format';
import { usePrefs } from '@/lib/prefs';
import { useCities, useCuisines, useVenueSearch } from '@/lib/queries';
import { useCityCuisine } from '@/lib/useCityCuisine';
import { useNearMe } from '@/lib/useNearMe';

/** Discovery: the best places in the chosen city, or the nearest ones, filterable by cuisine. */
export default function DiscoverScreen() {
  const { t, locale, fill } = useI18n();
  const router = useRouter();
  const { city } = usePrefs();
  const [cuisine, setCuisine] = useCityCuisine();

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
      <View style={styles.top}>
        <View style={styles.brand}>
          <ShevitsaMark size={21} />
          <Text variant="overline" tone="primary">
            {t.appName}
          </Text>
        </View>
        <CityPicker />
      </View>
      <Text variant="display" accessibilityRole="header">
        {t.discover.title}
      </Text>

      <Pressable
        accessibilityRole="search"
        accessibilityLabel={t.search.fieldLabel}
        onPress={() => router.navigate({ pathname: '/search', params: { focus: String(Date.now()) } })}
        style={({ pressed }) => [styles.searchPill, pressed && { opacity: 0.8 }]}
      >
        <Ionicons name="search" size={20} color={colors.textSecondary} />
        <Text variant="body" tone="secondary">
          {t.discover.searchPlaceholder}
        </Text>
      </Pressable>

      <View style={styles.tiles}>
        <Tile
          icon="trophy"
          iconBackground={palette.honey}
          label={t.browse.rankings}
          hint={t.rankings.entryBody}
          onPress={() => router.push('/rankings')}
        />
        <Tile
          icon="navigate"
          iconBackground={colors.trustTint}
          iconColor={colors.trust}
          label={t.browse.near}
          selected={near.on}
          onPress={() => (near.on ? near.turnOff() : near.turnOn())}
        />
        <Tile
          icon="pricetag"
          iconBackground={colors.primaryTint}
          iconColor={colors.primary}
          label={t.browse.offers}
          hint={t.offers.entryBody}
          onPress={() => router.push('/offers')}
        />
      </View>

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
  header: { gap: space.sm + 2, paddingBottom: space.sm },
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
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: touch.min },
  tiles: { flexDirection: 'row', gap: space.xs },
});
