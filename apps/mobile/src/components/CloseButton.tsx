import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { colors, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';

/** Closes a modal. On iPhone they have no back button, and pulling the sheet down isn't obvious to everyone. */
export function CloseButton() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t.common.close}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      style={styles.button}
    >
      <Ionicons name="close" size={24} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
});
