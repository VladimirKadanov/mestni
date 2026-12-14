import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '@mestni/ui';
import { ChipRow } from '@/components/ChipRow';
import { VenueMap } from '@/components/map/VenueMap';
import { useI18n } from '@/i18n/I18nProvider';
import { cuisineName } from '@/lib/format';
import { useCuisines } from '@/lib/queries';

/** Venues as score markers on a map (Apple Maps on iPhone, Google Maps on Android). */
export default function MapScreen() {
  const { t, locale } = useI18n();
  const cuisines = useCuisines();
  const [cuisine, setCuisine] = useState<string | null>(null);

  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      {cuisines.data?.length ? (
        <View style={styles.chips}>
          <ChipRow
            label={t.discover.cuisineLabel}
            options={[
              { value: null, label: t.common.all },
              ...cuisines.data.map((c) => ({ value: c.slug, label: cuisineName(c, locale) })),
            ]}
            selected={cuisine}
            onSelect={setCuisine}
          />
        </View>
      ) : null}
      <VenueMap cuisine={cuisine} onClearCuisine={() => setCuisine(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  chips: { paddingHorizontal: space.md, paddingVertical: space.sm },
});
