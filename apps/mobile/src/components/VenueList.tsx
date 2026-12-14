import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { VenueCard, colors, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { reviewCountLabel, scoreLabel, venueMeta, venueName } from '@/lib/format';
import type { VenueSummary } from '@/lib/types';
import { EmptyState, ErrorState, Loading, type EmptyAction } from './StateView';

type Page = { items: VenueSummary[]; nextCursor: string | null };

interface VenueListProps {
  query: UseInfiniteQueryResult<InfiniteData<Page>>;
  emptyMessage: string;
  /** Buttons under the empty message, e.g. clear the cuisine filter or widen the radius. */
  emptyActions?: EmptyAction[];
  header?: ReactElement;
  /** Shown while the query is disabled (e.g. search with nothing typed yet). */
  idle?: ReactElement;
}

/** Venue results with paging, pull-to-refresh and the loading, error and empty states. */
export function VenueList({ query, emptyMessage, emptyActions, header, idle }: VenueListProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  let body: ReactElement | null = null;
  if (query.isPending) body = query.fetchStatus === 'idle' ? (idle ?? null) : <Loading />;
  else if (query.isError && !items.length) body = <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  else if (query.isSuccess && !items.length) body = <EmptyState message={emptyMessage} actions={emptyActions} />;

  return (
    <FlatList
      data={items}
      keyExtractor={(v) => v.id}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={header}
      ListEmptyComponent={body ?? undefined}
      ItemSeparatorComponent={Separator}
      renderItem={({ item }) => (
        <VenueCard
          name={venueName(item, locale)}
          meta={venueMeta(item, locale)}
          reviewCountLabel={reviewCountLabel(item.score.reviewCount, t, locale)}
          score={item.score.value}
          scoreLabel={scoreLabel(item.score, t, locale)}
          locale={locale}
          onPress={() => router.push({ pathname: '/venue/[id]', params: { id: item.id } })}
        />
      )}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
      ListFooterComponent={
        query.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.footer} /> : undefined
      }
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching && !query.isFetchingNextPage}
          onRefresh={() => void query.refetch()}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  content: { padding: space.md, flexGrow: 1 },
  separator: { height: space.sm },
  footer: { marginVertical: space.lg },
});
