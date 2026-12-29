import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { colors, space } from '@mestni/ui';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import type { VenueSummary } from '@/lib/types';
import { VenueListSkeleton } from './Skeleton';
import { EmptyState, ErrorState, type EmptyAction } from './StateView';
import { VenueRow } from './VenueRow';

type Page<V extends VenueSummary> = { items: V[]; nextCursor: string | null };

interface VenueListProps<V extends VenueSummary> {
  query: UseInfiniteQueryResult<InfiniteData<Page<V>>>;
  emptyMessage: string;
  /** Buttons under the empty message, e.g. clear the cuisine filter or widen the radius. */
  emptyActions?: EmptyAction[];
  header?: ReactElement;
  /** Shown instead of the results (e.g. search with nothing typed yet), even when some are still cached. */
  idle?: ReactElement;
  /** Something beside each card, e.g. "remove from list". */
  accessory?: (venue: V) => ReactNode;
  /** Runs as a venue is opened. */
  onOpen?: () => void;
}

/** Venue results with paging, pull-to-refresh and the loading, error and empty states. */
export function VenueList<V extends VenueSummary>({
  query,
  emptyMessage,
  emptyActions,
  header,
  idle,
  accessory,
  onOpen,
}: VenueListProps<V>) {
  const pull = usePullToRefresh(query.refetch);
  const items = idle ? [] : query.data?.pages.flatMap((p) => p.items) ?? [];

  let body: ReactElement | null = null;
  if (idle) body = idle;
  else if (query.isPending) body = query.fetchStatus === 'idle' ? null : <VenueListSkeleton />;
  else if (query.isError && !items.length) body = <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  else if (query.isSuccess && !items.length) body = <EmptyState message={emptyMessage} actions={emptyActions} />;

  return (
    <FlatList
      data={items}
      keyExtractor={(v) => v.id}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      ListHeaderComponent={header}
      ListEmptyComponent={body ?? undefined}
      ItemSeparatorComponent={Separator}
      renderItem={({ item }) => {
        const card = <VenueRow venue={item} onOpen={onOpen} />;
        if (!accessory) return card;
        return (
          <View style={styles.withAccessory}>
            <View style={styles.flex}>{card}</View>
            {accessory(item)}
          </View>
        );
      }}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (!idle && query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
      ListFooterComponent={
        query.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.footer} /> : undefined
      }
      refreshControl={
        <RefreshControl
          {...pull}
          enabled={!idle}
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
  withAccessory: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  flex: { flex: 1 },
});
