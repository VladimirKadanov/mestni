import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { Button, Text, TextField, colors } from '@mestni/ui';
import { Screen } from '@/components/Screen';
import { useI18n } from '@/i18n/I18nProvider';
import { finishAuth } from '@/lib/afterSignIn';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { useUpdateDisplayName } from '@/lib/queries';

/** Pick or change the name shown next to reviews (required before the first review). */
export default function DisplayNameScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const { me } = useAuth();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [name, setName] = useState(me?.displayName ?? '');
  const [empty, setEmpty] = useState(false);
  const update = useUpdateDisplayName();

  const save = () => {
    const value = name.trim();
    if (!value) {
      setEmpty(true);
      return;
    }
    update.mutate(value, { onSuccess: () => finishAuth(router, next) });
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll edges={['bottom']}>
        <Text variant="title" accessibilityRole="header">
          {t.displayName.title}
        </Text>
        <Text variant="body" tone="secondary">
          {t.displayName.intro}
        </Text>
        <TextField
          label={t.displayName.label}
          placeholder={t.displayName.placeholder}
          value={name}
          onChangeText={(v) => {
            setName(v);
            setEmpty(false);
          }}
          autoFocus
          autoComplete="name"
          textContentType="nickname"
          maxLength={50}
          returnKeyType="done"
          onSubmitEditing={save}
          error={empty ? t.displayName.required : update.error ? errorMessage(update.error, t) : undefined}
        />
        <Button label={t.displayName.continue} loading={update.isPending} onPress={save} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
});
