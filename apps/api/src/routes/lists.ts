import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTransaction, type Queryable } from '../db.js';
import type { RouteDeps } from '../deps.js';
import { decodeCursor, encodeCursor } from '../lib/cursor.js';
import { ApiError, notFound, parse } from '../lib/errors.js';
import { VENUE_SELECT, serializeVenueSummary, type VenueRow } from '../lib/serialize.js';
import { requireAuth } from '../plugins/auth.js';
import { assertVenueExists, isTimeCursor, pageQuery } from './reviews.js';

export const MAX_CUSTOM_LISTS = 50;
export const MAX_LIST_ITEMS = 500;

const listBody = z.strictObject({ name: z.string().trim().min(1).max(80) });
const listsQuery = z.object({ venueId: z.uuid().optional() });
const listParams = z.object({ listId: z.uuid() });
const itemParams = z.object({ listId: z.uuid(), venueId: z.uuid() });

/** Venues a list shows: the same ones the venue page opens (hidden and unlisted ones are left out). */
const VENUE_VISIBLE = `r.status <> 'hidden' and venue_is_listed(r.verification_status)`;

/** Default lists first, then custom ones in creation order. */
export const LIST_ORDER = `case l.kind when 'want_to_visit' then 0 when 'favorites' then 1 else 2 end, l.created_at, l.id`;

interface ListRow {
  id: string;
  kind: 'want_to_visit' | 'favorites' | 'custom';
  name: string | null;
  item_count: number;
  created_at: Date;
  contains_venue?: boolean;
}

const LIST_SELECT = `l.id, l.kind, l.name, l.created_at,
  (select count(*)::int from list_items li join restaurants r on r.id = li.restaurant_id
    where li.list_id = l.id and ${VENUE_VISIBLE}) as item_count`;

function serializeList(l: ListRow) {
  return {
    id: l.id,
    kind: l.kind,
    name: l.kind === 'custom' ? l.name : null,
    itemCount: l.item_count,
    createdAt: l.created_at.toISOString(),
    ...(l.contains_venue !== undefined ? { containsVenue: l.contains_venue } : {}),
  };
}

/** The caller's list, or 404 (also for other people's lists, so their ids don't leak). */
async function ownList(db: Queryable, listId: string, profileId: string) {
  const { rows } = await db.query<ListRow>(
    `select ${LIST_SELECT} from lists l where l.id = $1 and l.profile_id = $2`,
    [listId, profileId],
  );
  if (!rows[0]) throw notFound('List');
  return rows[0];
}

const defaultListImmutable = () =>
  new ApiError(422, 'default_list_immutable', 'Default lists cannot be renamed or deleted');

export function listRoutes(app: FastifyInstance, { db, photoUrls }: RouteDeps) {
  app.get('/v1/me/lists', async (req) => {
    const auth = requireAuth(req);
    const q = parse(listsQuery, req.query);
    const { rows } = await db.query<ListRow>(
      `select ${LIST_SELECT}
              ${q.venueId ? `, exists (select 1 from list_items li where li.list_id = l.id and li.restaurant_id = $2) as contains_venue` : ''}
         from lists l
        where l.profile_id = $1
        order by ${LIST_ORDER}`,
      q.venueId ? [auth.profileId, q.venueId] : [auth.profileId],
    );
    return { items: rows.map(serializeList) };
  });

  app.post('/v1/me/lists', async (req, reply) => {
    const auth = requireAuth(req);
    const body = parse(listBody, req.body);
    const created = await withTransaction(db, async (tx) => {
      // Serializes list creation per profile, so the cap holds.
      await tx.query(`select 1 from profiles where id = $1 for update`, [auth.profileId]);
      const { rows } = await tx.query<{ n: number }>(
        `select count(*)::int as n from lists where profile_id = $1 and kind = 'custom'`,
        [auth.profileId],
      );
      if (rows[0]!.n >= MAX_CUSTOM_LISTS) {
        throw new ApiError(422, 'list_limit_reached', `You can have at most ${MAX_CUSTOM_LISTS} lists of your own`);
      }
      const inserted = await tx.query<ListRow>(
        `insert into lists (profile_id, kind, name) values ($1, 'custom', $2)
         returning id, kind, name, created_at, 0 as item_count`,
        [auth.profileId, body.name],
      );
      return inserted.rows[0]!;
    });
    return reply.code(201).send(serializeList(created));
  });

  app.patch('/v1/me/lists/:listId', async (req) => {
    const auth = requireAuth(req);
    const { listId } = parse(listParams, req.params);
    const body = parse(listBody, req.body);
    const list = await ownList(db, listId, auth.profileId);
    if (list.kind !== 'custom') throw defaultListImmutable();
    await db.query(`update lists set name = $2 where id = $1`, [listId, body.name]);
    return serializeList({ ...list, name: body.name });
  });

  app.delete('/v1/me/lists/:listId', async (req, reply) => {
    const auth = requireAuth(req);
    const { listId } = parse(listParams, req.params);
    const list = await ownList(db, listId, auth.profileId);
    if (list.kind !== 'custom') throw defaultListImmutable();
    await db.query(`delete from lists where id = $1`, [listId]);
    return reply.code(204).send();
  });

  app.get('/v1/me/lists/:listId/venues', async (req) => {
    const auth = requireAuth(req);
    const { listId } = parse(listParams, req.params);
    const q = parse(pageQuery, req.query);
    const cursor = decodeCursor(q.cursor, isTimeCursor);
    await ownList(db, listId, auth.profileId);
    const { rows } = await db.query<VenueRow & { added_at: Date; cursor_t: string }>(
      `select ${VENUE_SELECT}, li.created_at as added_at,
              to_char(li.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_t
         from list_items li
         join restaurants_with_scores r on r.id = li.restaurant_id
         join cities c on c.id = r.city_id
        where li.list_id = $1 and ${VENUE_VISIBLE}
          and ($2::timestamptz is null or (li.created_at, li.restaurant_id) < ($2::timestamptz, $3::uuid))
        order by li.created_at desc, li.restaurant_id desc
        limit $4`,
      [listId, cursor?.t ?? null, cursor?.id ?? null, q.limit + 1],
    );
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return {
      items: page.map((v) => ({ ...serializeVenueSummary(v, photoUrls), addedAt: v.added_at.toISOString() })),
      nextCursor: rows.length > q.limit && last ? encodeCursor({ t: last.cursor_t, id: last.id }) : null,
    };
  });

  app.put('/v1/me/lists/:listId/venues/:venueId', async (req, reply) => {
    const auth = requireAuth(req);
    const { listId, venueId } = parse(itemParams, req.params);
    await ownList(db, listId, auth.profileId);
    await assertVenueExists(db, venueId);
    await withTransaction(db, async (tx) => {
      // Lock the list so concurrent adds can't pass the cap.
      await tx.query(`select 1 from lists where id = $1 for update`, [listId]);
      const { rows } = await tx.query<{ n: number; present: boolean }>(
        `select count(*)::int as n, coalesce(bool_or(restaurant_id = $2), false) as present
           from list_items where list_id = $1`,
        [listId, venueId],
      );
      if (rows[0]!.present) return;
      if (rows[0]!.n >= MAX_LIST_ITEMS) {
        throw new ApiError(422, 'list_full', `A list can hold at most ${MAX_LIST_ITEMS} venues`);
      }
      await tx.query(
        `insert into list_items (list_id, restaurant_id) values ($1, $2) on conflict do nothing`,
        [listId, venueId],
      );
    });
    return reply.code(204).send();
  });

  app.delete('/v1/me/lists/:listId/venues/:venueId', async (req, reply) => {
    const auth = requireAuth(req);
    const { listId, venueId } = parse(itemParams, req.params);
    await ownList(db, listId, auth.profileId);
    await db.query(`delete from list_items where list_id = $1 and restaurant_id = $2`, [listId, venueId]);
    return reply.code(204).send();
  });
}
