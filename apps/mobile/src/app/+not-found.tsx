import { Stack, useRouter } from 'expo-router';
import { EmptyState } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';

/** A link to a page the app doesn't have. */
export default function NotFoundScreen() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <EmptyState
        message={t.common.pageNotFound}
        actions={[{ label: t.common.toHome, onPress: () => router.replace('/') }]}
      />
    </>
  );
}
