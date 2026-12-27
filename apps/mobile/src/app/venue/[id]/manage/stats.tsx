import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Text, colors, space } from '@mestni/ui';
import { ChipRow } from '@/components/ChipRow';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { formatInteger, shortDay } from '@/lib/format';
import { STATS_PERIODS, statRows } from '@/lib/revenue';
import { useVenueStats } from '@/lib/revenueQueries';
import type { VenueStats } from '@/lib/types';

/** Views, taps, saves and reviews for a period, beside the period before it. */
export default function VenueStatsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, fill } = useI18n();
  const [days, setDays] = useState<number>(30);
  const stats = useVenueStats(id, days);
  return (
    <Screen scroll edges={['bottom']}>
      <ChipRow
        label={t.stats.period}
        options={STATS_PERIODS.map((d) => ({ value: String(d), label: fill(t.stats.lastDays, { days: d }) }))}
        selected={String(days)}
        onSelect={(v) => v && setDays(Number(v))}
      />
      {stats.isPending ? (
        <Loading />
      ) : stats.isError ? (
        <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
      ) : (
        <Stats stats={stats.data} />
      )}
      <Text variant="caption" tone="secondary">
        {t.stats.note}
      </Text>
    </Screen>
  );
}

function Stats({ stats }: { stats: VenueStats }) {
  const { t, locale, fill, plural } = useI18n();
  return (
    <>
      <DailyViews daily={stats.daily} />
      <Card style={styles.card}>
        {statRows(stats.totals, stats.previousTotals).map((key) => {
          const before = fill(t.stats.before, { count: formatInteger(stats.previousTotals[key], locale) });
          return (
            <View key={key} style={styles.row} accessible accessibilityLabel={`${t.stats[key]}: ${stats.totals[key]}, ${before}`}>
              <View style={styles.flex}>
                <Text variant="body">{t.stats[key]}</Text>
                <Text variant="caption" tone="secondary">
                  {before}
                </Text>
              </View>
              <Text variant="heading">{formatInteger(stats.totals[key], locale)}</Text>
            </View>
          );
        })}
      </Card>
      <Text variant="body">{plural(t.stats.savedBy, stats.savedByTotal)}</Text>
    </>
  );
}

const CHART_HEIGHT = 96;

/** One bar per day. The numbers that matter are in words under it. */
function DailyViews({ daily }: { daily: VenueStats['daily'] }) {
  const { t, locale, fill } = useI18n();
  const top = daily.reduce<VenueStats['daily'][number] | null>((a, b) => (!a || b.views > a.views ? b : a), null);
  if (!top || top.views === 0) return null;
  const first = daily[0]!;
  const last = daily[daily.length - 1]!;
  const summary = fill(t.stats.chartSummary, { max: formatInteger(top.views, locale), day: shortDay(top.day, t) });
  return (
    <Card style={styles.card}>
      <Text variant="bodyStrong">{t.stats.chart}</Text>
      <View style={styles.bars} accessible accessibilityRole="image" accessibilityLabel={`${t.stats.chart}. ${summary}`}>
        {daily.map((d) => (
          <View
            key={d.day}
            style={[
              styles.bar,
              { height: Math.max(2, Math.round((d.views / top.views) * CHART_HEIGHT)) },
              d.views === 0 && { backgroundColor: colors.border },
            ]}
          />
        ))}
      </View>
      <View style={styles.axis}>
        <Text variant="caption" tone="secondary">
          {shortDay(first.day, t)}
        </Text>
        <Text variant="caption" tone="secondary">
          {shortDay(last.day, t)}
        </Text>
      </View>
      <Text variant="caption">{summary}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: CHART_HEIGHT, gap: 2 },
  bar: { flex: 1, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: colors.primary },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
});
