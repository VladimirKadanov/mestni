# The website

`apps/web` is the guide in the browser (Next.js, rendered on the server so
search engines see every venue) and the pages where owners claim and manage
their venue, with everything the app does: accounts, reviews, lists,
reservations, owners' tools and administration.

## Run it

```sh
pnpm install
pnpm dev:api                          # the API on :3000 (docs/operations.md)
pnpm --filter @mestni/web dev         # the site on http://localhost:3001
```

Settings (`apps/web/.env.example`), read when the server starts:

| Name | What |
| --- | --- |
| `API_URL` | Where the web server reaches the API. In Docker Compose it is `http://api:3000` |
| `SITE_URL` | The site's public address: canonical links, sitemap, share cards, the return address for Apple and Google, and the only origin photo uploads are accepted from |
| `GOOGLE_WEB_CLIENT_ID` | Shows "Continue with Google"; empty hides it. See below |
| `APPLE_WEB_CLIENT_ID` | Shows "Continue with Apple"; empty hides it. See below |

## On the server

1. Point the site's domain (also `www.`) and the API's domain at the server.
2. In `.env`: `SITE_DOMAIN=mestni.example`, `API_DOMAIN=api.mestni.example`,
   `SITE_URL=https://mestni.example`, `TRUST_PROXY=true`, and
   `PUBLIC_BASE_URL=https://api.mestni.example` for the app's photo links.
3. `docker compose --profile edge up -d --build`. Caddy gets the certificates.

`TRUST_PROXY=true` matters: the web server calls the API for every visitor and
passes their address on in `X-Forwarded-For`. Without it all visitors share
one rate limit. If you use your own proxy instead of the `caddy` service, make
it replace `X-Forwarded-For` rather than add to it (nginx:
`proxy_set_header X-Forwarded-For $remote_addr;`), or visitors can fake their
address and dodge the limits.

## Sign in with Apple and Google

A button shows when its client id is set here **and** the API accepts that
provider (`docs/operations.md`). Both providers send the person back with a
form post to `/api/auth/{google|apple}` on the site, carrying an identity
token that the API checks. No secret is needed on the site, and none of their
scripts run on our pages.

**Google**: in the Google Cloud console open the *web* client and add

- Authorized redirect URI: `https://SITE_DOMAIN/api/auth/google`
  (and `http://localhost:3001/api/auth/google` to try it locally).

Set `GOOGLE_WEB_CLIENT_ID` to that client's id, and keep the same id in the
API's `GOOGLE_CLIENT_IDS`.

**Apple** (needs the developer membership and the real domain; Apple accepts
neither `http` nor `localhost`): under *Identifiers* add a *Services ID*, for
example `bg.mestni.web`, turn on Sign in with Apple with `bg.mestni.app` as the
primary App ID, and enter

- Domain: `SITE_DOMAIN`
- Return URL: `https://SITE_DOMAIN/api/auth/apple`

Set `APPLE_WEB_CLIENT_ID` to the Services ID and add it to the API's
`APPLE_AUDIENCES`, after the app's bundle id.

## Administration

`/admin` shows people with the role `admin` what waits for a decision: reports
about reviews, ownership claims with their proofs, and requests for an invoice.
Everyone else gets "no such page". A plan is switched on from the invoice
request, or from *Plans* in a venue's manage pages; an offer is hidden from the
venue's *Offers*. How to make someone an administrator: `docs/operations.md`.

## How it is put together

- **Addresses**: Bulgarian at the root (`/sofia`), English under `/en`
  (`/en/sofia`). `src/proxy.ts` maps them to `src/app/[locale]` and sets the
  content security policy. A page is built with `getI18n(params)`; links go
  through `to('/path')`.
- **Words, formatting, form checks** come from the app
  (`apps/mobile/src/i18n`, `apps/mobile/src/lib`, imported as `@/…`), so both
  say the same thing. Only import modules there that don't use React Native.
  Words only the site needs are in `src/lib/strings.ts`.
- **The API** is called from the server only (`src/lib/api.ts`), so the browser
  never sees the session token and the API needs no CORS. The token is in an
  `httpOnly`, `SameSite=Lax` cookie. Forms are server actions (`src/actions`)
  and work without JavaScript, except for photos, reviews and the map. (Next
  draws the "no such page" and error pages in the browser, so those need it.)
- **Photos** are served at `/photos/{id}/{size}` and uploaded through
  `/api/uploads`, both passed on to the API.
- **Embroidery**: every venue without a photo, every city and cuisine gets its
  own motif, computed from its id (`apps/mobile/src/lib/stitch.ts`, shared with the app).
- **The chosen city** is remembered in the cookie `mestni_city` (`src/lib/city.ts`).
- **Look**: colors and sizes in `globals.css` are those of `packages/ui`; a
  test compares them.
- **Map**: MapLibre with tiles from [OpenFreeMap](https://openfreemap.org)
  (free, no key, no cookies). The tile address is `STYLE` in
  `src/lib/maplibre.ts` and `TILES` in `src/proxy.ts`.
- **Privacy policy and terms** are the files in `site/src`, also published to
  GitHub Pages.

## The paid plan

`/business/venues/{id}/plan` (`/en/...` in English) shows the owner the venue's
plan and the two ways to pay: by card on Stripe's page, or by invoice. Prices
and whether card payment works come from the API; without Stripe keys only the
invoice form shows. Stripe sends the owner back with `?checkout=success`, and
the page asks the API again every three seconds, for a minute, until Stripe's
webhook has switched the plan on. Setting Stripe up: `docs/paid-features.md`.

## Offers, ads and reservations

- Everything paid carries the "Реклама" / "Advertisement" label. The ad card
  (`components/Highlight.tsx`) stands above the results on city pages and in
  Search, never in a ranking and not in "near me".
- Owners run a venue under `/business/venues/{id}`: statistics, reservations,
  offers, photos and the plan.
- Views and taps for the statistics are sent by the visitor's browser to
  `/api/events/{id}` once the page or the ad is really on the screen, so
  prefetching doesn't count, and known bots are left out. No cookie, nothing
  about the person is kept.

## Opening hours and dates

Opening hours are read with the app's `lib/openingHours.ts`: "open now" on
cards and venue pages, the week, the owners' editor, and which reservation
times are offered first. The image sets `TZ=Europe/Sofia`, so "today" and
"yesterday" follow Bulgaria; set it too when running the site without Docker
on a server in another time zone.
