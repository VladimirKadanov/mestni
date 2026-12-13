# Running the backend

Everything runs from `docker-compose.yml`, locally and on the server.

| Service | What it is | Port (all bound to localhost) |
| --- | --- | --- |
| `db` | Postgres 17 + PostGIS 3.5 | 5432 |
| `storage` | SeaweedFS with an S3 API, for photos from stage 2 | 8333 |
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

## Production checklist

- Put Caddy or nginx in front of `api` for HTTPS and set `TRUST_PROXY=true`.
- `EMAIL_TRANSPORT=smtp` with an EU mail provider; set SPF/DKIM for the sender domain.
- Fill in `BACKUP_S3_*` for off-site copies.
- Uptime monitoring on `GET /v1/health`.
- `AUTH_TEST_ACCOUNTS` only for the App Store / Google Play review account.
