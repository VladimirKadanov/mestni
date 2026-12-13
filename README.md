# Mestni (Местни)

A Bulgarian restaurant guide for iPhone and Android, where scores come from real
visitors. Inspired by Japan's Tabelog; our own name, look and code.

## Repository layout

| Path | What |
| --- | --- |
| `apps/api` | TypeScript API (Fastify + Postgres/PostGIS) |
| `apps/mobile` | Expo app (coming) |
| `packages/api-contract` | OpenAPI contract and generated TypeScript types: the source of truth between app and API |
| `infra/` | Docker pieces: backups, photo storage |
| `docs/` | How the score works, how to run and back up the backend |

pnpm workspaces; Node 24.

## Quick start

```sh
corepack enable
pnpm install
cp .env.example .env     # fill in the secrets
docker compose up -d --build
curl localhost:3000/v1/health
```

API explorer: http://localhost:3000/docs. Details in [docs/operations.md](docs/operations.md).
