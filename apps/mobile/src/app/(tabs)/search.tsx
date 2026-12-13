import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, TextField, colors, space } from '@mestni/ui';
import { EmptyState } from '@/components/StateView';
import { VenueList } from '@/components/VenueList';
import { useI18n } from '@/i18n/I18nProvider';
import { cityName } from '@/lib/format';
import { usePrefs } from '@/lib/prefs';
import { useCities, useVenueSearch } from '@/lib/queries';
import { useDebounced } from '@/lib/useDebounced';

/** Search by name, in Cyrillic or Latin, within the chosen city. */
export default function SearchScreen() {
  const { t, locale, fill } = useI18n();
  const { city } = usePrefs();
  const cities = useCities();
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 250).slice(0, 100);
  const venues = useVenueSearch({ q, city, sort: 'relevance' }, q.length > 0);
  const currentCity = cities.data?.find((c) => c.slug === city);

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
      {q && currentCity ? (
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
        emptyMessage={fill(t.search.noResults, { q })}
        idle={<EmptyState message={t.tagline} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { gap: space.md, paddingBottom: space.sm },
});
