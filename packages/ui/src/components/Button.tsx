import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps } from 'react-native';
import { colors, radius, space, touch } from '../theme/tokens';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: ButtonVariant;
  loading?: boolean;
  /** Icon-only buttons are not supported here: use IconButton (app side) with an accessibilityLabel. */
  leading?: React.ReactNode;
  fullWidth?: boolean;
}

export function Button({
  label,
  variant = 'primary',
  loading = false,
  disabled,
  leading,
  fullWidth = true,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!isDisabled, busy: loading }}
      disabled={isDisabled}
      hitSlop={variant === 'ghost' ? 4 : 0}
      style={({ pressed }) => [
        styles.base,
        fullWidth && styles.fullWidth,
        variant === 'primary' && { backgroundColor: pressed ? colors.primaryPressed : colors.primary },
        variant === 'secondary' && [styles.secondary, pressed && { backgroundColor: colors.field }],
        variant === 'ghost' && [styles.ghost, pressed && { opacity: 0.6 }],
        isDisabled && styles.disabled,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? colors.textOnPrimary : colors.text} />
      ) : (
        <View style={styles.row}>
          {leading}
          <Text
            variant="button"
            style={styles.label}
            tone={variant === 'primary' ? 'onPrimary' : variant === 'ghost' ? 'primary' : 'default'}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touch.control,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: { alignSelf: 'stretch' },
  secondary: { borderWidth: 2, borderColor: colors.text, backgroundColor: 'transparent' },
  ghost: { minHeight: touch.min, paddingHorizontal: space.xs, backgroundColor: 'transparent' },
  disabled: { opacity: 0.45 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs, maxWidth: '100%' },
  // Long labels and large text sizes wrap, centred, instead of leaving the button.
  label: { textAlign: 'center', flexShrink: 1 },
});
