-- Stage 3: venue owners. A person claims a venue with proof, an administrator
-- approves or rejects it, and an approved owner can edit the venue's details
-- and reply to its reviews. See docs/operations.md ("Venue claims").

-- Link to the venue's menu, set by the owner (not imported from OSM).
alter table restaurants
  add column menu_url text check (menu_url is null or char_length(menu_url) <= 2048);

insert into app_settings (key, value) values
  -- Most proof images one claim can have.
  ('max_proofs_per_claim', 3),
  -- Proof images, and claims that no longer back an ownership, are deleted
  -- this many days after the decision (pnpm --filter @mestni/api claims:purge).
  ('claim_proof_retention_days', 90);

create table venue_claims (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  profile_id    uuid not null references profiles (id) on delete cascade,
  contact_email citext not null check (char_length(contact_email) <= 254),
  contact_phone text not null check (char_length(contact_phone) between 1 and 32),
  note          text check (note is null or char_length(note) <= 1000),
  status        text not null default 'pending'
                  check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  -- Sent to the claimant as written (required for a rejection).
  decision_note text check (decision_note is null or char_length(decision_note) <= 1000),
  -- Null for a withdrawal, or once the administrator's account is gone.
  decided_by    uuid references profiles (id) on delete set null,
  -- Also set on withdrawal; proof retention counts from here.
  decided_at    timestamptz,
  -- When the claimant was emailed the decision; null if sending failed.
  notified_at   timestamptz,
  created_at    timestamptz not null default now(),
  check ((status = 'pending') = (decided_at is null)),
  check (status <> 'rejected' or decision_note is not null)
);

-- One open claim per person per venue.
create unique index venue_claims_one_pending_idx on venue_claims (restaurant_id, profile_id) where status = 'pending';
create index venue_claims_pending_idx on venue_claims (created_at) where status = 'pending';
create index venue_claims_profile_idx on venue_claims (profile_id, created_at desc);
create index venue_claims_decided_idx on venue_claims (decided_at) where status <> 'pending';

-- Proof images (receipt, invoice, the sign). Never public: only admins can
-- fetch them. deleted_at is set when the file is deleted; the row stays
-- until the claim itself goes.
create table venue_claim_proofs (
  id          uuid primary key default gen_random_uuid(),
  claim_id    uuid not null references venue_claims (id) on delete cascade,
  storage_key text not null unique,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

create index venue_claim_proofs_claim_idx on venue_claim_proofs (claim_id, created_at);

create table venue_owners (
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  profile_id    uuid not null references profiles (id) on delete cascade,
  claim_id      uuid references venue_claims (id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (restaurant_id, profile_id)
);

create index venue_owners_profile_idx on venue_owners (profile_id);

-- restaurants.is_claimed follows venue_owners: true while the venue has at
-- least one owner. Covers approval, removal by an admin and account deletion.
create or replace function venue_owners_maintain_is_claimed() returns trigger
language plpgsql as $$
declare
  venue uuid := case when tg_op = 'DELETE' then old.restaurant_id else new.restaurant_id end;
begin
  update restaurants
     set is_claimed = exists (select 1 from venue_owners where restaurant_id = venue)
   where id = venue;
  return null;
end
$$;

create trigger venue_owners_is_claimed after insert or delete on venue_owners
  for each row execute function venue_owners_maintain_is_claimed();

-- Who changed a venue's details, with the old and new values:
-- {"phone": {"old": "...", "new": "..."}, ...}
create table venue_edits (
  id            bigint generated always as identity primary key,
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  profile_id    uuid references profiles (id) on delete set null,
  changed       jsonb not null,
  created_at    timestamptz not null default now()
);

create index venue_edits_restaurant_idx on venue_edits (restaurant_id, created_at desc);

-- The venue's public reply to a review, one per review. Shown as the venue's
-- answer; profile_id (the owner who wrote it) is never sent to clients.
create table review_replies (
  review_id  uuid primary key references reviews (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger review_replies_updated_at before update on review_replies
  for each row execute function set_updated_at();

-- restaurants_with_scores is not rebuilt here, so it has no menu_url column;
-- the venue page reads menu_url from restaurants.
