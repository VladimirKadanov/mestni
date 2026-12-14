import { StyleSheet, View } from 'react-native';
import { space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { radiusLabel } from '@/lib/format';
import { NEAR_RADII_M } from '@/lib/geo';
import type { NearMe } from '@/lib/useNearMe';
import { ChipRow } from './ChipRow';
import { LocationNotice } from './LocationNotice';

/** Under the Near me switch: the radius steps, or why we can't find the person. */
export function NearMeControls({ near }: { near: NearMe }) {
  const { t, locale } = useI18n();
  if (!near.on) return null;
  return (
    <View style={styles.wrap}>
      <LocationNotice onDismiss={near.turnOff} />
      {near.active ? (
        <ChipRow
          label={t.near.radiusLabel}
          options={NEAR_RADII_M.map((r) => ({ value: String(r), label: radiusLabel(r, locale) }))}
          selected={String(near.radiusM)}
          onSelect={(v) => {
            if (v) near.setRadiusM(Number(v));
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
});
