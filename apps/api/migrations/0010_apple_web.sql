-- Sign in with Apple on the website uses its own client (the Services ID), not
-- the app's bundle id. Apple revokes a refresh token only for the client it was
-- issued to, so remember which one. Null: issued before this, to the app.

alter table auth_identities add column refresh_client_id text;
