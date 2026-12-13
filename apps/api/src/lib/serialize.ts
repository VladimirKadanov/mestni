// Row -> API shape mappers. Field names follow packages/api-contract/openapi.yaml.

export interface ProfileRow {
  id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  locale: 'bg' | 'en';
  review_count: number;
  created_at: Date;
}

export const PROFILE_COLUMNS = 'id, email, display_name, avatar_url, locale, review_count, created_at';

export function serializeMe(p: ProfileRow) {
  return {
    id: p.id,
    email: p.email,
    displayName: p.display_name,
    avatarUrl: p.avatar_url,
    locale: p.locale,
    reviewCount: p.review_count,
    createdAt: p.created_at.toISOString(),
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

export function serializeReview(r: ReviewRow) {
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
  };
}

export interface VenueRow {
  id: string;
  name: string;
  name_latin: string | null;
  city_slug: string;
  address: string | null;
  price_level: number | null;
  lat: number;
  lng: number;
  cuisines: { slug: string; nameBg: string; nameEn: string }[];
  score: number | null;
  review_count: number;
  distance_m?: number | null;
}

/** Select list for a venue summary (`r` = restaurants_with_scores, `c` = cities). */
export const VENUE_SELECT = `
  r.id, r.name, r.name_latin, c.slug as city_slug, r.address, r.price_level,
  st_y(r.location::geometry) as lat, st_x(r.location::geometry) as lng,
  r.score, r.review_count,
  coalesce((
    select json_agg(json_build_object('slug', cu.slug, 'nameBg', cu.name_bg, 'nameEn', cu.name_en) order by cu.slug)
    from restaurant_cuisines rc join cuisines cu on cu.id = rc.cuisine_id
    where rc.restaurant_id = r.id
  ), '[]'::json) as cuisines`;

export function serializeVenueSummary(v: VenueRow) {
  return {
    id: v.id,
    name: v.name,
    nameLatin: v.name_latin,
    citySlug: v.city_slug,
    address: v.address,
    priceLevel: v.price_level,
    location: { lat: v.lat, lng: v.lng },
    cuisines: v.cuisines,
    score: { value: v.score, reviewCount: v.review_count },
    ...(v.distance_m != null ? { distanceM: Math.round(v.distance_m) } : {}),
  };
}
