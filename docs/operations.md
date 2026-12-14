# Running the backend

Everything runs from `docker-compose.yml`, locally and on the server.

| Service | What it is | Port (all bound to localhost) |
| --- | --- | --- |
| `db` | Postgres 17 + PostGIS 3.5 | 5432 |
| `storage` | SeaweedFS with an S3 API, for review photos | 8333 |
| `api` | The TypeScript API; runs migrations on start | 3000 (localhost; put a reverse proxy in front) |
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

Review photos live in the `S3_BUCKET` bucket of the `storage` service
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

## Moderation

Moderators are profiles with `role = 'admin'`. Make one by hand after they
have signed in once:

```sh
docker compose exec db psql -U mestni -c "update profiles set role = 'admin' where email = 'you@example.com'"
```

They call the admin endpoints with their own session token (the `token`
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

## Production checklist

- Put Caddy or nginx in front of `api` for HTTPS and set `TRUST_PROXY=true`.
- `EMAIL_TRANSPORT=smtp` with an EU mail provider; set SPF/DKIM for the sender domain.
- Fill in `BACKUP_S3_*` for off-site copies, and copy the photo bucket off-site.
- Set `PUBLIC_BASE_URL` to the API's public https origin.
- Uptime monitoring on `GET /v1/health`.
- `AUTH_TEST_ACCOUNTS` only for the App Store / Google Play review account.
- Set `CONTACT_EMAIL` to a mailbox someone reads (moderation objections go there).
