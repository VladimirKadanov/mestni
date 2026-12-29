-- Sign in with Apple on the website uses its own client (the Services ID), not
-- the app's bundle id. Apple revokes a refresh token only for the client it was
-- issued to, so keep one per client: deleting an account must end them all.

create table apple_refresh_tokens (
  provider      text not null default 'apple' check (provider = 'apple'),
  subject       text not null,
  -- Empty: issued before this table, to the app.
  client_id     text not null,
  -- AES-256-GCM (iv || tag || ciphertext), see lib/identity.ts.
  refresh_token bytea not null,
  primary key (provider, subject, client_id),
  foreign key (provider, subject) references auth_identities (provider, subject) on delete cascade
);

insert into apple_refresh_tokens (subject, client_id, refresh_token)
select subject, '', refresh_token from auth_identities where provider = 'apple' and refresh_token is not null;

alter table auth_identities drop column refresh_token;
