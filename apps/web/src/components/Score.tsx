import { formatScore, scoreBand } from '@mestni/ui/src/theme/tokens';
import { fill } from '@/i18n/translate';
import { scoreLabel } from '@/lib/format';
import type { Score as ScoreValue } from '@/lib/types';
import type { I18n } from '~/lib/i18n';

/** The venue's score in a tile colored by its band; dashed until there are enough reviews. */
export function Score({ score, i18n, large = false }: { score: ScoreValue; i18n: I18n; large?: boolean }) {
  return (
    <span className={`score ${scoreBand(score.value)}${large ? ' lg' : ''}`}>
      <span className="sr">{scoreLabel(score, i18n.t, i18n.locale)}</span>
      <span aria-hidden="true">{formatScore(score.value, i18n.locale)}</span>
    </span>
  );
}

/** One review's rating: five bars. */
export function Bars({ rating, i18n }: { rating: number; i18n: I18n }) {
  return (
    <span className="bars" role="img" aria-label={fill(i18n.t.rating.outOf, { rating })}>
      {[1, 2, 3, 4, 5].map((n) => (
        <i key={n} className={n <= rating ? 'on' : undefined} />
      ))}
    </span>
  );
}
