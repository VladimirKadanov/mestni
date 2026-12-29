import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, colors, radius, space } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';

/** A short choice over the current screen. Closes with a tap outside or the system back. */
export function BottomSheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.outside} accessibilityRole="button" accessibilityLabel={t.common.close} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.md }]} accessibilityViewIsModal>
          <View style={styles.handle} />
          <Text variant="heading" accessibilityRole="header">
            {title}
          </Text>
          <ScrollView bounces={false}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  outside: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(35, 28, 23, 0.35)' },
  sheet: {
    maxHeight: '80%',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingTop: space.xs,
    borderTopLeftRadius: radius.card + 4,
    borderTopRightRadius: radius.card + 4,
    backgroundColor: colors.background,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: space.xs },
});
