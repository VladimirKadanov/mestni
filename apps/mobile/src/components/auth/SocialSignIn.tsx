import { useQuery } from '@tanstack/react-query';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text, colors, radius, space, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { afterSessionStart } from '@/lib/afterSignIn';
import { api, call } from '@/lib/api';
import { appleSignInAvailable, signInWithApple } from '@/lib/appleSignIn';
import { useAuth } from '@/lib/auth';
import { GoogleButton, googleSignInAvailable, signInWithGoogle } from '@/lib/googleSignIn';
import { socialSignInErrorMessage } from '@/lib/socialAuth';
import type { Session } from '@/lib/types';

/**
 * "Continue with Apple" (iPhone) and "Continue with Google" above the email
 * form. Each shows only when the API offers it (GET /v1/auth/providers) and
 * this build can do it; otherwise this renders nothing and the sign-in screen
 * looks as before. A success takes the same path as the email code.
 */
export function SocialSignIn({ next }: { next?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const { signIn } = useAuth();
  const providers = useQuery({
    queryKey: ['auth', 'providers'],
    queryFn: () => call(api.GET('/v1/auth/providers')),
    staleTime: 10 * 60_000,
  });
  const [appleReady, setAppleReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let alive = true;
    void appleSignInAvailable().then((ok) => alive && setAppleReady(ok));
    return () => {
      alive = false;
    };
  }, []);

  const showApple = providers.data?.apple === true && appleReady;
  const showGoogle = providers.data?.google === true && googleSignInAvailable();
  if (!showApple && !showGoogle) return null;

  const run = async (start: () => Promise<Session | null>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await start();
      if (!session) return; // Cancelled: nothing to say.
      await signIn(session);
      afterSessionStart(router, session, next);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const apple = () =>
    run(async () => {
      const result = await signInWithApple();
      return result ? call(api.POST('/v1/auth/apple', { body: result })) : null;
    });

  const google = () =>
    run(async () => {
      const result = await signInWithGoogle();
      return result ? call(api.POST('/v1/auth/google', { body: { idToken: result.idToken } })) : null;
    });

  return (
    <View style={styles.root}>
      {showApple ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={radius.control}
          style={styles.apple}
          onPress={() => void apple()}
        />
      ) : null}
      {showGoogle ? <GoogleButton onPress={() => void google()} disabled={busy} /> : null}
      {busy ? (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.primary} />
          <Text variant="caption" tone="secondary">
            {t.socialAuth.signingIn}
          </Text>
        </View>
      ) : null}
      {error ? (
        <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
          {socialSignInErrorMessage(error, t)}
        </Text>
      ) : null}
      <View style={styles.row} accessibilityRole="text">
        <View style={styles.rule} />
        <Text variant="caption" tone="secondary">
          {t.socialAuth.orEmail}
        </Text>
        <View style={styles.rule} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  apple: { width: '100%', height: touch.control },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
});
