import { getLocales } from 'expo-localization';
import { StyleSheet, View } from 'react-native';
import { Button, ShevitsaMark, Text, colors, space } from '@mestni/ui';
import { strings } from '@/i18n/strings';
import { pickLocale } from '@/i18n/translate';
import { readValue } from '@/lib/storage';

/**
 * Shown when a screen throws while drawing. It may stand in for the whole
 * app, providers included, so it reads the language by itself.
 */
export function CrashScreen({ retry }: { retry: () => void }) {
  const t = strings[pickLocale(readValue('locale'), getLocales()[0]?.languageCode)];
  return (
    <View style={styles.root}>
      <ShevitsaMark size={42} />
      <Text variant="body" style={styles.text}>
        {t.common.crashed}
      </Text>
      <Button label={t.common.retry} fullWidth={false} onPress={retry} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl, backgroundColor: colors.background },
  text: { textAlign: 'center' },
});
