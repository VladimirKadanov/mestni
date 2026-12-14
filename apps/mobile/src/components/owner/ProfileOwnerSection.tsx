import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Text, colors, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { venueName } from '@/lib/format';
import { showClaimsEntry } from '@/lib/owner';
import { useMyClaims } from '@/lib/ownerQueries';
import type { Me } from '@/lib/types';

/**
 * Profile entries for owners and administrators: "My venues" (only when the
 * person owns one), "My claims" (only with a claim or a venue) and
 * "Administration" (admins only). Renders nothing for everyone else.
 */
export function ProfileOwnerSection({ me }: { me: Me }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const claims = useMyClaims(true);
  const claimCount = claims.data?.length ?? 0;

  return (
    <>
      {me.ownedVenues.length ? (
        <>
          <Text variant="overline" tone="secondary">
            {t.owner.myVenues}
          </Text>
          {me.ownedVenues.map((v) => (
            <EntryCard
              key={v.id}
              icon="storefront-outline"
              title={venueName(v, locale)}
              onPress={() => router.push({ pathname: '/venue/[id]', params: { id: v.id } })}
            />
          ))}
        </>
      ) : null}
      {showClaimsEntry(me, claimCount) ? (
        <EntryCard
          icon="document-text-outline"
          title={t.myClaims.title}
          subtitle={t.myClaims.profileEntry}
          onPress={() => router.push('/claims')}
        />
      ) : null}
      {me.role === 'admin' ? (
        <EntryCard
          icon="shield-checkmark-outline"
          title={t.admin.title}
          subtitle={t.admin.profileEntry}
          onPress={() => router.push('/admin')}
        />
      ) : null}
    </>
  );
}

export function EntryCard({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}: ${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => pressed && { opacity: 0.8 }}
    >
      <Card style={styles.entry}>
        <Ionicons name={icon} size={24} color={colors.primary} />
        <View style={styles.flex}>
          <Text variant="bodyStrong">{title}</Text>
          {subtitle ? (
            <Text variant="caption" tone="secondary">
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  entry: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
});
