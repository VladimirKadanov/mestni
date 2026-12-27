import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { colors, fontFamily, useMestniFonts } from '@mestni/ui';
import { I18nProvider, useI18n } from '@/i18n/I18nProvider';
import { AuthProvider } from '@/lib/auth';
import { LocationProvider } from '@/lib/location';
import { shouldRetry } from '@/lib/errors';
import { PrefsProvider } from '@/lib/prefs';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { loaded, error } = useMestniFonts();
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: shouldRetry }, mutations: { retry: false } } }),
  );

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
              <RootStack />
            </LocationProvider>
          </AuthProvider>
        </PrefsProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}

function RootStack() {
  const { t } = useI18n();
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
      <Stack.Screen name="venue/[id]/review" options={{ presentation: 'modal', title: t.review.titleNew }} />
      <Stack.Screen name="venue/[id]/save" options={{ presentation: 'modal', title: t.lists.saveTitle }} />
      <Stack.Screen name="venue/[id]/photos" options={{ title: t.photos.title }} />
      <Stack.Screen name="lists/index" options={{ title: t.lists.title }} />
      <Stack.Screen name="lists/[listId]" options={{ title: '' }} />
      <Stack.Screen name="rankings" options={{ title: t.rankings.title }} />
      <Stack.Screen name="report/[reviewId]" options={{ presentation: 'modal', title: t.report.title }} />
      <Stack.Screen name="sign-in/index" options={{ presentation: 'modal', title: t.auth.title }} />
      <Stack.Screen name="sign-in/code" options={{ presentation: 'modal', title: t.auth.title }} />
      <Stack.Screen name="display-name" options={{ presentation: 'modal', title: t.displayName.title }} />
      {/* Venue owners and administration (stage 3) */}
      <Stack.Screen name="venue/[id]/claim" options={{ presentation: 'modal', title: t.claim.title }} />
      <Stack.Screen name="venue/[id]/edit" options={{ presentation: 'modal', title: t.venueEdit.title }} />
      <Stack.Screen name="venue/[id]/reply" options={{ presentation: 'modal', title: t.ownerReply.titleNew }} />
      <Stack.Screen name="claims/index" options={{ title: t.myClaims.title }} />
      <Stack.Screen name="admin/index" options={{ title: t.admin.title }} />
      <Stack.Screen name="admin/reports" options={{ title: t.admin.reports }} />
      <Stack.Screen name="admin/claims" options={{ title: t.admin.claims }} />
      {/* Paid plan, offers, reservations, statistics (stage 4) */}
      <Stack.Screen name="offers" options={{ title: t.offers.title }} />
      <Stack.Screen name="reservations/index" options={{ title: t.reservations.mine }} />
      <Stack.Screen name="venue/[id]/reserve" options={{ presentation: 'modal', title: t.reserve.title }} />
      <Stack.Screen name="venue/[id]/manage/index" options={{ title: t.manage.title }} />
      <Stack.Screen name="venue/[id]/manage/offers" options={{ title: t.manage.offers }} />
      <Stack.Screen name="venue/[id]/manage/offer" options={{ presentation: 'modal', title: t.manageOffers.titleNew }} />
      <Stack.Screen name="venue/[id]/manage/reservations" options={{ title: t.manage.reservations }} />
      <Stack.Screen name="venue/[id]/manage/stats" options={{ title: t.manage.stats }} />
      <Stack.Screen name="venue/[id]/manage/photos" options={{ title: t.manage.photos }} />
      <Stack.Screen name="admin/plans" options={{ title: t.adminPlans.title }} />
      <Stack.Screen name="admin/venue-plan" options={{ title: t.manage.adminPlan }} />
    </Stack>
  );
}
