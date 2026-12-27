import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { RouteDeps } from '../deps.js';
import { isVenueOwner } from '../lib/claims.js';
import { parse } from '../lib/errors.js';
import { requireVenueManager } from '../lib/plans.js';
import { requireAuth } from '../plugins/auth.js';

// Venue statistics for owners: daily counts, with nothing about who did what.

const venueParams = z.object({ venueId: z.uuid() });
const eventBody = z.strictObject({
  type: z.enum(['view', 'call', 'website', 'menu', 'highlight_view', 'highlight_open']),
});
const statsQuery = z.object({ days: z.coerce.number().int().min(7).max(90).default(30) });

const TOTALS = {
  views: 'view',
  calls: 'call',
  websiteOpens: 'website',
  menuOpens: 'menu',
  highlightViews: 'highlight_view',
  highlightOpens: 'highlight_open',
  reservations: 'reservation',
} as const;

export function statsRoutes(app: FastifyInstance, { db }: RouteDeps) {
  app.post(
    '/v1/venues/:venueId/events',
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { venueId } = parse(venueParams, req.params);
      const { type } = parse(eventBody, req.body);
      // Owners looking at their own venue don't count. An unknown venue is
      // ignored: the app sends these without waiting for an answer.
      if (!req.auth || !(await isVenueOwner(db, venueId, req.auth.profileId))) {
        await db.query(`select count_venue_event(id, $2) from restaurants where id = $1 and status <> 'hidden'`, [
          venueId,
          type,
        ]);
      }
      return reply.code(204).send();
    },
  );

  app.get('/v1/venues/:venueId/stats', async (req) => {
    const auth = requireAuth(req);
    const { venueId } = parse(venueParams, req.params);
    const { days } = parse(statsQuery, req.query);
    await requireVenueManager(db, venueId, auth.profileId);

    const [counts, daily, other] = await Promise.all([
      // The period is the last `days` days including today; the previous one is as long, just before it.
      db.query<{ metric: string; current: number; previous: number }>(
        `select metric,
                coalesce(sum(count) filter (where day > today_sofia() - $2::int), 0)::int as current,
                coalesce(sum(count) filter (where day <= today_sofia() - $2::int), 0)::int as previous
           from venue_stats_daily
          where restaurant_id = $1 and day > today_sofia() - 2 * $2::int
          group by metric`,
        [venueId, days],
      ),
      db.query<{ day: string; views: number }>(
        `select d::date as day, coalesce(s.count, 0)::int as views
           from generate_series(today_sofia() - ($2::int - 1), today_sofia(), interval '1 day') d
           left join venue_stats_daily s on s.restaurant_id = $1 and s.metric = 'view' and s.day = d::date
          order by d`,
        [venueId, days],
      ),
      db.query<{ saved: number; saves: number; saves_before: number; reviews: number; reviews_before: number }>(
        `with bounds as (
           select (today_sofia() - ($2::int - 1))::timestamp at time zone 'Europe/Sofia' as cur,
                  (today_sofia() - (2 * $2::int - 1))::timestamp at time zone 'Europe/Sofia' as prev
         ), saved as (
           -- People, not lists: the same person can keep a venue in several.
           select l.profile_id, min(li.created_at) as at
             from list_items li join lists l on l.id = li.list_id
            where li.restaurant_id = $1 group by l.profile_id
         )
         select (select count(*)::int from saved) as saved,
                (select count(*)::int from saved, bounds where at >= cur) as saves,
                (select count(*)::int from saved, bounds where at >= prev and at < cur) as saves_before,
                (select count(*)::int from reviews, bounds
                  where restaurant_id = $1 and status = 'published' and created_at >= cur) as reviews,
                (select count(*)::int from reviews, bounds
                  where restaurant_id = $1 and status = 'published' and created_at >= prev and created_at < cur) as reviews_before`,
        [venueId, days],
      ),
    ]);

    const byMetric = new Map(counts.rows.map((r) => [r.metric, r]));
    const totals = (which: 'current' | 'previous') =>
      Object.fromEntries(
        Object.entries(TOTALS).map(([field, metric]) => [field, byMetric.get(metric)?.[which] ?? 0]),
      ) as Record<keyof typeof TOTALS, number>;
    const o = other.rows[0]!;
    return {
      days,
      from: daily.rows[0]!.day,
      to: daily.rows.at(-1)!.day,
      totals: { ...totals('current'), saves: o.saves, reviews: o.reviews },
      previousTotals: { ...totals('previous'), saves: o.saves_before, reviews: o.reviews_before },
      savedByTotal: o.saved,
      daily: daily.rows,
    };
  });
}
