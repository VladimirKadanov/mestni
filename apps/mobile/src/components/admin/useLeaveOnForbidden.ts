import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Alert, Platform } from 'react-native';
import { useI18n } from '@/i18n/I18nProvider';
import { meQueryKey } from '@/lib/auth';
import { isForbidden } from '@/lib/owner';

/**
 * Admin screens: a 403 means the person is no longer an administrator.
 * Refresh the profile (so Profile drops the entry), say so once and go back
 * to Profile.
 */
export function useLeaveOnForbidden(...errors: unknown[]) {
  const { t } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const left = useRef(false);
  const forbidden = errors.some(isForbidden);
  useEffect(() => {
    if (!forbidden || left.current) return;
    left.current = true;
    void qc.invalidateQueries({ queryKey: meQueryKey });
    qc.removeQueries({ queryKey: ['admin'] });
    if (Platform.OS === 'web') globalThis.alert?.(t.admin.noAccess);
    else Alert.alert(t.admin.noAccess);
    router.replace('/profile');
  }, [forbidden, qc, router, t]);
  return forbidden;
}
