import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors, fontFamily, useMestniFonts } from '@mestni/ui';
import { CloseButton } from '@/components/CloseButton';
import { CrashScreen } from '@/components/CrashScreen';
import { ToastProvider } from '@/components/Toast';
import { I18nProvider, useI18n } from '@/i18n/I18nProvider';
import { AuthProvider } from '@/lib/auth';
import { LocationProvider } from '@/lib/location';
import { shouldRetry } from '@/lib/errors';
import { PrefsProvider } from '@/lib/prefs';
import { useAppFocus } from '@/lib/useAppFocus';

void SplashScreen.preventAutoHideAsync();

/** A link straight to a venue still has Discover under it, so there is a way back. */
export const unstable_settings = { anchor: '(tabs)' };

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  // The splash is still up when the very first screen fails.
  useEffect(() => SplashScreen.hide(), []);
  return <CrashScreen retry={() => void retry()} />;
}

export default function RootLayout() {
  const { loaded, error } = useMestniFonts();
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: shouldRetry }, mutations: { retry: false } } }),
  );

  useAppFocus();

  // Keep the splash up until the fonts are in, so Cyrillic never flashes in a system font.
  // If a font fails to load, carry on with the system font rather than hang.
  const ready = loaded || error != null;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  if (!ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <PrefsProvider>
          <AuthProvider>
            <LocationProvider>
              <StatusBar style="dark" />
              <SafeAreaProvider>
                <ToastProvider>
                  <RootStack />
                </ToastProvider>
              </SafeAreaProvider>
            </LocationProvider>
          </AuthProvider>
        </PrefsProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}

function RootStack() {
  const { t } = useI18n();
  const modal = (title: string) => ({
    presentation: 'modal' as const,
    title,
    // Android has its back arrow there.
    ...(Platform.OS === 'ios' ? { headerRight: () => <CloseButton /> } : {}),
  });
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerTintColor: colors.text,
        headerTitleStyle: { fontFamily: fontFamily.bold, fontSize: 17 },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="venue/[id]/index" options={{ title: '' }} />
      <Stack.Screen name="venue/[id]/review" options={modal(t.review.titleNew)} />
      <Stack.Screen name="venue/[id]/save" options={modal(t.lists.saveTitle)} />
      <Stack.Screen name="venue/[id]/photos" options={{ title: t.photos.title }} />
      <Stack.Screen name="lists/index" options={{ title: t.lists.title }} />
      <Stack.Screen name="lists/[listId]" options={{ title: '' }} />
      <Stack.Screen name="rankings" options={{ title: t.rankings.title }} />
      <Stack.Screen name="report/[reviewId]" options={modal(t.report.title)} />
      <Stack.Screen name="sign-in/index" options={modal(t.auth.title)} />
      <Stack.Screen name="sign-in/code" options={modal(t.auth.title)} />
      <Stack.Screen name="display-name" options={modal(t.displayName.title)} />
      {/* Venue owners and administration (stage 3) */}
      <Stack.Screen name="venue/[id]/claim" options={modal(t.claim.title)} />
      <Stack.Screen name="venue/[id]/edit" options={modal(t.venueEdit.title)} />
      <Stack.Screen name="venue/[id]/reply" options={modal(t.ownerReply.titleNew)} />
      <Stack.Screen name="claims/index" options={{ title: t.myClaims.title }} />
      <Stack.Screen name="admin/index" options={{ title: t.admin.title }} />
      <Stack.Screen name="admin/reports" options={{ title: t.admin.reports }} />
      <Stack.Screen name="admin/claims" options={{ title: t.admin.claims }} />
      {/* Paid plan, offers, reservations, statistics (stage 4) */}
      <Stack.Screen name="offers" options={{ title: t.offers.title }} />
      <Stack.Screen name="reservations/index" options={{ title: t.reservations.mine }} />
      <Stack.Screen name="venue/[id]/reserve" options={modal(t.reserve.title)} />
      <Stack.Screen name="venue/[id]/manage/index" options={{ title: t.manage.title }} />
      <Stack.Screen name="venue/[id]/manage/offers" options={{ title: t.manage.offers }} />
      <Stack.Screen name="venue/[id]/manage/offer" options={modal(t.manageOffers.titleNew)} />
      <Stack.Screen name="venue/[id]/manage/reservations" options={{ title: t.manage.reservations }} />
      <Stack.Screen name="venue/[id]/manage/stats" options={{ title: t.manage.stats }} />
      <Stack.Screen name="venue/[id]/manage/photos" options={{ title: t.manage.photos }} />
      <Stack.Screen name="admin/plans" options={{ title: t.adminPlans.title }} />
      <Stack.Screen name="admin/venue-plan" options={{ title: t.manage.adminPlan }} />
    </Stack>
  );
}
