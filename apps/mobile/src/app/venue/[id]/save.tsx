import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Text, colors, space, touch } from '@mestni/ui';
import { ListNameForm } from '@/components/lists/ListNameForm';
import { listIcon } from '@/components/lists/listIcon';
import { Screen } from '@/components/Screen';
import { ErrorState } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { listName, venueName } from '@/lib/format';
import { sortLists } from '@/lib/listCache';
import { useCreateList, useMyLists, useSetListMembership, useVenue } from '@/lib/queries';
import type { UserList } from '@/lib/types';

/**
 * "Save to a list": every list with a tick. A tap puts the venue in or takes
 * it out at once (undone if the server says no); "New list" makes a list and
 * puts the venue in it.
 */
export default function SaveToListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, plural } = useI18n();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const venue = useVenue(id);
  const lists = useMyLists(isSignedIn, id);
  const membership = useSetListMembership();
  const create = useCreateList();
  const [creating, setCreating] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/venue/[id]', params: { id } }));

  if (!isSignedIn) {
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: t.lists.saveTitle }} />
        <Text variant="body" tone="secondary">
          {t.lists.signedOut}
        </Text>
        <Button
          label={t.auth.signIn}
          onPress={() => router.replace({ pathname: '/sign-in', params: { next: `/venue/${id}/save` } })}
        />
      </Screen>
    );
  }

  const toggle = (list: UserList) => {
    membership.reset();
    membership.mutate({ venueId: id, listId: list.id, inList: !list.containsVenue });
  };

  const createAndAdd = (name: string) => {
    create.mutate(name, {
      onSuccess: (list) => {
        setCreating(false);
        membership.mutate({ venueId: id, listId: list.id, inList: true });
      },
    });
  };

  return (
    <Screen scroll edges={['bottom']} contentStyle={styles.content}>
      <Stack.Screen options={{ title: t.lists.saveTitle }} />
      {venue.data ? <Text variant="heading">{venueName(venue.data, locale)}</Text> : null}
      <Text variant="caption" tone="secondary">
        {t.lists.saveHint}
      </Text>

      {lists.isPending ? (
        <ActivityIndicator color={colors.primary} style={styles.spinner} />
      ) : lists.isError ? (
        <ErrorState error={lists.error} onRetry={() => void lists.refetch()} />
      ) : (
        <Card style={styles.card}>
          {sortLists(lists.data).map((l, i) => {
            const name = listName(l, t);
            const checked = !!l.containsVenue;
            return (
              <Pressable
                key={l.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                accessibilityLabel={`${name}, ${plural(t.lists.count, l.itemCount)}`}
                onPress={() => toggle(l)}
                style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && { opacity: 0.7 }]}
              >
                <Ionicons
                  name={listIcon(l)}
                  size={20}
                  color={colors.textSecondary}
                />
                <View style={styles.flex}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {name}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    {plural(t.lists.count, l.itemCount)}
                  </Text>
                </View>
                <Ionicons
                  name={checked ? 'checkmark-circle' : 'ellipse-outline'}
                  size={28}
                  color={checked ? colors.primary : colors.border}
                />
              </Pressable>
            );
          })}
        </Card>
      )}

      {membership.error ? (
        <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
          {errorMessage(membership.error, t)}
        </Text>
      ) : null}

      {creating ? (
        <Card>
          <ListNameForm
            submitLabel={t.lists.create}
            loading={create.isPending}
            error={create.error ? errorMessage(create.error, t) : null}
            onSubmit={createAndAdd}
            onCancel={() => {
              setCreating(false);
              create.reset();
            }}
          />
        </Card>
      ) : lists.isSuccess ? (
        <Button
          label={t.lists.newList}
          variant="secondary"
          leading={<Ionicons name="add" size={20} color={colors.text} />}
          onPress={() => setCreating(true)}
        />
      ) : null}

      <Button label={t.lists.done} onPress={close} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.md, paddingBottom: space.xxl },
  card: { paddingVertical: space.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.control, paddingVertical: space.xs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1 },
  spinner: { marginVertical: space.lg },
});
