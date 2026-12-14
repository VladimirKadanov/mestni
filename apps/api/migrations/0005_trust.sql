-- Stage 3: reviewer weights that grow with account age and history, and
-- visit verification by location. See docs/score.md.

-- ---------------------------------------------------------------------------
-- Settings (all tunable with one SQL update, no deploy)
-- ---------------------------------------------------------------------------

insert into app_settings (key, value) values
  -- trust_weight = base_new
  --   + age_bonus      * min(account age in days / age_full_days, 1)
  --   + history_bonus  * min(published reviews / history_full_reviews, 1)
  --   + verified_bonus * min(verified published reviews / verified_full_reviews, 1)
  --   - hidden_penalty * reviews currently hidden by moderation
  -- clamped to [min_weight, max_weight] (never outside 0.10 to 3.00).
  ('trust_base_new', 0.50),
  ('trust_age_bonus', 0.50),
  ('trust_age_full_days', 30),
  ('trust_history_bonus', 1.00),
  ('trust_history_full_reviews', 20),
  ('trust_verified_bonus', 0.50),
  ('trust_verified_full_reviews', 10),
  ('trust_hidden_penalty', 0.50),
  ('trust_min_weight', 0.10),
  ('trust_max_weight', 3.00),
  -- Visit verification by location: the phone must be within this many
  -- metres of the venue (plus its reported accuracy, up to the same again),
  -- report an accuracy no worse than max_accuracy_m, and the visit date must
  -- be at most max_age_days before today (Europe/Sofia).
  ('verified_visit_radius_m', 150),
  ('verified_visit_max_accuracy_m', 200),
  ('verified_visit_max_age_days', 1);

-- ---------------------------------------------------------------------------
-- Trust weight
-- ---------------------------------------------------------------------------

-- The formula's value for an account with no age and no reviews, so a burst
-- of new accounts never counts more than that before the job runs.
create or replace function trust_weight_new_account() returns numeric
language sql stable as $$
  select round(greatest(0.10, least(3.00, greatest(
    coalesce((select value from app_settings where key = 'trust_min_weight'), 0.10),
    least(
      coalesce((select value from app_settings where key = 'trust_max_weight'), 3.00),
      coalesce((select value from app_settings where key = 'trust_base_new'), 0.50)
    )
  ))), 2)
$$;

alter table profiles
  alter column trust_weight set default trust_weight_new_account(),
  -- Set by hand to pin trust_weight; the recalculation leaves the row alone.
  add column trust_weight_locked boolean not null default false,
  -- When the recalculation last changed trust_weight.
  add column trust_recalculated_at timestamptz;

-- Recomputes every unlocked profile's trust_weight and returns how many rows
-- changed. Only rows whose value differs are written.
create or replace function recalculate_trust_weights() returns integer
language plpgsql as $$
declare
  changed integer;
begin
  with s as (
    select
      coalesce(max(value) filter (where key = 'trust_base_new'), 0.50) as base_new,
      coalesce(max(value) filter (where key = 'trust_age_bonus'), 0) as age_bonus,
      max(value) filter (where key = 'trust_age_full_days') as age_full,
      coalesce(max(value) filter (where key = 'trust_history_bonus'), 0) as history_bonus,
      max(value) filter (where key = 'trust_history_full_reviews') as history_full,
      coalesce(max(value) filter (where key = 'trust_verified_bonus'), 0) as verified_bonus,
      max(value) filter (where key = 'trust_verified_full_reviews') as verified_full,
      coalesce(max(value) filter (where key = 'trust_hidden_penalty'), 0) as hidden_penalty,
      coalesce(max(value) filter (where key = 'trust_min_weight'), 0.10) as min_weight,
      coalesce(max(value) filter (where key = 'trust_max_weight'), 3.00) as max_weight
    from app_settings
    where key like 'trust\_%'
  ),
  review_stats as (
    select
      profile_id,
      count(*) filter (where status = 'published') as published,
      count(*) filter (where status = 'published' and is_verified_visit) as verified,
      count(*) filter (where status = 'hidden') as hidden
    from reviews
    group by profile_id
  ),
  -- Reviews hidden by moderation and then deleted by the author still count,
  -- so deleting doesn't shed the penalty (review_id is null by then).
  deleted_hidden as (
    select latest.profile_id, count(*) as hidden
    from (
      select distinct on (profile_id, restaurant_id) profile_id, restaurant_id, action
      from moderation_actions
      order by profile_id, restaurant_id, created_at desc, id desc
    ) latest
    where latest.action = 'hide'
      and not exists (
        select 1 from reviews rv
        where rv.profile_id = latest.profile_id and rv.restaurant_id = latest.restaurant_id
      )
    group by latest.profile_id
  ),
  target as (
    select
      p.id,
      round(greatest(0.10, least(3.00, greatest(s.min_weight, least(s.max_weight,
        s.base_new
        + s.age_bonus * least(coalesce(extract(epoch from now() - p.created_at) / 86400 / nullif(s.age_full, 0), 1), 1)
        + s.history_bonus * least(coalesce(coalesce(rs.published, 0) / nullif(s.history_full, 0), 1), 1)
        + s.verified_bonus * least(coalesce(coalesce(rs.verified, 0) / nullif(s.verified_full, 0), 1), 1)
        - s.hidden_penalty * (coalesce(rs.hidden, 0) + coalesce(dh.hidden, 0))
      )))), 2) as weight
    from profiles p
    cross join s
    left join review_stats rs on rs.profile_id = p.id
    left join deleted_hidden dh on dh.profile_id = p.id
    where not p.trust_weight_locked
  )
  update profiles p
     set trust_weight = t.weight, trust_recalculated_at = now()
    from target t
   where p.id = t.id and p.trust_weight <> t.weight;
  get diagnostics changed = row_count;
  return changed;
end
$$;

-- ---------------------------------------------------------------------------
-- Verified visits
-- ---------------------------------------------------------------------------

alter table reviews
  add column visit_verified_at timestamptz,
  add column visit_verification_method text
    check (visit_verification_method in ('location', 'receipt', 'manual'));

-- Nothing set is_verified_visit before this, but keep any hand-made rows valid.
update reviews set visit_verified_at = updated_at, visit_verification_method = 'manual'
 where is_verified_visit;

alter table reviews add constraint reviews_verified_visit_fields check (
  (is_verified_visit and visit_verified_at is not null and visit_verification_method is not null)
  or (not is_verified_visit and visit_verified_at is null and visit_verification_method is null)
);

-- updatedAt means "the author edited it" (or moderation changed it), so
-- verifying a visit doesn't touch it.
drop trigger reviews_updated_at on reviews;
create trigger reviews_updated_at before update of rating, body, visited_on, status on reviews
  for each row execute function set_updated_at();
