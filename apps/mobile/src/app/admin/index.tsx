import { useRouter } from 'expo-router';
import { AdminOnly } from '@/components/admin/AdminOnly';
import { MenuList, MenuRow } from '@/components/MenuList';
import { Screen } from '@/components/Screen';
import { useI18n } from '@/i18n/I18nProvider';

/** Administration (role `admin`): the reports queue, the claims queue and paid plans. */
export default function AdminScreen() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <AdminOnly>
      <Screen scroll edges={['bottom']}>
        <MenuList>
          <MenuRow
            icon="flag-outline"
            title={t.admin.reports}
            subtitle={t.admin.reportsEntry}
            onPress={() => router.push('/admin/reports')}
          />
          <MenuRow
            icon="storefront-outline"
            title={t.admin.claims}
            subtitle={t.admin.claimsEntry}
            onPress={() => router.push('/admin/claims')}
          />
          <MenuRow
            icon="card-outline"
            title={t.adminPlans.title}
            subtitle={t.adminPlans.entry}
            onPress={() => router.push('/admin/plans')}
          />
        </MenuList>
      </Screen>
    </AdminOnly>
  );
}
