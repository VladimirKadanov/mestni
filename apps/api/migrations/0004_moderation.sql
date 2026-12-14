-- Moderation: hiding and restoring reviews, with the statement of reasons
-- sent to the author (EU Digital Services Act, Art. 17).

-- One row per moderation decision on a review. The reason codes map to the
-- review rules in the terms of use (section 3); see lib/moderation.ts.
create table moderation_actions (
  id            uuid primary key default gen_random_uuid(),
  review_id     uuid not null references reviews (id) on delete cascade,
  action        text not null check (action in ('hide', 'restore')),
  reason        text check (reason in (
                  'fake', 'conflict_of_interest', 'paid', 'offensive',
                  'personal_data', 'spam', 'photo', 'illegal')),
  -- The facts behind the decision, in words; sent to the author as written.
  explanation   text not null check (char_length(explanation) between 1 and 1000),
  moderator_id  uuid references profiles (id) on delete set null,
  -- When the author was emailed about it; null if sending failed.
  notified_at   timestamptz,
  created_at    timestamptz not null default now(),
  check ((action = 'hide') = (reason is not null))
);

create index moderation_actions_review_idx on moderation_actions (review_id, created_at desc);
