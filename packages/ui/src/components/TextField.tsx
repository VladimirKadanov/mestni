import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { colors, fontFamily, radius, space, touch, typography } from '../theme/tokens';
import { Text } from './Text';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  helper?: string;
  error?: string;
  /** Shows "used / max" under the field when `maxLength` is set. */
  showCounter?: boolean;
  /** Taller multi-line field for review text. */
  multilineHeight?: number;
}

export function TextField({
  label,
  helper,
  error,
  showCounter,
  multilineHeight = 150,
  maxLength,
  value,
  multiline,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.error : focused ? colors.focus : 'transparent';
  return (
    <View style={styles.wrap}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? helper}
        placeholderTextColor={colors.textSecondary}
        value={value}
        maxLength={maxLength}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          { borderColor, backgroundColor: focused ? colors.surface : colors.field },
          multiline && { height: multilineHeight, paddingVertical: space.sm, lineHeight: typography.body.lineHeight },
        ]}
        {...rest}
      />
      {(error || helper || (showCounter && maxLength)) && (
        <View style={styles.footer}>
          <Text variant="caption" tone={error ? 'primary' : 'secondary'} style={styles.flex}>
            {error ?? helper ?? ''}
          </Text>
          {showCounter && maxLength ? (
            <Text variant="caption" tone="secondary">
              {`${value?.length ?? 0} / ${maxLength}`}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  input: {
    minHeight: touch.control,
    borderWidth: 2,
    borderRadius: radius.control,
    paddingHorizontal: space.md,
    fontFamily: fontFamily.regular,
    fontSize: typography.body.fontSize,
    color: colors.text,
  },
  footer: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
});
