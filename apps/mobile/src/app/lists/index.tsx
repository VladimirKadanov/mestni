import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Button, Card, Text, colors, space, touch } from '@mestni/ui';
import { ListNameForm } from '@/components/lists/ListNameForm';
import { listIcon } from '@/components/lists/listIcon';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { listName } from '@/lib/format';
import { sortLists } from '@/lib/listCache';
import { useCreateList, useMyLists } from '@/lib/queries';
import type { UserList } from '@/lib/types';
import { usePullToRefresh } from '@/lib/usePullToRefresh';

/** My lists: Want to visit, Favorites, then the person's own lists, each with its count. */
export default function MyListsScreen() {
  const { t, plural } = useI18n();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const lists = useMyLists(isSignedIn);
  const pull = usePullToRefresh(lists.refetch);
  const create = useCreateList();
  const [creating, setCreating] = useState(false);

  if (!isSignedIn) {
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: t.lists.title }} />
        <Text variant="body" tone="secondary">
          {t.lists.signedOut}
        </Text>
        <Button label={t.auth.signIn} onPress={() => router.push('/sign-in')} />
      </Screen>
    );
  }
  if (lists.isPending) return <Loading />;
  if (lists.isError) return <ErrorState error={lists.error} onRetry={() => void lists.refetch()} />;

  const all = sortLists(lists.data);
  const nothingSaved = all.every((l) => l.itemCount === 0);

  return (
    <Screen
      scroll
      edges={['bottom']}
      contentStyle={styles.content}
      refreshControl={<RefreshControl {...pull} tintColor={colors.primary} colors={[colors.primary]} />}
    >
      <Stack.Screen options={{ title: t.lists.title }} />
      {nothingSaved ? (
        <Text variant="body" tone="secondary">
          {t.lists.emptyAll}
        </Text>
      ) : null}
      <Card style={styles.card}>
        {all.map((l, i) => (
          <ListRow
            key={l.id}
            list={l}
            first={i === 0}
            label={plural(t.lists.count, l.itemCount)}
            onPress={() => router.push({ pathname: '/lists/[listId]', params: { listId: l.id } })}
          />
        ))}
      </Card>

      {creating ? (
        <Card>
          <ListNameForm
            submitLabel={t.lists.create}
            loading={create.isPending}
            error={create.error ? errorMessage(create.error, t) : null}
            onSubmit={(name) =>
              create.mutate(name, {
                onSuccess: () => setCreating(false),
              })
            }
            onCancel={() => {
              setCreating(false);
              create.reset();
            }}
          />
        </Card>
      ) : (
        <Button
          label={t.lists.newList}
          variant="secondary"
          leading={<Ionicons name="add" size={20} color={colors.text} />}
          onPress={() => setCreating(true)}
        />
      )}
    </Screen>
  );
}

function ListRow({ list, first, label, onPress }: { list: UserList; first: boolean; label: string; onPress: () => void }) {
  const { t } = useI18n();
  const name = listName(list, t);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${label}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !first && styles.divider, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name={listIcon(list)} size={22} color={colors.textSecondary} />
      <View style={styles.flex}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {name}
        </Text>
        <Text variant="caption" tone="secondary">
          {label}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.md, paddingBottom: space.xxl },
  card: { paddingVertical: space.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.control, paddingVertical: space.xs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1 },
});
