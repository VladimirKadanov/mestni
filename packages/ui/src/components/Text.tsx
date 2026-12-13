import { Text as RNText, type TextProps as RNTextProps } from 'react-native';
import { colors, typography, type TypeVariant } from '../theme/tokens';

export type TextTone = 'default' | 'secondary' | 'muted' | 'primary' | 'trust' | 'onPrimary';

const toneColor: Record<TextTone, string> = {
  default: colors.text,
  secondary: colors.textSecondary,
  muted: colors.textMuted,
  primary: colors.primary,
  trust: colors.trust,
  onPrimary: colors.textOnPrimary,
};

export interface TextProps extends RNTextProps {
  variant?: TypeVariant;
  tone?: TextTone;
}

/** All text in the app goes through this, so type and color stay on the scale. */
export function Text({ variant = 'body', tone = 'default', style, ...rest }: TextProps) {
  return <RNText {...rest} style={[typography[variant], { color: toneColor[tone] }, style]} />;
}
