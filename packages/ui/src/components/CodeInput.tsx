import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, fontFamily, radius } from '../theme/tokens';
import { Text } from './Text';

export interface CodeInputProps {
  value: string;
  onChange: (code: string) => void;
  /** Called once all digits are entered. */
  onComplete?: (code: string) => void;
  length?: number;
  /** Spoken label, e.g. "Код от имейла". */
  accessibilityLabel: string;
  error?: boolean;
  /** Raise the keyboard as the screen opens. */
  autoFocus?: boolean;
}

/**
 * The 6-digit sign-in code. One real TextInput (so paste and the iOS/Android
 * one-time-code autofill work) drawn as separate boxes.
 */
export function CodeInput({ value, onChange, onComplete, length = 6, accessibilityLabel, error, autoFocus }: CodeInputProps) {
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const digits = value.split('');
  return (
    <Pressable onPress={() => ref.current?.focus()} accessible={false}>
      <View style={styles.row}>
        {Array.from({ length }).map((_, i) => {
          const filled = i < digits.length;
          const active = focused && i === Math.min(digits.length, length - 1);
          return (
            <View
              key={i}
              style={[
                styles.box,
                {
                  backgroundColor: filled || active ? colors.surface : colors.field,
                  borderColor: error ? colors.error : active ? colors.primary : filled ? colors.text : 'transparent',
                },
              ]}
            >
              <Text style={styles.digit}>{digits[i] ?? ''}</Text>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={ref}
        value={value}
        autoFocus={autoFocus}
        onChangeText={(t) => {
          const code = t.replace(/\D/g, '').slice(0, length);
          onChange(code);
          if (code.length === length) onComplete?.(code);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        // No maxLength: it would cut a pasted "123 456" before the handler strips the space.
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        accessibilityLabel={accessibilityLabel}
        caretHidden
        style={styles.hidden}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  box: {
    flex: 1,
    height: 60,
    borderWidth: 2,
    borderRadius: radius.sm + 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digit: { fontFamily: fontFamily.extrabold, fontSize: 26, lineHeight: 32, color: colors.text },
  hidden: { position: 'absolute', opacity: 0, width: 1, height: 1 },
});
