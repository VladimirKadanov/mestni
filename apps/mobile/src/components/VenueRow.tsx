import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { VenueCard } from '@mestni/ui';
import { CoverThumb } from '@/components/photos/CoverThumb';
import { useI18n } from '@/i18n/I18nProvider';
import { reviewCountLabel, scoreLabel, venueMeta, venueName } from '@/lib/format';
import type { VenueSummary } from '@/lib/types';
import { OpenStatus, shortOpenLabel, venueOpenState } from './OpenStatus';

/** A venue in any list: photo (or its pattern), name, cuisine, reviews, open now, score. Opens the venue. */
export function VenueRow({
  venue,
  leading,
  spokenPrefix,
  onOpen,
}: {
  venue: VenueSummary;
  /** Instead of the photo, e.g. a rank. */
  leading?: ReactNode;
  /** Spoken before the score, e.g. "3rd place". */
  spokenPrefix?: string;
  /** Runs as the venue opens, e.g. to count a tap on an ad. */
  onOpen?: () => void;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const state = venueOpenState(venue.openingHours);
  const score = scoreLabel(venue.score, t, locale);
  return (
    <VenueCard
      name={venueName(venue, locale)}
      meta={venueMeta(venue, locale)}
      reviewCountLabel={venue.score.reviewCount ? reviewCountLabel(venue.score.reviewCount, t, locale) : t.browse.beFirst}
      score={venue.score.value}
      scoreLabel={spokenPrefix ? `${spokenPrefix}, ${score}` : score}
      locale={locale}
      leading={leading ?? <CoverThumb venue={venue} />}
      status={state ? <OpenStatus state={state} short /> : undefined}
      statusLabel={state ? shortOpenLabel(state, t) : undefined}
      onPress={() => {
        onOpen?.();
        router.push({ pathname: '/venue/[id]', params: { id: venue.id } });
      }}
    />
  );
}
