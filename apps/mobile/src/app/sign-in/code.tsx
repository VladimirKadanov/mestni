import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { Button, CodeInput, Text, colors, space } from '@mestni/ui';
import { Screen } from '@/components/Screen';
import { useI18n } from '@/i18n/I18nProvider';
import { finishAuth } from '@/lib/afterSignIn';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorCode, errorMessage } from '@/lib/errors';

/** Step 2: enter the emailed code. New accounts go on to pick a display name. */
export default function SignInCodeScreen() {
  const { t, locale, fill } = useI18n();
  const router = useRouter();
  const { signIn } = useAuth();
  const params = useLocalSearchParams<{ email: string; next?: string; resendAfter?: string }>();
  const email = params.email ?? '';

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [wait, setWait] = useState(() => Number(params.resendAfter) || 60);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const verify = async (value: string) => {
    if (busy || value.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const session = await call(api.POST('/v1/auth/email/verify', { body: { email, code: value } }));
      await signIn(session);
      if (session.isNewUser || !session.user.displayName) {
        router.replace({ pathname: '/display-name', params: params.next ? { next: params.next } : {} });
      } else {
        finishAuth(router, params.next);
      }
    } catch (err) {
      setError(err);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(null);
    try {
      const res = await call(api.POST('/v1/auth/email/start', { body: { email, locale } }));
      setWait(res.resendAfterSec);
    } catch (err) {
      setError(err);
    }
  };

  const burned = errorCode(error) === 'code_attempts_exceeded';

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll edges={['bottom']}>
        <Text variant="title" accessibilityRole="header">
          {t.auth.codeTitle}
        </Text>
        <Text variant="body" tone="secondary">
          {fill(t.auth.codeIntro, { email })}
        </Text>
        <CodeInput
          value={code}
          onChange={(v) => {
            setCode(v);
            if (error) setError(null);
          }}
          onComplete={(v) => void verify(v)}
          accessibilityLabel={t.auth.codeLabel}
          error={error != null}
        />
        {error ? (
          <Text variant="body" tone="primary" accessibilityLiveRegion="polite">
            {errorMessage(error, t)}
          </Text>
        ) : null}
        <Button label={t.auth.verify} loading={busy} disabled={code.length !== 6 || burned} onPress={() => void verify(code)} />
        <View style={styles.links}>
          <Button
            label={wait > 0 ? fill(t.auth.resendIn, { seconds: wait }) : t.auth.resend}
            variant={burned ? 'secondary' : 'ghost'}
            disabled={wait > 0}
            onPress={() => void resend()}
          />
          <Button
            label={t.auth.changeEmail}
            variant="ghost"
            onPress={() =>
              router.replace({ pathname: '/sign-in', params: { email, ...(params.next ? { next: params.next } : {}) } })
            }
          />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  links: { gap: space.xs },
});
