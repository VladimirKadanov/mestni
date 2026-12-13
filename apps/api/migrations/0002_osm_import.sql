-- OpenStreetMap import: venue type, verification workflow, re-import bookkeeping.
-- See docs/osm-import.md.

alter table restaurants
  add column venue_type text check (venue_type in (
    'restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'biergarten', 'ice_cream', 'bakery', 'pastry'
  )),
  -- Manual check before launch: the import marks its top picks 'shortlisted',
  -- a person then sets 'verified' (open, details right) or 'rejected'.
  add column verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'shortlisted', 'verified', 'rejected')),
  -- Position in the import's ranked shortlist (1 = first), null if not on it.
  add column shortlist_rank smallint,
  -- false once a person has edited the venue: re-imports then leave its
  -- fields alone and only record that OSM still has it.
  add column osm_sync boolean not null default true,
  add column osm_last_seen_at timestamptz;

create index restaurants_verification_idx on restaurants (verification_status, shortlist_rank)
  where verification_status in ('shortlisted', 'verified');

-- One row per import run, for the report and the "data as of" attribution date.
create table osm_import_runs (
  id            bigint generated always as identity primary key,
  city_id       smallint not null references cities (id),
  source        text not null,           -- snapshot file or Overpass URL
  osm_timestamp timestamptz,             -- Overpass timestamp_osm_base
  stats         jsonb not null default '{}',
  started_at    timestamptz not null default now(),
  finished_at   timestamptz
);
