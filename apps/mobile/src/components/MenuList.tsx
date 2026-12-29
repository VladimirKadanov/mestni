import Ionicons from '@expo/vector-icons/Ionicons';
import { Children, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Text, colors, space, touch } from '@mestni/ui';

/** Rows that lead somewhere, in one card with lines between them. */
export function MenuList({ title, children }: { title?: string; children: ReactNode }) {
  const rows = Children.toArray(children);
  if (!rows.length) return null;
  return (
    <View style={styles.group}>
      {title ? (
        <Text variant="overline" tone="secondary" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <Card style={styles.card}>
        {rows.map((row, i) => (
          <View key={i} style={i > 0 && styles.divider}>
            {row}
          </View>
        ))}
      </Card>
    </View>
  );
}

export function MenuRow({
  icon,
  title,
  subtitle,
  value,
  badge,
  tone = 'default',
  external = false,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  subtitle?: string;
  /** The current choice, at the end of the row. */
  value?: string;
  /** Something waiting, e.g. 3 requests. Say it in the subtitle too. */
  badge?: number;
  /** `quiet` for actions that lead nowhere, like signing out. */
  tone?: 'default' | 'quiet' | 'danger';
  /** Opens outside the app. */
  external?: boolean;
  onPress: () => void;
}) {
  const iconColor = tone === 'default' ? colors.primary : tone === 'danger' ? colors.error : colors.textSecondary;
  return (
    <Pressable
      accessibilityRole={external ? 'link' : 'button'}
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name={icon} size={22} color={iconColor} style={styles.icon} />
      <View style={styles.flex}>
        <Text variant="bodyStrong" style={tone === 'danger' && { color: colors.error }}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="caption" tone="secondary">
          {value}
        </Text>
      ) : null}
      {badge ? (
        <View style={styles.badge}>
          <Text variant="label" tone="onPrimary">
            {badge}
          </Text>
        </View>
      ) : null}
      {tone === 'default' ? (
        <Ionicons name={external ? 'open-outline' : 'chevron-forward'} size={18} color={colors.textSecondary} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.xs },
  card: { paddingVertical: space.xxs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.control, paddingVertical: space.xs },
  icon: { width: 24, textAlign: 'center' },
  flex: { flex: 1 },
  badge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
});
