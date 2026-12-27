# Mestni (Местни)

A Bulgarian restaurant guide for iPhone, Android and the web, where scores come from real
visitors. Inspired by Japan's Tabelog; our own name, look and code.

## Repository layout

| Path | What |
| --- | --- |
| `apps/api` | TypeScript API (Fastify + Postgres/PostGIS) |
| `apps/mobile` | Expo app for iPhone and Android |
| `apps/web` | Website: the guide in the browser and the pages for venue owners (Next.js) |
| `packages/api-contract` | OpenAPI contract and generated TypeScript types: the source of truth between app and API |
| `infra/` | Docker pieces: backups, photo storage |
| `data/osm/` | OpenStreetMap venue snapshots and the launch shortlist (ODbL) |
| `docs/` | How the score works, how to run and back up the backend, the [website](docs/web.md), the [OSM venue import](docs/osm-import.md) |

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

Load real Sofia venues from OpenStreetMap: `pnpm --filter @mestni/api osm:import -- --city sofia` (see [docs/osm-import.md](docs/osm-import.md)).
