import { Linking, Pressable, StyleSheet } from 'react-native';
import { Text, touch } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';

export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

/** ODbL requires this credit, with the link, wherever venue data is shown. */
export function OsmAttribution({ withNote = false }: { withNote?: boolean }) {
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t.about.osm}
      onPress={() => void Linking.openURL(OSM_COPYRIGHT_URL)}
      hitSlop={6}
      style={styles.wrap}
    >
      {withNote ? (
        <Text variant="caption" tone="secondary">
          {t.about.osmNote}
        </Text>
      ) : null}
      <Text variant="caption" tone="secondary" style={styles.link}>
        {t.about.osm}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { minHeight: touch.min, justifyContent: 'center' },
  link: { textDecorationLine: 'underline' },
});
