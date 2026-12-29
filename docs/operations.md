# Running the backend

Everything runs from `docker-compose.yml`, locally and on the server.

| Service | What it is | Port (bound to localhost unless noted) |
| --- | --- | --- |
| `db` | Postgres 17 + PostGIS 3.5 | 5432 |
| `storage` | SeaweedFS with an S3 API, for review photos | 8333 |
| `api` | The TypeScript API; runs migrations on start | 3000 (localhost; put a reverse proxy in front) |
| `web` | The website, calls `api` on the inside network (see [web.md](web.md)) | 3001 |
| `caddy` | HTTPS for the site and the API (`--profile edge`, server only) | 80, 443 (public) |
| `backup` | Nightly `pg_dump`, optional off-site copy | — |
| `mailpit` | Local inbox for sign-in emails (`--profile mail`) | 8025 |

## First start

```sh
cp .env.example .env          # set the passwords and AUTH_CODE_SECRET
docker compose up -d --build
docker compose logs -f api    # sign-in codes are printed here in development
```

Open http://localhost:3000/docs for the API explorer.

Optional demo data (six made-up Sofia venues with reviews), for the app before
the OpenStreetMap import exists:

```sh
pnpm install
pnpm --filter @mestni/api seed:dev   # uses DATABASE_URL from .env
```

## Developing the API without Docker

Keep `db` running in Docker and run the API with hot reload:

```sh
docker compose up -d db
pnpm install
pnpm dev:api
```

Tests need a database named `mestni_test` (they wipe it):

```sh
docker compose exec db createdb -U mestni mestni_test
TEST_DATABASE_URL=postgres://mestni:<password>@localhost:5432/mestni_test pnpm --filter @mestni/api test
```

## Migrations

SQL files in `apps/api/migrations`, applied in name order on API start (or
`pnpm --filter @mestni/api migrate`). Never edit an applied file; add
`0002_....sql` instead.

## Photo storage

Review photos (and venue claim proofs, see below) live in the `S3_BUCKET` bucket of the `storage` service
(`storage-data` volume). The bucket is private: the API serves every photo at
`/v1/photos/{id}/{large|thumb}` and only while its review is published, with a
one-year `immutable` cache header, so a CDN or the reverse proxy can cache them.

- Uploads are re-encoded by the API (sharp): turned upright, all metadata
  (including GPS) removed, stored as two JPEGs under
  `reviews/<reviewId>/<photoId>/{large,thumb}.jpg`.
- `PHOTO_MAX_BYTES` (default 10 MB) caps an upload; `max_photos_per_review` in
  `app_settings` (default 6) caps photos per review, changeable without a deploy.
- `PUBLIC_BASE_URL` (e.g. `https://api.mestni.app`) makes photo URLs in
  responses absolute; leave it empty for path-absolute URLs.
- Without `S3_*` settings the API still starts; uploads answer 503
  `photo_storage_unavailable`. If the bucket can't be created at start the API
  logs a warning and keeps running.
- Deleting a photo, a review or an account deletes the files right after the
  database change. A failed file delete is logged ("could not delete stored
  photo") with the key; delete it by hand then. Files of hidden reviews stay
  stored but are not served.

## Backups

The `backup` service dumps the database every night at `BACKUP_TIME`
(Europe/Sofia, default 03:00) into `./backups`, keeping `BACKUP_KEEP_DAYS` days.
Set the `BACKUP_S3_*` variables to also copy each dump to a bucket at another
provider, which is the off-site copy the plan asks for.

```sh
docker compose exec backup backup.sh now          # take one now
docker compose stop api                            # restore (replaces all data!)
docker compose exec backup restore.sh /backups/mestni-YYYYMMDD-HHMMSS.dump
docker compose start api
```

Test a restore every few months; an untested backup is a hope, not a backup.

The nightly job backs up Postgres only, not the photo bucket. Until photo
backups are automated, copy the bucket off-site with any S3 tool, e.g.:

```sh
aws --endpoint-url http://localhost:8333 s3 sync s3://mestni-photos ./photo-backup
```

A database restored from an older dump than the bucket just leaves some unused
files; a bucket older than the database leaves photos that answer 404.

## Sign in with Apple and Google

Next to the email code, the app can sign in with Apple and Google. The app
gets an identity token on the device and posts it to `POST /v1/auth/apple` or
`/v1/auth/google`; the API checks it against the provider's published keys
and the audiences below. `GET /v1/auth/providers` tells the app which buttons
to show: **leaving a variable empty simply hides that button** (the endpoint
answers 503 `sign_in_unavailable`). Nothing else needs setting up to run
without them.

| Variable | Where the value comes from |
| --- | --- |
| `APPLE_AUDIENCES` | Apple Developer → Certificates, Identifiers & Profiles. The app's bundle id `bg.mestni.app` (native iOS sign-in), plus the website's Services ID (`docs/web.md`). Comma-separated, the bundle id first. |
| `GOOGLE_CLIENT_IDS` | Google Cloud console → APIs & Services → Credentials. List **every** OAuth client id whose tokens the app can produce: the iOS client, the web client (Android's native sign-in issues tokens for the web client id passed as `webClientId`), and the Android client. A missing one rejects those sign-ins with 401. |
| `APPLE_TEAM_ID` | Apple Developer → Membership (10 characters). |
| `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | Apple Developer → Keys → new key with "Sign in with Apple" enabled for the app id. The key id, and the downloaded `.p8` file's contents (PEM; on one line with `\n` escapes is fine). The file can be downloaded only once. |
| `APPLE_CLIENT_ID` | Optional; defaults to the first of `APPLE_AUDIENCES`. The bundle id. Used to revoke tokens stored before the website had its own client; newer ones remember which client they were issued to. |

The three Apple key variables are for **revoking** the app's access to the
Apple account when the user deletes their Mestni account, which App Store
review requires. Set all three or none. With them, the API exchanges the
`authorizationCode` the app sends at sign-in for an Apple refresh token,
stores it encrypted (AES-256-GCM, key derived from `AUTH_CODE_SECRET`, so
changing that secret makes stored tokens unreadable), and calls Apple's
revoke endpoint on account deletion. A failed exchange or revoke is logged
("apple authorization code exchange failed", "could not revoke Apple token")
and never blocks sign-in or deletion.

Accounts: an Apple or Google account already linked signs into its profile;
otherwise the profile with the same (provider-verified) email is used, or a
new one is made. Apple "Hide My Email" relay addresses are ordinary emails
here, so such a user gets a separate account from one made with their real
address. Linked providers are in `auth_identities` and in `signInMethods`
on `GET /v1/me`. Rejected tokens are logged at info level with the reason,
never the token.

## Moderation

Moderators are profiles with `role = 'admin'`. Make one by hand after they
have signed in once:

```sh
docker compose exec db psql -U mestni -c "update profiles set role = 'admin' where email = 'you@example.com'"
```

They work in the app (Profile → Administration) or on the website (`/admin`).
For scripts, the same admin endpoints take their own session token (the `token`
from `POST /v1/auth/email/verify`; full details in `/docs`, tag `admin`):

```sh
API=https://api.example.com; T=<token>
curl -H "Authorization: Bearer $T" $API/v1/admin/reports                     # open reports
curl -H "Authorization: Bearer $T" -H 'Content-Type: application/json' \
  -d '{"reason":"personal_data","explanation":"The review names a waiter and their phone number."}' \
  $API/v1/admin/reviews/<reviewId>/hide
curl -H "Authorization: Bearer $T" -H 'Content-Type: application/json' \
  -d '{"explanation":"Thanks for removing the phone number."}' \
  $API/v1/admin/reviews/<reviewId>/restore
curl -X POST -H "Authorization: Bearer $T" $API/v1/admin/reports/<reportId>/reject
```

Hiding emails the author, in their app language, the reason, the rule of the
terms of use it breaks, the `explanation` as written (so write it in their
language), and how to object within 6 months (EU Digital Services Act,
Art. 17). Replies go to `CONTACT_EMAIL`. Every decision is kept in
`moderation_actions`; `notified_at` is null where the email failed, so
resend those by hand. Don't hide reviews with SQL: the author would get no
email.

## Trust weights and verified visits

How reviewer weights and verified visits work, and every constant, is in
`docs/score.md`. The constants live in `app_settings`, so changing one is an
SQL update, not a deploy.

The API recalculates every reviewer's `trust_weight` 30 seconds after it
starts and then every `TRUST_RECALC_INTERVAL_MINUTES` (default 360; `0` turns
the job off). With several API containers only one runs it at a time (an
advisory lock); the others skip that round. To recalculate now, e.g. after
changing a constant:

```sh
docker compose exec api node dist/trust-recalc.js   # in the container
pnpm --filter @mestni/api trust:recalc              # from a checkout, uses DATABASE_URL from .env
```

Pin a weight by hand (e.g. a known local food writer, or a suspected
sockpuppet) so the recalculation leaves it alone, and unpin it later:

```sh
docker compose exec db psql -U mestni -c "update profiles set trust_weight = 2.00, trust_weight_locked = true where email = 'writer@example.com'"
docker compose exec db psql -U mestni -c "update profiles set trust_weight_locked = false where email = 'writer@example.com'"
```

A pinned weight must stay between 0.10 and 3.00. After unpinning, the next
recalculation sets the formula's value again.

Visit verification by location accepts a phone within
`verified_visit_radius_m` metres of the venue (default 150), plus its reported
accuracy up to the same again, refuses fixes worse than
`verified_visit_max_accuracy_m` (200), and only for visits dated within
`verified_visit_max_age_days` (1: today or yesterday). For example, to widen
the radius for venues in large malls:

```sh
docker compose exec db psql -U mestni -c "update app_settings set value = 250 where key = 'verified_visit_radius_m'"
```

The phone's coordinates are used for one distance check and are not stored or
logged; keep it that way if you add logging (the privacy policy promises it).

## Venue claims and owners

A person taps "Are you the owner?" on a venue page, gives a contact email and
phone, and uploads up to 3 proof images (a receipt, an invoice, the sign).
An admin then approves or rejects the claim. Same tokens and tag `admin` in
`/docs` as for moderation:

```sh
curl -H "Authorization: Bearer $T" $API/v1/admin/claims                     # pending, oldest first
curl -H "Authorization: Bearer $T" "$API/v1/admin/claims?status=approved"   # or rejected, withdrawn
curl -H "Authorization: Bearer $T" -o proof.jpg \
  $API/v1/admin/claims/<claimId>/proofs/<proofId>                           # ids from proofIds
curl -H "Authorization: Bearer $T" -H 'Content-Type: application/json' \
  -d '{"note":"The invoice matches the venue."}' \
  $API/v1/admin/claims/<claimId>/approve                                    # note is optional
curl -H "Authorization: Bearer $T" -H 'Content-Type: application/json' \
  -d '{"note":"The photo does not show the venue name. Send an invoice or a photo of the sign."}' \
  $API/v1/admin/claims/<claimId>/reject                                     # note is required
```

- Approving needs at least one proof image (422 `proof_required`). It makes
  the claimant an owner (`venue_owners`), sets `is_claimed` (the "confirmed
  by the owner" badge), rejects every other pending claim for the venue with
  an automatic note, and hides the new owner's own published review of the
  venue, if any, as `conflict_of_interest` with the usual statement of
  reasons email. Owners can't post a new review of their venue.
- The claimant is emailed the decision in their app language at their
  sign-in address, with your note as written (so write it in their
  language). Replies go to `CONTACT_EMAIL`. `venue_claims.notified_at` is
  null where the email failed; resend those by hand.
- Owners can edit phone, website, opening hours, price level and menu link
  (`PATCH /v1/venues/{id}`; admins can too). The first edit sets
  `osm_sync = false`, so OSM re-imports leave the venue's details alone.
  Every edit is logged in `venue_edits` with the old and new values.
- Owners can reply to reviews of their venue. Replies show as the venue's
  answer, never with the owner's name. Admins can delete a reply:
  `curl -X DELETE -H "Authorization: Bearer $T" $API/v1/reviews/<reviewId>/reply`.

Removing an owner (e.g. they sold the venue); `is_claimed` turns false when
no owner is left, their replies stay:

```sh
curl -X DELETE -H "Authorization: Bearer $T" $API/v1/admin/venues/<venueId>/owners/<profileId>
```

Find the profile id with
`select vo.profile_id, p.email from venue_owners vo join profiles p on p.id = vo.profile_id where vo.restaurant_id = '<venueId>'`.

**Proof images** are never public: they are stored once, re-encoded without
metadata, under `claims/<claimId>/<proofId>.jpg` in the photo bucket, and
only admins can fetch them (`Cache-Control: private, no-store`). Withdrawing
a claim or deleting the account deletes them at once.

**Retention.** Proof images are deleted 90 days after the decision
(`claim_proof_retention_days` in `app_settings`); claims that don't back a
current ownership (rejected, withdrawn, or approved for an owner who was
since removed) are deleted at the same time. The approved claim of a current
owner is kept, without its images. The API runs this purge once a day (first
run 5 minutes after start) when the `S3_*` settings are present. To run it by
hand:

```sh
pnpm --filter @mestni/api claims:purge                # from a checkout, with .env
docker compose exec api node dist/claims-purge.js     # in the API container
```

Without the `S3_*` settings it does not run, so rows are never marked deleted
while the files stay. A failed file delete is logged like a photo delete;
delete the key by hand.

## Production checklist

- HTTPS: set `SITE_DOMAIN`, `API_DOMAIN`, `SITE_URL` and `TRUST_PROXY=true`, then start with
  `docker compose --profile edge up -d --build` ([web.md](web.md)); or put your own proxy in front of `web` and `api`.
- `EMAIL_TRANSPORT=smtp` with an EU mail provider; set SPF/DKIM for the sender domain.
- Fill in `BACKUP_S3_*` for off-site copies, and copy the photo bucket off-site.
- Set `PUBLIC_BASE_URL` to the API's public https origin.
- Uptime monitoring on `GET /v1/health`.
- `AUTH_TEST_ACCOUNTS` only for the App Store / Google Play review account.
- Set `CONTACT_EMAIL` to a mailbox someone reads (moderation objections and claim questions go there).
- If Sign in with Apple is offered, set the `APPLE_TEAM_ID` / `APPLE_KEY_ID` /
  `APPLE_PRIVATE_KEY` key so account deletion revokes Apple access.
