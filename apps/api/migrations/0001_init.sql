-- Mestni: initial schema (stage 1, with tables stage 2 needs already in place).
-- Plain Postgres + PostGIS. Access rules are enforced in the API, not with RLS.

create extension if not exists postgis;
create extension if not exists pg_trgm;
create extension if not exists citext;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Bulgarian Cyrillic -> Latin (Streamlined System, the official one since 2009).
create or replace function bg_translit(input text) returns text
language sql immutable parallel safe as $$
  select translate(
    replace(replace(replace(replace(replace(replace(replace(replace(replace(
      lower(coalesce(input, '')),
      'щ', 'sht'), 'ж', 'zh'), 'ц', 'ts'), 'ч', 'ch'), 'ш', 'sh'),
      'ю', 'yu'), 'я', 'ya'), 'ё', 'yo'), 'э', 'e'),
    'абвгдезийклмнопрстуфхъьы',
    'abvgdeziyklmnoprstufhayi'
  )
$$;

-- Search key: transliterate, then fold the spellings people mix up when they
-- type Bulgarian in Latin letters (ts/c, sh/s, ya/a, w/v, accents ...), so
-- "Щастливеца", "Shtastlivetsa" and "shtastliveca" all produce the same key.
create or replace function search_key(input text) returns text
language sql immutable parallel safe as $$
  select btrim(regexp_replace(
    translate(
      replace(replace(replace(replace(replace(replace(replace(replace(replace(
        bg_translit(input),
        'sht', 's'), 'zh', 'z'), 'ts', 'c'), 'ch', 'c'), 'sh', 's'),
        'yu', 'u'), 'ya', 'a'), 'ph', 'f'), 'ck', 'k'),
      'yjwqxáàâäãåéèêëíìîïóòôöõúùûüñç',
      'iivkkaaaaaaeeeeiiiiooooouuuunc'
    ),
    '[^a-z0-9]+', ' ', 'g'))
$$;

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------

create table cities (
  id         smallint generated always as identity primary key,
  slug       text not null unique,
  name_bg    text not null,
  name_en    text not null,
  center     geography(point, 4326) not null,
  created_at timestamptz not null default now()
);

insert into cities (slug, name_bg, name_en, center) values
  ('sofia',   'София',   'Sofia',   'SRID=4326;POINT(23.3219 42.6977)'),
  ('plovdiv', 'Пловдив', 'Plovdiv', 'SRID=4326;POINT(24.7453 42.1354)'),
  ('varna',   'Варна',   'Varna',   'SRID=4326;POINT(27.9147 43.2141)'),
  ('burgas',  'Бургас',  'Burgas',  'SRID=4326;POINT(27.4626 42.5048)');

create table cuisines (
  id      smallint generated always as identity primary key,
  slug    text not null unique,
  name_bg text not null,
  name_en text not null
);

insert into cuisines (slug, name_bg, name_en) values
  ('bulgarian',     'Българска',      'Bulgarian'),
  ('balkan',        'Балканска',      'Balkan'),
  ('mediterranean', 'Средиземноморска', 'Mediterranean'),
  ('greek',         'Гръцка',         'Greek'),
  ('turkish',       'Турска',         'Turkish'),
  ('italian',       'Италианска',     'Italian'),
  ('pizza',         'Пица',           'Pizza'),
  ('asian',         'Азиатска',       'Asian'),
  ('japanese',      'Японска',        'Japanese'),
  ('chinese',       'Китайска',       'Chinese'),
  ('indian',        'Индийска',       'Indian'),
  ('middle_eastern','Близкоизточна',  'Middle Eastern'),
  ('burger',        'Бургери',        'Burgers'),
  ('grill',         'Скара',          'Grill'),
  ('seafood',       'Рибна',          'Seafood'),
  ('vegetarian',    'Вегетарианска',  'Vegetarian'),
  ('bakery',        'Пекарна',        'Bakery'),
  ('cafe',          'Кафе',           'Café'),
  ('dessert',       'Десерти',        'Desserts'),
  ('international', 'Интернационална', 'International');

-- Tunable values the score views read. See docs/score.md.
create table app_settings (
  key   text primary key,
  value numeric not null
);

insert into app_settings (key, value) values
  -- How many "average" reviews every venue starts with when ranking.
  -- Open question in the plan; 5 is a starting point.
  ('score_prior_weight', 5),
  -- Verified visits count this many times more.
  ('verified_visit_multiplier', 1.5),
  -- Below this many published reviews the displayed score is null
  -- ("too few reviews"). Decided by ch0k0 on 2026-12-13.
  ('min_reviews_for_score', 3);

-- ---------------------------------------------------------------------------
-- People and sign-in
-- ---------------------------------------------------------------------------

create table profiles (
  id            uuid primary key default gen_random_uuid(),
  email         citext not null unique,
  display_name  text check (display_name is null or char_length(display_name) between 1 and 50),
  avatar_url    text check (avatar_url is null or char_length(avatar_url) <= 2048),
  locale        text not null default 'bg' check (locale in ('bg', 'en')),
  role          text not null default 'user' check (role in ('user', 'admin')),
  -- Server-only fields: the API never lets a client write these.
  trust_weight  numeric(3, 2) not null default 1.00 check (trust_weight between 0.10 and 3.00),
  review_count  integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger profiles_updated_at before update on profiles
  for each row execute function set_updated_at();

create table auth_email_codes (
  id          bigint generated always as identity primary key,
  email       citext not null,
  code_hash   text not null,
  attempts    smallint not null default 0,
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  ip          inet,
  created_at  timestamptz not null default now()
);

create index auth_email_codes_email_idx on auth_email_codes (email, created_at desc);

create table sessions (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references profiles (id) on delete cascade,
  token_hash   bytea not null unique,
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at   timestamptz not null
);

create index sessions_profile_idx on sessions (profile_id);

-- ---------------------------------------------------------------------------
-- Venues
-- ---------------------------------------------------------------------------

create table restaurants (
  id            uuid primary key default gen_random_uuid(),
  city_id       smallint not null references cities (id),
  name          text not null check (char_length(name) between 1 and 200),
  -- Latin-script name (OSM name:en or name:latin). Search also covers the
  -- automatic transliteration of `name`, so this is optional.
  name_latin    text,
  address       text,
  phone         text,
  website       text,
  price_level   smallint check (price_level between 1 and 4),
  opening_hours text, -- OSM opening_hours syntax, as imported
  location      geography(point, 4326) not null,
  status        text not null default 'active' check (status in ('active', 'closed', 'hidden')),
  -- Source record, for re-imports and attribution.
  osm_type      text check (osm_type in ('node', 'way', 'relation')),
  osm_id        bigint,
  -- Owner claims (stage 3).
  is_claimed    boolean not null default false,
  claim_code    text unique default translate(encode(gen_random_bytes(9), 'base64'), '+/', '-_'),
  search_text   text generated always as (search_key(name || ' ' || coalesce(name_latin, ''))) stored,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (osm_type, osm_id)
);

create index restaurants_city_idx on restaurants (city_id) where status = 'active';
create index restaurants_location_idx on restaurants using gist (location);
create index restaurants_search_idx on restaurants using gin (search_text gin_trgm_ops);

create trigger restaurants_updated_at before update on restaurants
  for each row execute function set_updated_at();

create table restaurant_cuisines (
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  cuisine_id    smallint not null references cuisines (id),
  primary key (restaurant_id, cuisine_id)
);

create index restaurant_cuisines_cuisine_idx on restaurant_cuisines (cuisine_id);

-- ---------------------------------------------------------------------------
-- Reviews and reports
-- ---------------------------------------------------------------------------

create table reviews (
  id                uuid primary key default gen_random_uuid(),
  restaurant_id     uuid not null references restaurants (id) on delete cascade,
  profile_id        uuid not null references profiles (id) on delete cascade,
  rating            smallint not null check (rating between 1 and 5),
  body              text not null default '' check (char_length(body) <= 4000),
  visited_on        date not null,
  -- Server-only: set by visit verification (stage 3), never by the client.
  is_verified_visit boolean not null default false,
  status            text not null default 'published' check (status in ('published', 'hidden')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- One review per person per venue.
  unique (restaurant_id, profile_id)
);

create index reviews_restaurant_idx on reviews (restaurant_id, created_at desc, id desc);
create index reviews_profile_idx on reviews (profile_id, created_at desc);

create trigger reviews_updated_at before update on reviews
  for each row execute function set_updated_at();

create or replace function reviews_maintain_profile_count() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    update profiles set review_count = review_count + 1 where id = new.profile_id;
  elsif tg_op = 'DELETE' then
    update profiles set review_count = review_count - 1 where id = old.profile_id;
  end if;
  return null;
end
$$;

create trigger reviews_profile_count after insert or delete on reviews
  for each row execute function reviews_maintain_profile_count();

create table review_photos (
  id          uuid primary key default gen_random_uuid(),
  review_id   uuid not null references reviews (id) on delete cascade,
  storage_key text not null unique,
  width       integer,
  height      integer,
  created_at  timestamptz not null default now()
);

create index review_photos_review_idx on review_photos (review_id);

create table reports (
  id          uuid primary key default gen_random_uuid(),
  review_id   uuid not null references reviews (id) on delete cascade,
  reporter_id uuid not null references profiles (id) on delete cascade,
  reason      text not null check (reason in ('spam', 'fake', 'offensive', 'conflict_of_interest', 'other')),
  note        text check (note is null or char_length(note) <= 1000),
  status      text not null default 'open' check (status in ('open', 'rejected', 'action_taken')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  -- One report per review per person.
  unique (review_id, reporter_id)
);

create index reports_open_idx on reports (created_at) where status = 'open';

-- ---------------------------------------------------------------------------
-- Lists (endpoints in stage 2; the two default lists are created at sign-up)
-- ---------------------------------------------------------------------------

create table lists (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles (id) on delete cascade,
  kind       text not null check (kind in ('want_to_visit', 'favorites', 'custom')),
  name       text check (name is null or char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  check (kind <> 'custom' or name is not null)
);

create unique index lists_default_kind_idx on lists (profile_id, kind) where kind <> 'custom';

create table list_items (
  list_id       uuid not null references lists (id) on delete cascade,
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (list_id, restaurant_id)
);

create or replace function profiles_create_default_lists() returns trigger
language plpgsql as $$
begin
  insert into lists (profile_id, kind) values (new.id, 'want_to_visit'), (new.id, 'favorites');
  return null;
end
$$;

create trigger profiles_default_lists after insert on profiles
  for each row execute function profiles_create_default_lists();

-- ---------------------------------------------------------------------------
-- Scores
-- ---------------------------------------------------------------------------
-- score         = sum(r * w * v) / sum(w * v)            (shown to users;
--                 null below min_reviews_for_score reviews)
-- ranking_score = (sum(r * w * v) + C * m) / (sum(w * v) + C)
--   r = rating, w = reviewer trust_weight, v = 1.5 if verified visit else 1,
--   C = score_prior_weight, m = the city's average score.
-- With every weight at 1.0, `score` is the plain average.

create view restaurant_scores as
with settings as (
  select
    (select value from app_settings where key = 'score_prior_weight') as prior_weight,
    (select value from app_settings where key = 'verified_visit_multiplier') as verified_mult,
    (select value from app_settings where key = 'min_reviews_for_score') as min_reviews
),
weighted as (
  select
    r.id as restaurant_id,
    r.city_id,
    count(rv.id)::int as review_count,
    coalesce(sum(p.trust_weight * case when rv.is_verified_visit then s.verified_mult else 1 end), 0) as weight_sum,
    coalesce(sum(rv.rating * p.trust_weight * case when rv.is_verified_visit then s.verified_mult else 1 end), 0) as weighted_sum
  from restaurants r
  cross join settings s
  left join reviews rv on rv.restaurant_id = r.id and rv.status = 'published'
  left join profiles p on p.id = rv.profile_id
  group by r.id, r.city_id
),
city_avg as (
  select city_id, sum(weighted_sum) / nullif(sum(weight_sum), 0) as avg_score
  from weighted
  group by city_id
)
select
  w.restaurant_id,
  w.review_count,
  w.weight_sum,
  w.weighted_sum,
  case when w.review_count >= s.min_reviews
       then round(w.weighted_sum / nullif(w.weight_sum, 0), 2) end as score,
  round(
    (w.weighted_sum + s.prior_weight * coalesce(c.avg_score, 3))
    / (w.weight_sum + s.prior_weight),
  3) as ranking_score
from weighted w
cross join settings s
left join city_avg c on c.city_id = w.city_id;

create view restaurants_with_scores as
select r.*, s.review_count, s.score, s.ranking_score
from restaurants r
join restaurant_scores s on s.restaurant_id = r.id;

-- Venues within radius_m metres of a point, nearest first.
create or replace function nearby_restaurants(lat double precision, lng double precision, radius_m double precision)
returns table (restaurant_id uuid, distance_m double precision)
language sql stable as $$
  select r.id, st_distance(r.location, st_makepoint(lng, lat)::geography)
  from restaurants r
  where r.status = 'active'
    and st_dwithin(r.location, st_makepoint(lng, lat)::geography, radius_m)
  order by 2
$$;
