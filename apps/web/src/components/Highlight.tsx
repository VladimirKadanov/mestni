import type { City } from '@/lib/types';
import { publicCall } from '~/lib/api';
import type { I18n } from '~/lib/i18n';
import { CountTap, CountView } from './Count';
import { VenueCard } from './VenueCard';

/**
 * One venue on the paid plan, above the results and apart from them. Labeled
 * as an advertisement, with who pays and how it was picked (EU Digital
 * Services Act, Art. 26). Nothing at all when no venue pays. Never beside a
 * ranking.
 */
export async function Highlight({ city, cuisine, i18n }: { city: City; cuisine?: string; i18n: I18n }) {
  const { ads } = i18n.t;
  // The page is just as good without the ad.
  const found = await publicCall((api) =>
    api.GET('/v1/highlights', { params: { query: { city: city.slug, ...(cuisine ? { cuisine } : {}) } } }),
  ).catch(() => null);
  const venue = found?.items[0]?.venue;
  if (!venue) return null;
  return (
    <aside className="ad" aria-label={ads.label}>
      <CountView venueId={venue.id} type="highlight_view">
        <div className="stack-sm">
          <p className="row small">
            <span className="badge warm">{ads.label}</span> {ads.highlightedBy}
          </p>
          <CountTap venueId={venue.id} type="highlight_open">
            <VenueCard venue={venue} i18n={i18n} heading="h2" />
          </CountTap>
          <details className="small">
            <summary>{ads.why}</summary>
            <p>{ads.explanation}</p>
          </details>
        </div>
      </CountView>
    </aside>
  );
}
