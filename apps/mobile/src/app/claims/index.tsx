import { useRouter } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '@mestni/ui';
import { ClaimCard } from '@/components/owner/ClaimCard';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { useMyClaims } from '@/lib/ownerQueries';
import { usePullToRefresh } from '@/lib/usePullToRefresh';

/** "My claims" (from Profile): every ownership claim the person sent, newest first. */
export default function MyClaimsScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const claims = useMyClaims(isSignedIn);
  const pull = usePullToRefresh(claims.refetch);

  if (!isSignedIn) {
    return (
      <EmptyState
        message={t.myClaims.signedOut}
        actions={[{ label: t.auth.signIn, onPress: () => router.push('/sign-in') }]}
      />
    );
  }
  if (claims.isPending) return <Loading />;
  if (claims.isError) return <ErrorState error={claims.error} onRetry={() => void claims.refetch()} />;

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <FlatList
        data={claims.data}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.content}
        renderItem={({ item }) => <ClaimCard claim={item} />}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        ListEmptyComponent={<EmptyState message={t.myClaims.empty} />}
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
