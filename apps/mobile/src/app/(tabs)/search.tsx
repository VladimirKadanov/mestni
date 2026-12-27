import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chip, Text, TextField, colors, space } from '@mestni/ui';
import { ChipRow } from '@/components/ChipRow';
import { HighlightCard } from '@/components/revenue/HighlightCard';
import { NearMeControls } from '@/components/NearMeControls';
import { EmptyState, type EmptyAction } from '@/components/StateView';
import { VenueList } from '@/components/VenueList';
import { useI18n } from '@/i18n/I18nProvider';
import { cuisineChips } from '@/lib/cuisines';
import { cityName, cuisineName, radiusLabel } from '@/lib/format';
import { usePrefs } from '@/lib/prefs';
import { useCities, useCuisines, useVenueSearch } from '@/lib/queries';
import { useDebounced } from '@/lib/useDebounced';
import { useNearMe } from '@/lib/useNearMe';

/**
 * Search by name, in Cyrillic or Latin, within the chosen city, optionally
 * narrowed to one cuisine and to places near the person.
 */
export default function SearchScreen() {
  const { t, locale, fill } = useI18n();
  const { city } = usePrefs();
  const cities = useCities();
  const cuisines = useCuisines(city);
  const near = useNearMe();
  const [text, setText] = useState('');
  const [cuisine, setCuisine] = useState<string | null>(null);
  const q = useDebounced(text.trim(), 250).slice(0, 100);

  // Near me replaces the city with a circle around the person and sorts by
  // distance; the text and cuisine narrow either one.
  const area = near.params ?? { city, sort: q ? ('relevance' as const) : ('top' as const) };
  const venues = useVenueSearch(
    { ...area, ...(q ? { q } : {}), ...(cuisine ? { cuisine } : {}) },
    q.length > 0 || cuisine != null || near.active,
  );
  const currentCity = cities.data?.find((c) => c.slug === city);
  const cuisineObj = cuisines.data?.find((c) => c.slug === cuisine);
  const radius = radiusLabel(near.radiusM, locale);

  const emptyActions: EmptyAction[] = [];
  if (cuisine) emptyActions.push({ label: t.filters.clearCuisine, onPress: () => setCuisine(null) });
  if (near.active && near.widerRadiusM) {
    const wider = near.widerRadiusM;
    emptyActions.push({ label: fill(t.near.widen, { distance: radiusLabel(wider, locale) }), onPress: () => near.setRadiusM(wider) });
  }
  const emptyMessage = q
    ? fill(t.search.noResults, { q })
    : near.active
      ? fill(t.near.empty, { distance: radius })
      : cuisineObj
        ? fill(t.filters.cuisineEmpty, { cuisine: cuisineName(cuisineObj, locale) })
        : t.discover.empty;

  const header = (
    <View style={styles.header}>
      <Text variant="title" accessibilityRole="header">
        {t.search.title}
      </Text>
      <TextField
        label={t.search.fieldLabel}
        placeholder={t.search.placeholder}
        value={text}
        onChangeText={setText}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        maxLength={100}
        helper={q ? undefined : t.search.hint}
      />
      <View style={styles.nearRow}>
        <Chip label={t.near.toggle} selected={near.on} onPress={near.on ? near.turnOff : near.turnOn} />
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
      <HighlightCard city={city} cuisine={cuisine} enabled={!near.on && (q.length > 0 || cuisine != null)} />
      {near.active ? (
        <Text variant="overline" tone="secondary">
          {fill(t.near.within, { distance: radius })}
        </Text>
      ) : (q || cuisine) && currentCity ? (
        <Text variant="overline" tone="secondary">
          {fill(t.search.resultsIn, { city: cityName(currentCity, locale) })}
        </Text>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      {/* One list for both states, so the field keeps focus when results arrive. */}
      <VenueList
        query={venues}
        header={header}
        emptyMessage={emptyMessage}
        emptyActions={emptyActions}
        idle={<EmptyState message={t.tagline} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { gap: space.md, paddingBottom: space.sm },
  nearRow: { flexDirection: 'row' },
});
