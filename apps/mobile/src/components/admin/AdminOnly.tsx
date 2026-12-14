import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { EmptyState, Loading } from '@/components/StateView';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/lib/auth';

/** Renders its children for administrators only; everyone else gets a way back. */
export function AdminOnly({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const router = useRouter();
  const { isSignedIn, me } = useAuth();
  if (isSignedIn && !me) return <Loading />;
  if (me?.role !== 'admin') {
    return <EmptyState message={t.admin.noAccess} actions={[{ label: t.common.back, onPress: () => router.replace('/profile') }]} />;
  }
  return <>{children}</>;
}
