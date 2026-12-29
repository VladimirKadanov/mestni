import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type Ref } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import { colors, fontFamily, radius, space, touch, typography } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';

/** The search box: looks like the one on Discover that opens this screen, with a clear button. */
export function SearchField({
  value,
  onChange,
  onSubmit,
  ref,
}: {
  value: string;
  onChange: (text: string) => void;
  onSubmit?: () => void;
  ref?: Ref<TextInputInstance>;
}) {
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.box, focused && styles.focused]}>
      <Ionicons name="search" size={20} color={colors.textSecondary} />
      <TextInput
        ref={ref}
        accessibilityLabel={t.search.fieldLabel}
        accessibilityHint={t.search.hint}
        placeholder={t.search.placeholder}
        placeholderTextColor={colors.textSecondary}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        maxLength={100}
        style={styles.input}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.common.clear}
          onPress={() => onChange('')}
          hitSlop={4}
          style={styles.clear}
        >
          <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: touch.control,
    paddingLeft: space.md - 2,
    borderRadius: radius.control,
    // Always there, so nothing moves when it shows.
    borderWidth: 2,
    borderColor: colors.field,
    backgroundColor: colors.field,
  },
  focused: { borderColor: colors.focus, backgroundColor: colors.surface },
  input: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    paddingVertical: space.sm,
    paddingRight: space.xs,
    fontFamily: fontFamily.regular,
    fontSize: typography.body.fontSize,
    color: colors.text,
    // The browser preview's own focus ring sits inside the box, out of place.
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  clear: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
});
