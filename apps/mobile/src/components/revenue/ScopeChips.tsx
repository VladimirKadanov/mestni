import { StyleSheet, View } from 'react-native';
import { Chip, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import type { ReservationScope } from '@/lib/revenueQueries';

/** Upcoming or past reservations. */
export function ScopeChips({ scope, onChange }: { scope: ReservationScope; onChange: (s: ReservationScope) => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {(['upcoming', 'past'] as const).map((s) => (
        <Chip key={s} label={t.reservations[s]} selected={scope === s} onPress={() => onChange(s)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', gap: space.xs } });
