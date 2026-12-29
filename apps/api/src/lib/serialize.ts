// Row -> API shape mappers. Field names follow packages/api-contract/openapi.yaml.

import type { Queryable } from '../db.js';

export interface PhotoRow {
  id: string;
  width: number;
  height: number;
}

/** Builds the public URLs of a photo's variants (see PUBLIC_BASE_URL). */
export type PhotoUrls = (photoId: string) => { large: string; thumb: string };

export function photoUrlBuilder(publicBaseUrl: string): PhotoUrls {
  return (id) => ({
    large: `${publicBaseUrl}/v1/photos/${id}/large`,
    thumb: `${publicBaseUrl}/v1/photos/${id}/thumb`,
  });
}

export function serializePhoto(p: PhotoRow, urls: PhotoUrls) {
  return { id: p.id, width: p.width, height: p.height, urls: urls(p.id) };
}

export type SerializedPhoto = ReturnType<typeof serializePhoto>;

/**
 * Photos of the given reviews, in upload order, keyed by review id: one query
 * for a whole page of reviews.
 */
export async function loadReviewPhotos(
  db: Queryable,
  reviewIds: string[],
  urls: PhotoUrls,
): Promise<Map<string, SerializedPhoto[]>> {
  const byReview = new Map<string, SerializedPhoto[]>();
  if (reviewIds.length === 0) return byReview;
  const { rows } = await db.query<PhotoRow & { review_id: string }>(
    `select id, review_id, width, height from review_photos
      where review_id = any($1::uuid[])
      order by created_at, id`,
    [reviewIds],
  );
  for (const r of rows) {
    const list = byReview.get(r.review_id) ?? [];
    list.push(serializePhoto(r, urls));
    byReview.set(r.review_id, list);
  }
  return byReview;
}

export interface ProfileRow {
  id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  locale: 'bg' | 'en';
  role: 'user' | 'admin';
  review_count: number;
  created_at: Date;
  owned_venues: { id: string; name: string; nameLatin: string | null }[];
  providers: ('apple' | 'google')[];
}

/**
 * Columns of a profile row, every one qualified with `t` (the table name or
 * its alias), so the correlated subqueries never depend on how `profiles` is
 * named in the surrounding statement. Works in `select ... from profiles [as t]`
 * and in `insert/update ... returning`.
 */
export function profileColumns(t = 'profiles'): string {
  return `${t}.id, ${t}.email, ${t}.display_name, ${t}.avatar_url, ${t}.locale, ${t}.role,
  ${t}.review_count, ${t}.created_at,
  coalesce((
    select json_agg(json_build_object('id', ov.id, 'name', ov.name, 'nameLatin', ov.name_latin) order by ov.name, ov.id)
    from venue_owners vo join restaurants ov on ov.id = vo.restaurant_id
    where vo.profile_id = ${t}.id
  ), '[]'::json) as owned_venues,
  array(select i.provider from auth_identities i where i.profile_id = ${t}.id
         group by i.provider order by i.provider) as providers`;
}

/** profileColumns() for an unaliased `profiles` (select, insert/update returning). */
export const PROFILE_COLUMNS = profileColumns();

export function serializeMe(p: ProfileRow) {
  return {
    id: p.id,
    email: p.email,
    displayName: p.display_name,
    avatarUrl: p.avatar_url,
    locale: p.locale,
    role: p.role,
    reviewCount: p.review_count,
    createdAt: p.created_at.toISOString(),
    ownedVenues: p.owned_venues,
    // Email codes always work, for every account.
    signInMethods: ['email', ...p.providers],
  };
}

export interface ReviewRow {
  id: string;
  restaurant_id: string;
  rating: number;
  body: string;
  visited_on: string;
  is_verified_visit: boolean;
  created_at: Date;
  updated_at: Date;
  /** created_at with full microsecond precision, for pagination cursors. */
  cursor_t: string;
  author_id: string;
  author_display_name: string | null;
  author_avatar_url: string | null;
  author_review_count: number;
}

/** Select list for a review joined with its author (`rv` = reviews, `p` = profiles). */
export const REVIEW_SELECT = `
  rv.id, rv.restaurant_id, rv.rating, rv.body, rv.visited_on, rv.is_verified_visit,
  rv.created_at, rv.updated_at,
  to_char(rv.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_t,
  p.id as author_id, p.display_name as author_display_name,
  p.avatar_url as author_avatar_url, p.review_count as author_review_count`;

export interface OwnerReply {
  body: string;
  createdAt: string;
  updatedAt: string;
}

export function serializeReply(r: { body: string; created_at: Date; updated_at: Date }): OwnerReply {
  return { body: r.body, createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString() };
}

/** The venue's replies to the given reviews, keyed by review id. Who wrote them is never loaded. */
export async function loadOwnerReplies(db: Queryable, reviewIds: string[]): Promise<Map<string, OwnerReply>> {
  if (reviewIds.length === 0) return new Map();
  const { rows } = await db.query<{ review_id: string; body: string; created_at: Date; updated_at: Date }>(
    `select review_id, body, created_at, updated_at from review_replies where review_id = any($1::uuid[])`,
    [reviewIds],
  );
  return new Map(rows.map((r) => [r.review_id, serializeReply(r)]));
}

export function serializeReview(r: ReviewRow, photos: SerializedPhoto[], ownerReply: OwnerReply | null = null) {
  return {
    id: r.id,
    venueId: r.restaurant_id,
    rating: r.rating,
    body: r.body,
    visitedOn: r.visited_on,
    isVerifiedVisit: r.is_verified_visit,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    author: {
      id: r.author_id,
      displayName: r.author_display_name,
      avatarUrl: r.author_avatar_url,
      reviewCount: r.author_review_count,
    },
    photos,
    ownerReply,
  };
}

/** Serializes reviews with their photos and replies (two extra queries for all of them), in the same order. */
export async function serializeReviews(db: Queryable, rows: ReviewRow[], urls: PhotoUrls) {
  const ids = rows.map((r) => r.id);
  const photos = await loadReviewPhotos(db, ids, urls);
  const replies = await loadOwnerReplies(db, ids);
  return rows.map((r) => serializeReview(r, photos.get(r.id) ?? [], replies.get(r.id) ?? null));
}

export interface VenueRow {
  id: string;
  name: string;
  name_latin: string | null;
  city_slug: string;
  address: string | null;
  price_level: number | null;
  opening_hours: string | null;
  lat: number;
  lng: number;
  cuisines: { slug: string; nameBg: string; nameEn: string }[];
  score: number | null;
  review_count: number;
  is_claimed: boolean;
  cover_photo: PhotoRow | null;
  distance_m?: number | null;
}

/** Select list for a venue summary (`r` = restaurants_with_scores, `c` = cities). */
export const VENUE_SELECT = `
  r.id, r.name, r.name_latin, c.slug as city_slug, r.address, r.price_level,
  -- A place that closed for good is never "open now".
  case when r.status = 'closed' then null else r.opening_hours end as opening_hours,
  st_y(r.location::geometry) as lat, st_x(r.location::geometry) as lng,
  r.score, r.review_count, r.is_claimed,
  coalesce((
    select json_agg(json_build_object('slug', cu.slug, 'nameBg', cu.name_bg, 'nameEn', cu.name_en) order by cu.slug)
    from restaurant_cuisines rc join cuisines cu on cu.id = rc.cuisine_id
    where rc.restaurant_id = r.id
  ), '[]'::json) as cuisines,
  -- Guests' photos first; the owner's first photo only until there is one.
  coalesce((
    select json_build_object('id', ph.id, 'width', ph.width, 'height', ph.height)
    from reviews prv join review_photos ph on ph.review_id = prv.id
    where prv.restaurant_id = r.id and prv.status = 'published'
    order by ph.created_at desc, ph.id desc
    limit 1
  ), (
    select json_build_object('id', op.id, 'width', op.width, 'height', op.height)
    from venue_photos op where op.restaurant_id = r.id
    order by op.created_at, op.id
    limit 1
  )) as cover_photo`;

export function serializeVenueSummary(v: VenueRow, urls: PhotoUrls) {
  return {
    id: v.id,
    name: v.name,
    nameLatin: v.name_latin,
    citySlug: v.city_slug,
    address: v.address,
    priceLevel: v.price_level,
    openingHours: v.opening_hours,
    location: { lat: v.lat, lng: v.lng },
    cuisines: v.cuisines,
    score: { value: v.score, reviewCount: v.review_count },
    isClaimed: v.is_claimed,
    coverPhoto: v.cover_photo ? serializePhoto(v.cover_photo, urls) : null,
    ...(v.distance_m != null ? { distanceM: Math.round(v.distance_m) } : {}),
  };
}
