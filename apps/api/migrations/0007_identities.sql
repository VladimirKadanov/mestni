-- Sign in with Apple / Google: provider accounts linked to a profile.

create table auth_identities (
  provider      text not null check (provider in ('apple', 'google')),
  -- The provider's stable account id (the token's `sub`).
  subject       text not null check (char_length(subject) between 1 and 255),
  profile_id    uuid not null references profiles (id) on delete cascade,
  -- As last seen in a token; the profile keeps its own email.
  email         citext,
  -- Apple only: refresh token for revoking access when the account is
  -- deleted. AES-256-GCM (iv || tag || ciphertext), see lib/identity.ts.
  refresh_token bytea,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz not null default now(),
  primary key (provider, subject)
);

create index auth_identities_profile_idx on auth_identities (profile_id);
