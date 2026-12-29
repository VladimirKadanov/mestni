import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, CodeInput, Text, space } from '@mestni/ui';
import { Screen } from '@/components/Screen';
import { useI18n } from '@/i18n/I18nProvider';
import { afterSessionStart } from '@/lib/afterSignIn';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorCode, errorMessage } from '@/lib/errors';
import { useCountdown } from '@/lib/useCountdown';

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
  const [wait, restartWait] = useCountdown(Number(params.resendAfter) || 60);
  const [resending, setResending] = useState(false);

  const verify = async (value: string) => {
    if (busy || value.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const session = await call(api.POST('/v1/auth/email/verify', { body: { email, code: value } }));
      await signIn(session);
      afterSessionStart(router, session, params.next);
    } catch (err) {
      setError(err);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(null);
    setResending(true);
    try {
      const res = await call(api.POST('/v1/auth/email/start', { body: { email, locale } }));
      restartWait(res.resendAfterSec);
      // Digits of the old code are of no use now.
      setCode('');
    } catch (err) {
      setError(err);
    } finally {
      setResending(false);
    }
  };

  const burned = errorCode(error) === 'code_attempts_exceeded';

  return (
    <Screen scroll edges={['bottom']}>
      <Text variant="title" accessibilityRole="header">
        {t.auth.codeTitle}
      </Text>
      <Text variant="body" tone="secondary">
        {fill(t.auth.codeIntro, { email })}
      </Text>
      <CodeInput
        value={code}
        autoFocus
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
          loading={resending}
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
  );
}

const styles = StyleSheet.create({
  links: { gap: space.xs },
});
