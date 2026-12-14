import { useRouter } from 'expo-router';
import { AdminOnly } from '@/components/admin/AdminOnly';
import { EntryCard } from '@/components/owner/ProfileOwnerSection';
import { Screen } from '@/components/Screen';
import { useI18n } from '@/i18n/I18nProvider';

/** Administration (role `admin`): the reports queue and the claims queue. */
export default function AdminScreen() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <AdminOnly>
      <Screen scroll edges={['bottom']}>
        <EntryCard
          icon="flag-outline"
          title={t.admin.reports}
          subtitle={t.admin.reportsEntry}
          onPress={() => router.push('/admin/reports')}
        />
        <EntryCard
          icon="storefront-outline"
          title={t.admin.claims}
          subtitle={t.admin.claimsEntry}
          onPress={() => router.push('/admin/claims')}
        />
      </Screen>
    </AdminOnly>
  );
}
