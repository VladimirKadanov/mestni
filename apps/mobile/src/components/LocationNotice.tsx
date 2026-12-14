import * as Linking from 'expo-linking';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { Button, Card, Text, colors, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { isLocationProblem, useLocation } from '@/lib/location';

/**
 * What happened when we tried to find the person, and what they can do:
 * ask again, open the system settings, or retry. Renders nothing when there
 * is nothing to say.
 */
export function LocationNotice({ onDismiss }: { onDismiss?: () => void }) {
  const { t } = useI18n();
  const { status, locate } = useLocation();

  if (status === 'locating') {
    return (
      <View style={styles.row} accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.primary} />
        <Text variant="caption" tone="secondary">
          {t.near.locating}
        </Text>
      </View>
    );
  }
  if (!isLocationProblem(status)) return null;

  const web = Platform.OS === 'web';
  const message = {
    denied: t.near.denied,
    blocked: web ? t.near.blockedWeb : t.near.blocked,
    servicesOff: t.near.servicesOff,
    timeout: t.near.timeout,
    unavailable: t.near.unavailable,
  }[status];
  // openSettings opens this app's page, where the permission lives. The
  // phone-wide location switch is elsewhere, so it is not offered for servicesOff.
  const canOpenSettings = !web && status === 'blocked';

  return (
    <Card style={styles.card}>
      {status === 'denied' || status === 'blocked' ? (
        <Text variant="bodyStrong">{t.near.deniedTitle}</Text>
      ) : null}
      <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
        {message}
      </Text>
      <View style={styles.actions}>
        {canOpenSettings ? (
          <Button
            label={t.near.openSettings}
            variant="secondary"
            fullWidth={false}
            onPress={() => void Linking.openSettings()}
          />
        ) : null}
        {status === 'denied' ? (
          <Button label={t.near.allow} variant="secondary" fullWidth={false} onPress={() => void locate()} />
        ) : status !== 'unavailable' ? (
          <Button label={t.common.retry} variant="ghost" fullWidth={false} onPress={() => void locate()} />
        ) : null}
        {onDismiss ? <Button label={t.common.close} variant="ghost" fullWidth={false} onPress={onDismiss} /> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
