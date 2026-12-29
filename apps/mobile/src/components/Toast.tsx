import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, colors, palette, radius, space, touch } from '@mestni/ui';
import { tapSuccess } from '@/lib/haptics';

interface ToastOptions {
  /** A button in the toast, e.g. "Undo". The toast then stays longer. */
  action?: { label: string; onPress: () => void };
}
type Show = (message: string, options?: ToastOptions) => void;

const ToastContext = createContext<Show>(() => {});

const SHOWN_MS = 2800;
const WITH_ACTION_MS = 6000;
/** Clear of the tab bar, which is under it on the main screens. */
const ABOVE_TABS = 72;

/**
 * One short confirmation at the bottom of the screen: what was just saved,
 * and sometimes "Undo". For errors use a text next to what failed instead.
 * On iPhone it sits under open modals, so show it as the modal closes.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<(ToastOptions & { id: number; message: string }) | null>(null);
  const count = useRef(0);
  const [opacity] = useState(() => new Animated.Value(0));

  const show = useCallback<Show>((message, options = {}) => {
    count.current += 1;
    setToast({ id: count.current, message, ...options });
    if (!options.action) tapSuccess();
    // Android reads the live region; VoiceOver has to be told.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    opacity.setValue(0);
    const fade = (to: number, done?: () => void) =>
      Animated.timing(opacity, { toValue: to, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start(
        ({ finished }) => finished && done?.(),
      );
    fade(1);
    const timer = setTimeout(() => fade(0, () => setToast(null)), toast.action ? WITH_ACTION_MS : SHOWN_MS);
    return () => clearTimeout(timer);
  }, [toast, opacity]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={[styles.wrap, { bottom: insets.bottom + ABOVE_TABS, opacity }]}
          accessibilityLiveRegion="polite"
        >
          <View style={styles.toast}>
            <Text variant="label" style={styles.text}>
              {toast.message}
            </Text>
            {toast.action ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => {
                  toast.action?.onPress();
                  setToast(null);
                }}
                style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
              >
                <Text variant="label" style={styles.actionText}>
                  {toast.action.label}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): Show {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: touch.min,
    maxWidth: 480,
    paddingHorizontal: space.md,
    borderRadius: radius.control,
    backgroundColor: colors.text,
  },
  text: { color: palette.linen, flexShrink: 1, paddingVertical: space.sm },
  action: { minHeight: touch.min, justifyContent: 'center' },
  actionText: { color: palette.linen, textDecorationLine: 'underline' },
});
