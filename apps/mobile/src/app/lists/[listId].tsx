import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Text, colors, space, touch } from '@mestni/ui';
import { ListNameForm } from '@/components/lists/ListNameForm';
import { EmptyState, ErrorState, Loading } from '@/components/StateView';
import { useToast } from '@/components/Toast';
import { VenueList } from '@/components/VenueList';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { confirmDestructive } from '@/lib/confirm';
import { ApiError, errorMessage } from '@/lib/errors';
import { listName, venueName } from '@/lib/format';
import { useDeleteList, useListVenues, useMyLists, useRenameList, useSetListMembership } from '@/lib/queries';

/** One list: its venues, newest added first, each removable; own lists can be renamed or deleted. */
export default function ListScreen() {
  const { listId } = useLocalSearchParams<{ listId: string }>();
  const { t, locale, plural, fill } = useI18n();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const lists = useMyLists(isSignedIn);
  const venues = useListVenues(listId, isSignedIn);
  const membership = useSetListMembership();
  const rename = useRenameList();
  const remove = useDeleteList();
  const toast = useToast();
  const [renaming, setRenaming] = useState(false);

  if (!isSignedIn) {
    return (
      <EmptyState
        message={t.lists.signedOut}
        actions={[{ label: t.auth.signIn, onPress: () => router.push('/sign-in') }]}
      />
    );
  }
  if (lists.isPending) return <Loading />;
  if (lists.isError) return <ErrorState error={lists.error} onRetry={() => void lists.refetch()} />;
  const list = lists.data.find((l) => l.id === listId);
  if (!list) return <ErrorState error={new ApiError(404, 'not_found', 'list not found')} />;

  const name = listName(list, t);
  const own = list.kind === 'custom';

  const confirmDelete = () =>
    confirmDestructive({
      title: fill(t.lists.deleteConfirmTitle, { name }),
      message: t.lists.deleteConfirmBody,
      confirmLabel: t.common.delete,
      cancelLabel: t.common.cancel,
      onConfirm: () =>
        remove.mutate(list.id, { onSuccess: () => (router.canGoBack() ? router.back() : router.replace('/lists')) }),
    });

  const header = (
    <View style={styles.header}>
      {renaming ? (
        <Card>
          <ListNameForm
            initial={list.name ?? ''}
            submitLabel={t.common.save}
            loading={rename.isPending}
            error={rename.error ? errorMessage(rename.error, t) : null}
            onSubmit={(newName) => rename.mutate({ listId: list.id, name: newName }, { onSuccess: () => setRenaming(false) })}
            onCancel={() => {
              setRenaming(false);
              rename.reset();
            }}
          />
        </Card>
      ) : (
        <>
          <Text variant="title" accessibilityRole="header">
            {name}
          </Text>
          <Text variant="label" tone="secondary">
            {plural(t.lists.count, list.itemCount)}
          </Text>
        </>
      )}
      {own && !renaming ? (
        <View style={styles.actions}>
          <Button
            label={t.lists.rename}
            variant="secondary"
            fullWidth={false}
            leading={<Ionicons name="pencil" size={16} color={colors.text} />}
            onPress={() => setRenaming(true)}
          />
          <Button label={t.lists.delete} variant="ghost" fullWidth={false} loading={remove.isPending} onPress={confirmDelete} />
        </View>
      ) : null}
      {remove.error ? (
        <Text variant="body" tone="primary">
          {errorMessage(remove.error, t)}
        </Text>
      ) : null}
      {membership.error ? (
        <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
          {errorMessage(membership.error, t)}
        </Text>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <Stack.Screen options={{ title: name }} />
      <VenueList
        query={venues}
        header={header}
        emptyMessage={t.lists.empty}
        accessory={(v) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={fill(t.lists.removeLabel, { name: venueName(v, locale) })}
            onPress={() => {
              membership.reset();
              // A promise per tap: `mutate` callbacks only run for the last of several quick ones.
              membership.mutateAsync({ venueId: v.id, listId: list.id, inList: false }).then(
                () =>
                  toast(fill(t.toast.removedFromList, { list: name }), {
                    action: {
                      label: t.common.undo,
                      onPress: () => membership.mutate({ venueId: v.id, listId: list.id, inList: true }),
                    },
                  }),
                () => {}, // Shown above the list.
              );
            }}
            hitSlop={4}
            style={({ pressed }) => [styles.remove, pressed && { backgroundColor: colors.field }]}
          >
            <Ionicons name="close" size={22} color={colors.textSecondary} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { gap: space.xs, paddingBottom: space.md },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  remove: {
    width: touch.min,
    height: touch.min,
    borderRadius: touch.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
