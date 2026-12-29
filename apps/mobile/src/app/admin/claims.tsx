import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chip, colors, space } from '@mestni/ui';
import { AdminClaimCard } from '@/components/admin/AdminClaimCard';
import { AdminOnly } from '@/components/admin/AdminOnly';
import type { ModerationResult } from '@/components/admin/AdminReportCard';
import { ResultBanner } from '@/components/admin/ResultBanner';
import { useLeaveOnForbidden } from '@/components/admin/useLeaveOnForbidden';
import { PhotoViewer, type ViewerPhoto } from '@/components/photos/PhotoViewer';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { ADMIN_CLAIM_FILTERS, type AdminClaimFilter } from '@/lib/owner';
import { useAdminClaims } from '@/lib/ownerQueries';
import { usePullToRefresh } from '@/lib/usePullToRefresh';

/** Ownership claims: pending ones (oldest first) to decide, approved and rejected ones as history. */
export default function AdminClaimsScreen() {
  return (
    <AdminOnly>
      <Claims />
    </AdminOnly>
  );
}

function Claims() {
  const { t } = useI18n();
  const [status, setStatus] = useState<AdminClaimFilter>('pending');
  const claims = useAdminClaims(status);
  const pull = usePullToRefresh(claims.refetch);
  const [result, setResult] = useState<ModerationResult | null>(null);
  const [viewer, setViewer] = useState<{ photos: ViewerPhoto[]; index: number } | null>(null);
  const forbidden = useLeaveOnForbidden(claims.error);

  const header = (
    <View style={styles.header}>
      <View style={styles.chips} accessibilityRole="tablist">
        {ADMIN_CLAIM_FILTERS.map((s) => (
          <Chip key={s} label={t.admin.filter[s]} selected={status === s} onPress={() => setStatus(s)} />
        ))}
      </View>
      {result ? <ResultBanner result={result} onClose={() => setResult(null)} /> : null}
    </View>
  );

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      {claims.isPending || forbidden ? (
        <>
          <View style={styles.content}>{header}</View>
          <Loading />
        </>
      ) : claims.isError ? (
        <>
          <View style={styles.content}>{header}</View>
          <ErrorState error={claims.error} onRetry={() => void claims.refetch()} />
        </>
      ) : (
        <FlatList
          data={claims.data}
          keyExtractor={(c) => c.id}
          contentContainerStyle={styles.content}
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <AdminClaimCard
              claim={item}
              onDone={setResult}
              onOpenProofs={(photos, index) => setViewer({ photos, index })}
            />
          )}
          ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
          ListEmptyComponent={<EmptyState message={t.admin.claimsEmpty} />}
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
        />
      )}
      <PhotoViewer photos={viewer?.photos ?? []} index={viewer?.index ?? null} onClose={() => setViewer(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, paddingBottom: space.xxl },
  header: { gap: space.sm, marginBottom: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
