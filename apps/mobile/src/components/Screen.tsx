import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useContext, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { colors, space } from '@mestni/ui';

interface ScreenProps {
  children: ReactNode;
  /** Scroll the content (forms, venue page). Lists bring their own FlatList instead. */
  scroll?: boolean;
  /** Safe-area edges to pad. Screens under a header skip 'top'. */
  edges?: Edge[];
  contentStyle?: ScrollViewProps['contentContainerStyle'];
  refreshControl?: ScrollViewProps['refreshControl'];
}

/**
 * Linen background, safe areas and the standard side padding. A scrolling
 * screen also keeps its fields clear of the keyboard: iOS insets the scroll
 * view itself (right in modals too); Android draws edge to edge, so the
 * window no longer shrinks and the view has to.
 */
export function Screen({ children, scroll = false, edges = ['top'], contentStyle, refreshControl }: ScreenProps) {
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const body = (
    <SafeAreaView edges={edges} style={styles.root}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, contentStyle]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets
          refreshControl={refreshControl}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.flex, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
  if (!scroll || Platform.OS !== 'android') return body;
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={styles.root}>
      {body}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: space.md, gap: space.md },
});
