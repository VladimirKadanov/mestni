import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Button, ShevitsaMark, Text, colors, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { errorMessage } from '@/lib/errors';

export function Loading() {
  const { t } = useI18n();
  return (
    <View style={styles.center} accessibilityLabel={t.common.loading}>
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.center}>
      <Text variant="body" tone="secondary" style={styles.text}>
        {errorMessage(error, t)}
      </Text>
      {onRetry ? <Button label={t.common.retry} variant="secondary" fullWidth={false} onPress={onRetry} /> : null}
    </View>
  );
}

export interface EmptyAction {
  label: string;
  onPress: () => void;
}

export function EmptyState({ message, actions = [] }: { message: string; actions?: EmptyAction[] }) {
  return (
    <View style={styles.center}>
      <ShevitsaMark size={35} />
      <Text variant="body" tone="secondary" style={styles.text}>
        {message}
      </Text>
      {actions.map((a) => (
        <Button key={a.label} label={a.label} variant="secondary" fullWidth={false} onPress={a.onPress} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  text: { textAlign: 'center' },
});
