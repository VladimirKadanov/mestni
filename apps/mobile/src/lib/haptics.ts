import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Small taps that confirm an action. Silent where there is no motor, or when the phone has them off. */
const on = Platform.OS !== 'web';

/** A choice changed: a rating, a date, a tick. */
export function tapTick(): void {
  if (on) void Haptics.selectionAsync().catch(() => {});
}

/** Something was saved or sent. */
export function tapSuccess(): void {
  if (on) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}
