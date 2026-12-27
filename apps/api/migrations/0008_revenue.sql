-- Stage 4: paid venue plans, offers, the highlighted position (always labeled
-- as advertising), reservation requests, owner statistics and owner photos.
-- See docs/paid-features.md. Nothing here is read by the score or the
-- rankings: paying never changes either.

create extension if not exists btree_gist;

insert into app_settings (key, value) values
  -- Most photos a venue's owner can publish.
  ('max_owner_photos', 10),
  -- Most offers per venue that are running or still to come.
  ('max_offers_per_venue', 3),
  -- Longest an offer can run, in days.
  ('max_offer_days', 92),
  -- Most upcoming reservations (waiting or confirmed) one person can hold.
  ('max_open_reservations', 5),
  -- Most requests one person can send in 24 hours, cancelled ones included:
  -- each one emails the venue's owners.
  ('max_reservation_requests_per_day', 10),
  -- Reservations (guest name, phone, note) are deleted this many days after
  -- the visit; only the daily counts in venue_stats_daily stay.
  ('reservation_retention_days', 90);

-- Today's date in Bulgaria. Plans and offers run by calendar day there.
create or replace function today_sofia() returns date
language sql stable as $$
  select (now() at time zone 'Europe/Sofia')::date
$$;

-- ---------------------------------------------------------------------------
-- Paid plans
-- ---------------------------------------------------------------------------

-- One row per paid (or free trial) period, both days included. An
-- administrator adds them; a payment provider can add rows later with its
-- own source.
create table venue_plans (
  id                 uuid primary key default gen_random_uuid(),
  restaurant_id      uuid not null references restaurants (id) on delete cascade,
  starts_on          date not null,
  ends_on            date not null,
  -- Also buys the highlighted position (GET /v1/highlights).
  includes_highlight boolean not null default false,
  source             text not null check (source in ('invoice', 'trial')),
  -- For administrators only, e.g. the invoice number.
  note               text check (note is null or char_length(note) <= 500),
  created_by         uuid references profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  -- Set when an administrator stops the plan early.
  ended_at           timestamptz,
  check (ends_on >= starts_on),
  constraint venue_plans_no_overlap exclude using gist (
    restaurant_id with =, daterange(starts_on, ends_on, '[]') with &&
  ) where (ended_at is null)
);

create index venue_plans_ends_idx on venue_plans (ends_on) where ended_at is null;

create or replace function venue_has_plan(venue uuid) returns boolean
language sql stable as $$
  select exists (
    select 1 from venue_plans
     where restaurant_id = venue and ended_at is null
       and today_sofia() between starts_on and ends_on
  )
$$;

-- ---------------------------------------------------------------------------
-- Offers
-- ---------------------------------------------------------------------------

create table venue_offers (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 80),
  body          text not null default '' check (char_length(body) <= 500),
  starts_on     date not null,
  ends_on       date not null,
  created_by    uuid references profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- Set by an administrator; the owners are emailed hidden_reason.
  hidden_at     timestamptz,
  hidden_reason text check (hidden_reason is null or char_length(hidden_reason) <= 1000),
  hidden_by     uuid references profiles (id) on delete set null,
  check (ends_on >= starts_on),
  check ((hidden_at is null) = (hidden_reason is null))
);

create index venue_offers_restaurant_idx on venue_offers (restaurant_id, ends_on);

create trigger venue_offers_updated_at before update of title, body, starts_on, ends_on on venue_offers
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Owner photos (free)
-- ---------------------------------------------------------------------------

create table venue_photos (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  profile_id    uuid references profiles (id) on delete set null,
  storage_key   text not null unique,
  width         integer not null,
  height        integer not null,
  created_at    timestamptz not null default now()
);

create index venue_photos_restaurant_idx on venue_photos (restaurant_id, created_at, id);

-- ---------------------------------------------------------------------------
-- Statistics (free)
-- ---------------------------------------------------------------------------

-- Daily counts per venue and nothing else: no person, device or IP address.
create table venue_stats_daily (
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  day           date not null,
  metric        text not null check (metric in (
    'view', 'call', 'website', 'menu', 'highlight_view', 'highlight_open', 'reservation'
  )),
  count         integer not null default 0,
  primary key (restaurant_id, day, metric)
);

create or replace function count_venue_event(venue uuid, event text) returns void
language sql as $$
  insert into venue_stats_daily (restaurant_id, day, metric, count)
  values (venue, today_sofia(), event, 1)
  on conflict (restaurant_id, day, metric) do update set count = venue_stats_daily.count + 1
$$;

-- ---------------------------------------------------------------------------
-- Reservations
-- ---------------------------------------------------------------------------

create table venue_reservation_settings (
  restaurant_id    uuid primary key references restaurants (id) on delete cascade,
  enabled          boolean not null default false,
  max_party_size   smallint not null default 8 check (max_party_size between 1 and 50),
  min_notice_hours smallint not null default 2 check (min_notice_hours between 0 and 168),
  max_days_ahead   smallint not null default 60 check (max_days_ahead between 1 and 365),
  updated_at       timestamptz not null default now()
);

create trigger venue_reservation_settings_updated_at before update on venue_reservation_settings
  for each row execute function set_updated_at();

-- A request the venue confirms or declines; never confirmed automatically.
create table reservations (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  profile_id    uuid not null references profiles (id) on delete cascade,
  starts_at     timestamptz not null,
  party_size    smallint not null check (party_size between 1 and 50),
  guest_name    text not null check (char_length(guest_name) between 1 and 80),
  guest_phone   text not null check (char_length(guest_phone) between 1 and 32),
  note          text check (note is null or char_length(note) <= 500),
  status        text not null default 'pending'
                  check (status in ('pending', 'confirmed', 'declined', 'cancelled_by_guest', 'cancelled_by_venue')),
  -- The venue's message to the guest, with its last decision.
  venue_note    text check (venue_note is null or char_length(venue_note) <= 500),
  created_at    timestamptz not null default now(),
  -- Last status change; null while pending.
  decided_at    timestamptz,
  check ((status = 'pending') = (decided_at is null))
);

create index reservations_venue_idx on reservations (restaurant_id, starts_at);
create index reservations_profile_idx on reservations (profile_id, starts_at);
create index reservations_starts_idx on reservations (starts_at);
-- One live request per person, venue and time (double taps, retries).
create unique index reservations_no_duplicate_idx on reservations (restaurant_id, profile_id, starts_at)
  where status in ('pending', 'confirmed');
