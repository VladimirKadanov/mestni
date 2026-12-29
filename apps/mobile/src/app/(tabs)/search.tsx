import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused } from 'expo-router/react-navigation';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type TextInputInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chip, Text, colors, space, touch } from '@mestni/ui';
import { ChipRow } from '@/components/ChipRow';
import { CityPicker } from '@/components/CityPicker';
import { HighlightCard } from '@/components/revenue/HighlightCard';
import { NearMeControls } from '@/components/NearMeControls';
import { SearchField } from '@/components/SearchField';
import type { EmptyAction } from '@/components/StateView';
import { VenueList } from '@/components/VenueList';
import { useI18n } from '@/i18n/I18nProvider';
import { cuisineChips } from '@/lib/cuisines';
import { cityName, cuisineName, radiusLabel } from '@/lib/format';
import { usePrefs } from '@/lib/prefs';
import { useCities, useCuisines, useVenueSearch } from '@/lib/queries';
import { addRecent, parseRecent } from '@/lib/recentSearches';
import { readValue, writeValue } from '@/lib/storage';
import { useDebounced } from '@/lib/useDebounced';
import { useCityCuisine } from '@/lib/useCityCuisine';
import { useNearMe } from '@/lib/useNearMe';

/**
 * Search by name, in Cyrillic or Latin, within the chosen city, optionally
 * narrowed to one cuisine and to places near the person. Before anything is
 * typed: the last searches and the city's cuisines.
 */
export default function SearchScreen() {
  const { t, locale, fill } = useI18n();
  const { city } = usePrefs();
  const cities = useCities();
  const cuisines = useCuisines(city);
  const near = useNearMe();
  const [text, setText] = useState('');
  const [cuisine, setCuisine] = useCityCuisine();
  const q = useDebounced(text.trim(), 250).slice(0, 100);

  // The search box on Discover leads here to type, not to tap a second box.
  const field = useRef<TextInputInstance>(null);
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const visible = useIsFocused();
  const handled = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!visible || !focus || handled.current === focus) return;
    handled.current = focus;
    // After the tab switch, or Android doesn't raise the keyboard.
    const timer = setTimeout(() => field.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [visible, focus]);

  const [recent, setRecent] = useState(() => parseRecent(readValue('recentSearches')));
  const saveRecent = (list: string[]) => {
    setRecent(list);
    void writeValue('recentSearches', list.length ? JSON.stringify(list) : null);
  };
  const remember = () => {
    if (text.trim()) saveRecent(addRecent(recent, text));
  };

  // Near me replaces the city with a circle around the person and sorts by
  // distance; the text and cuisine narrow either one.
  const area = near.params ?? { city, sort: q ? ('relevance' as const) : ('top' as const) };
  const searching = q.length > 0 || cuisine != null || near.active;
  const venues = useVenueSearch({ ...area, ...(q ? { q } : {}), ...(cuisine ? { cuisine } : {}) }, searching);
  const currentCity = cities.data?.find((c) => c.slug === city);
  const cuisineObj = cuisines.data?.find((c) => c.slug === cuisine);
  const radius = radiusLabel(near.radiusM, locale);
  const chips = cuisines.data ? cuisineChips(cuisines.data, cuisine) : [];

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

  const nearChip = (
    <Chip
      label={t.near.toggle}
      selected={near.on}
      leading={<Ionicons name="navigate" size={14} color={near.on ? colors.chipSelectedText : colors.text} />}
      onPress={near.on ? near.turnOff : near.turnOn}
    />
  );

  const header = (
    <View style={styles.header}>
      <View style={styles.top}>
        <Text variant="title" accessibilityRole="header">
          {t.search.title}
        </Text>
        <CityPicker />
      </View>
      <SearchField ref={field} value={text} onChange={setText} onSubmit={remember} />
      {searching ? (
        <ChipRow
          label={t.discover.cuisineLabel}
          before={nearChip}
          options={[
            { value: null, label: t.common.all },
            ...chips.map((c) => ({ value: c.slug, label: cuisineName(c, locale) })),
          ]}
          selected={cuisine}
          onSelect={setCuisine}
        />
      ) : (
        <View style={styles.row}>{nearChip}</View>
      )}
      <NearMeControls near={near} />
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

  const idle = (
    <View style={styles.idle}>
      {recent.length ? (
        <View>
          <View style={styles.top}>
            <Text variant="overline" tone="secondary" accessibilityRole="header">
              {t.browse.recent}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`${t.common.clear}: ${t.browse.recent}`} onPress={() => saveRecent([])} style={styles.clear}>
              <Text variant="label" tone="primary">
                {t.common.clear}
              </Text>
            </Pressable>
          </View>
          {recent.map((r) => (
            <Pressable
              key={r}
              accessibilityRole="button"
              onPress={() => {
                setText(r);
                saveRecent(addRecent(recent, r));
              }}
              style={({ pressed }) => [styles.recent, pressed && { opacity: 0.6 }]}
            >
              <Ionicons name="time-outline" size={20} color={colors.textSecondary} />
              <Text variant="body" numberOfLines={1} style={styles.flex}>
                {r}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text variant="caption" tone="secondary">
          {t.search.hint}
        </Text>
      )}
      {chips.length ? (
        <View style={styles.block}>
          <Text variant="overline" tone="secondary" accessibilityRole="header">
            {t.browse.byCuisine}
          </Text>
          <View style={styles.wrap}>
            {chips.map((c) => (
              <Chip key={c.slug} label={cuisineName(c, locale)} onPress={() => setCuisine(c.slug)} />
            ))}
          </View>
        </View>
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
        idle={searching ? undefined : idle}
        onOpen={remember}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { gap: space.sm + 2, paddingBottom: space.sm },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: touch.min },
  row: { flexDirection: 'row' },
  idle: { gap: space.xl, paddingTop: space.xs },
  block: { gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, rowGap: space.sm },
  recent: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.min },
  clear: { minHeight: touch.min, justifyContent: 'center' },
  flex: { flex: 1 },
});
