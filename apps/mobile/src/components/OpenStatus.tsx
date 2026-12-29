import { StyleSheet, View } from 'react-native';
import { Text, colors, fontFamily, palette } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';
import type { Strings } from '@/i18n/strings';
import { clock, openLabel, openState, parseHours, type OpenState } from '@/lib/openingHours';
import { fill } from '@/i18n/translate';

/** Open now? Null when the hours are unknown or can't be read. */
export function venueOpenState(hours: string | null | undefined): OpenState | null {
  const week = parseHours(hours);
  return week ? openState(week) : null;
}

/** For a row in a list: "Open", "Closes at 23:00" or "Closed". */
export function shortOpenLabel(state: OpenState, t: Strings): string {
  if (state.kind === 'closed') return t.hours.closed;
  if (state.kind === 'open' && state.soon) return fill(t.hours.closesSoon, { time: clock(state.until) });
  return t.hours.open;
}

/** A dot and the words: green when open, dark grey when closing soon, light grey when closed. Never colour alone. */
export function OpenStatus({ state, short = false }: { state: OpenState; short?: boolean }) {
  const { t } = useI18n();
  const closed = state.kind === 'closed';
  const soon = state.kind === 'open' && state.soon;
  return (
    <View style={styles.row}>
      <View
        style={[styles.dot, { backgroundColor: closed ? palette.dashed : soon ? colors.textSecondary : colors.trust }]}
      />
      <Text
        variant={short ? 'caption' : 'label'}
        tone={closed || soon ? 'secondary' : 'trust'}
        style={[styles.text, short && !closed && { fontFamily: fontFamily.semibold }]}
      >
        {short ? shortOpenLabel(state, t) : openLabel(state, t)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flexShrink: 1 },
});
