import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '@mestni/ui';
import { AdminOnly } from '@/components/admin/AdminOnly';
import { AdminReportCard, type ModerationResult } from '@/components/admin/AdminReportCard';
import { ResultBanner } from '@/components/admin/ResultBanner';
import { useLeaveOnForbidden } from '@/components/admin/useLeaveOnForbidden';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAdminReports } from '@/lib/ownerQueries';
import { usePullToRefresh } from '@/lib/usePullToRefresh';

/** Open reports, oldest first: hide the review (with the statement of reasons) or reject the report. */
export default function AdminReportsScreen() {
  return (
    <AdminOnly>
      <Reports />
    </AdminOnly>
  );
}

function Reports() {
  const { t } = useI18n();
  const reports = useAdminReports();
  const pull = usePullToRefresh(reports.refetch);
  const [result, setResult] = useState<ModerationResult | null>(null);
  const forbidden = useLeaveOnForbidden(reports.error);

  if (reports.isPending || forbidden) return <Loading />;
  if (reports.isError) return <ErrorState error={reports.error} onRetry={() => void reports.refetch()} />;

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <FlatList
        data={reports.data}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={result ? <ResultBanner result={result} onClose={() => setResult(null)} /> : undefined}
        renderItem={({ item }) => <AdminReportCard report={item} onDone={setResult} />}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        ListEmptyComponent={<EmptyState message={t.admin.reportsEmpty} />}
        refreshing={pull.refreshing}
        onRefresh={pull.onRefresh}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, paddingBottom: space.xxl },
});
