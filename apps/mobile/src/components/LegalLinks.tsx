import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import { type LegalDoc, legalUrl } from '@/lib/legal';

/** Links to the public privacy policy and terms of use, in the app's language. */
export function LegalLinks() {
  const { t, locale } = useI18n();
  const links: { doc: LegalDoc; label: string }[] = [
    { doc: 'privacy', label: t.about.privacy },
    { doc: 'terms', label: t.about.terms },
  ];
  return (
    <View>
      {links.map(({ doc, label }) => (
        <Pressable
          key={doc}
          accessibilityRole="link"
          accessibilityLabel={label}
          onPress={() => void Linking.openURL(legalUrl(doc, locale))}
          hitSlop={6}
          style={styles.link}
        >
          <Text variant="caption" tone="secondary" style={styles.underline}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: touch.min, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
});
