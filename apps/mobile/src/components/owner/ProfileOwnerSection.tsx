import { useRouter } from 'expo-router';
import { MenuList, MenuRow } from '@/components/MenuList';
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
    <MenuList title={me.ownedVenues.length ? t.owner.myVenues : undefined}>
      {me.ownedVenues.map((v) => (
        <MenuRow
          key={v.id}
          icon="storefront-outline"
          title={venueName(v, locale)}
          onPress={() => router.push({ pathname: '/venue/[id]', params: { id: v.id } })}
        />
      ))}
      {showClaimsEntry(me, claimCount) ? (
        <MenuRow
          icon="document-text-outline"
          title={t.myClaims.title}
          subtitle={t.myClaims.profileEntry}
          onPress={() => router.push('/claims')}
        />
      ) : null}
      {me.role === 'admin' ? (
        <MenuRow
          icon="shield-checkmark-outline"
          title={t.admin.title}
          subtitle={t.admin.profileEntry}
          onPress={() => router.push('/admin')}
        />
      ) : null}
    </MenuList>
  );
}
