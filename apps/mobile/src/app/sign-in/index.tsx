import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { Button, ShevitsaMark, Text, TextField, colors } from '@mestni/ui';
import { SocialSignIn } from '@/components/auth/SocialSignIn';
import { Screen } from '@/components/Screen';
import { useI18n } from '@/i18n/I18nProvider';
import { api, call } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { looksLikeEmail } from '@/lib/format';

/** Step 1: ask for the email and send the 6-digit code. */
export default function SignInEmailScreen() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string; email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [invalid, setInvalid] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const send = async () => {
    const value = email.trim();
    if (!looksLikeEmail(value)) {
      setInvalid(true);
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await call(api.POST('/v1/auth/email/start', { body: { email: value, locale } }));
      router.replace({
        pathname: '/sign-in/code',
        params: { email: value, resendAfter: String(res.resendAfterSec), ...(params.next ? { next: params.next } : {}) },
      });
    } catch (err) {
      setError(err);
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll edges={['bottom']}>
        <ShevitsaMark size={42} />
        <Text variant="title" accessibilityRole="header">
          {t.auth.title}
        </Text>
        <SocialSignIn next={params.next} />
        <Text variant="body" tone="secondary">
          {t.auth.intro}
        </Text>
        <TextField
          label={t.auth.emailLabel}
          placeholder={t.auth.emailPlaceholder}
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            setInvalid(false);
          }}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          keyboardType="email-address"
          returnKeyType="send"
          onSubmitEditing={() => void send()}
          maxLength={254}
          error={invalid ? t.auth.emailInvalid : error ? errorMessage(error, t) : undefined}
        />
        <Button label={t.auth.sendCode} loading={sending} onPress={() => void send()} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
});
