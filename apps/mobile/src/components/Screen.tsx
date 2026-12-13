import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { colors, space } from '@mestni/ui';

interface ScreenProps {
  children: ReactNode;
  /** Scroll the content (forms, venue page). Lists bring their own FlatList instead. */
  scroll?: boolean;
  /** Safe-area edges to pad. Screens under a header skip 'top'. */
  edges?: Edge[];
  contentStyle?: ScrollViewProps['contentContainerStyle'];
}

/** Linen background, safe areas and the standard side padding. */
export function Screen({ children, scroll = false, edges = ['top'], contentStyle }: ScreenProps) {
  return (
    <SafeAreaView edges={edges} style={styles.root}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, contentStyle]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.flex, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: space.md, gap: space.md },
});
