import type { Strings } from '@/i18n/strings';
import { fill } from '@/i18n/translate';
import { clock, openLabel, openState, parseHours } from '@/lib/openingHours';

/**
 * Open now? Nothing when the hours are unknown or can't be read. The words say
 * it, not the colour alone. `short` is for cards.
 */
export function OpenStatus({ hours, t, short = false }: { hours: string | null | undefined; t: Strings; short?: boolean }) {
  const week = parseHours(hours);
  if (!week) return null;
  const s = openState(week);
  const soon = s.kind === 'open' && s.soon;
  const brief = s.kind === 'closed' ? t.hours.closed : soon ? fill(t.hours.closesSoon, { time: clock(s.until) }) : t.hours.open;
  // The minute can turn between the server and the browser.
  return (
    <span className={`open-now ${s.kind === 'closed' ? 'closed' : soon ? 'soon' : ''}`} suppressHydrationWarning>
      {short ? brief : openLabel(s, t)}
    </span>
  );
}
