-- Stage 4: how a venue pays for its plan. Either an administrator adds a
-- venue_plans row after an invoice is paid (0008), or the owner subscribes by
-- card through Stripe. See docs/paid-features.md.

insert into app_settings (key, value) values
  -- What the plan costs, in euro cents, for cards and invoices alike.
  ('plan_price_month_cents', 2900),
  ('plan_price_year_cents', 29000),
  -- Closed invoice requests (company details) are deleted after this many days.
  ('invoice_request_retention_days', 90);

-- One row per venue that ever opened Stripe checkout.
create table venue_billing (
  restaurant_id      uuid primary key references restaurants (id) on delete cascade,
  -- The last checkout page opened; closed before another one is, so a venue
  -- can't be subscribed twice.
  stripe_checkout_id text
);

-- A copy of the Stripe subscription. Only ever written from what Stripe
-- answers (lib/billing.ts), never from a browser redirect.
create table venue_subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  restaurant_id          uuid not null references restaurants (id) on delete cascade,
  -- The owner who subscribed; only they can open the billing portal.
  profile_id             uuid references profiles (id) on delete set null,
  stripe_subscription_id text not null unique,
  stripe_customer_id     text not null,
  -- Stripe's status as is: active, past_due, canceled, unpaid, incomplete ...
  status                 text not null,
  billing_interval       text not null check (billing_interval in ('month', 'year')),
  current_period_start   timestamptz not null,
  current_period_end     timestamptz not null,
  cancel_at_period_end   boolean not null default false,
  -- When it first gave the plan; null while the first payment is pending.
  activated_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index venue_subscriptions_venue_idx on venue_subscriptions (restaurant_id, created_at desc);
create index venue_subscriptions_profile_idx on venue_subscriptions (profile_id);

create trigger venue_subscriptions_updated_at before update on venue_subscriptions
  for each row execute function set_updated_at();

-- Whether a subscription gives the plan now. The 3 days cover a renewal whose
-- webhook is late; after a failed renewal the plan stays for 14 days while
-- Stripe retries the card.
create or replace function subscription_is_live(status text, period_start timestamptz, period_end timestamptz)
returns boolean language sql stable as $$
  select (status in ('active', 'trialing') and period_end + interval '3 days' > now())
      or (status = 'past_due' and period_start + interval '14 days' > now())
$$;

-- The plan each paying venue has today, however it is paid. Everything that
-- needs a plan reads this (or venue_has_plan).
create view venue_active_plans as
select restaurant_id, starts_on, ends_on, includes_highlight, source
  from venue_plans
 where ended_at is null and today_sofia() between starts_on and ends_on
union all
select restaurant_id,
       (current_period_start at time zone 'Europe/Sofia')::date,
       (current_period_end at time zone 'Europe/Sofia')::date,
       true, 'card'
  from venue_subscriptions
 where subscription_is_live(status, current_period_start, current_period_end);

create or replace function venue_has_plan(venue uuid) returns boolean
language sql stable as $$
  select exists (select 1 from venue_active_plans where restaurant_id = venue)
$$;

-- "Send us an invoice": company details for the administrator.
create table invoice_requests (
  id               uuid primary key default gen_random_uuid(),
  restaurant_id    uuid not null references restaurants (id) on delete cascade,
  profile_id       uuid not null references profiles (id) on delete cascade,
  company_name     text not null check (char_length(company_name) between 1 and 200),
  -- Bulgarian company number (ЕИК): 9 digits, 13 for a branch.
  eik              text not null check (eik ~ '^(\d{9}|\d{13})$'),
  vat_number       text check (vat_number is null or char_length(vat_number) <= 20),
  address          text not null check (char_length(address) between 1 and 300),
  email            citext not null check (char_length(email) <= 254),
  billing_interval text not null check (billing_interval in ('month', 'year')),
  -- The price when it was asked for.
  amount_cents     integer not null,
  status           text not null default 'open' check (status in ('open', 'paid', 'dismissed')),
  plan_id          uuid references venue_plans (id) on delete set null,
  created_at       timestamptz not null default now(),
  closed_at        timestamptz,
  check ((status = 'open') = (closed_at is null))
);

create unique index invoice_requests_one_open_idx on invoice_requests (restaurant_id) where status = 'open';
create index invoice_requests_profile_idx on invoice_requests (profile_id);
