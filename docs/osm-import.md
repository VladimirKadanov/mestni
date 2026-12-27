# OpenStreetMap venue import

Venues are seeded from OpenStreetMap (OSM). Google Places data is not used:
its terms forbid storing it.

## Run it

```sh
# 1. Download a fresh snapshot from Overpass into data/osm/sofia.overpass.json
pnpm --filter @mestni/api osm:fetch -- --city sofia

# 2. Load it into the database in DATABASE_URL (runs migrations first) and
#    write data/osm/sofia-shortlist.csv and data/osm/sofia-report.json
pnpm --filter @mestni/api osm:import -- --city sofia

#    Files only, no database:
pnpm --filter @mestni/api osm:import -- --city sofia --dry-run
```

Cities: `sofia`, `plovdiv`, `varna`, `burgas` (`apps/api/src/osm/cities.ts`).
Run step 2 once per city; a city without an import is offered in the app but
has no venues. Snapshots of all four are in `data/osm/`:

```sh
for city in sofia plovdiv varna burgas; do
  pnpm --filter @mestni/api osm:import -- --city $city
done
```

Options: `--file <path>` (another snapshot), `--overpass-url <url>` (another
Overpass server), `--shortlist <n>` (default 250), `--keep-missing` (do not
close venues that disappeared from OSM).

The **OSM snapshot** workflow (`.github/workflows/osm-snapshot.yml`) does steps
1 and 2 (`--dry-run`) on GitHub's runners, uploads `data/osm/` as an artifact
and commits it back to the feature branch it ran on. It only runs when started
by hand from the Actions tab (pick a feature branch, not main). GitHub does not
run CI on the bot's commit, so push again afterwards to get checks.

## What is imported

Named OSM objects (points, buildings and areas) inside the city's bounding
box (`apps/api/src/osm/cities.ts`) with one of these tags:

| OSM tag | `venue_type` |
|---|---|
| amenity=restaurant | restaurant |
| amenity=cafe | cafe |
| amenity=fast_food | fast_food |
| amenity=bar / pub / biergarten | bar / pub / biergarten |
| amenity=ice_cream | ice_cream |
| shop=bakery | bakery |
| shop=pastry, shop=confectionery | pastry |

This is the default picked for launch (the plan left venue types open). Left
out: nightclubs, hookah bars, food courts, vending. Change the list in
`apps/api/src/osm/venue-types.ts` and the check in a new migration.

Skipped: objects with no name, `opening_hours=closed`, `disused=yes`, or an
`end_date` in the past.

### Fields

- `name`: OSM `name` (in Sofia almost always Cyrillic), else `name:bg`.
- `name_latin`: only when `name` is Cyrillic: `name:en`, `name:bg-Latn`,
  `int_name` or `name:latin`. Otherwise empty; search already matches the
  automatic transliteration, so "Shtastie" finds "Щастие".
- `address`: `addr:street addr:housenumber, София`.
- `phone`, `website`: first value; websites get `https://` if missing.
- `opening_hours`: as in OSM.
- cuisines: `cuisine=*` mapped to our 20 cuisines in
  `apps/api/src/osm/cuisines.ts`; cafés, bakeries and ice cream shops get a
  default. Unknown values are counted in the report's `unmappedCuisines` so
  the table can grow.
- `price_level`: OSM has no usable price tag, so it stays empty.

### Duplicates

The same place is often in OSM twice (entrance point plus building outline).
Two objects with the same name, compared after folding Cyrillic/Latin spelling
and dropping words like "ресторант" or "механа", within 75 m are one venue.
The kept record is the one with the most reviews, then one already in the
database, then the more detailed one, so the choice does not flip between
runs and strand reviews on a closed twin. Gaps are filled from the other.
Merges are listed in the report.

A name found at 4 or more places, or carrying a `brand` tag, is a chain.
Chains are imported but never shortlisted.

## Re-imports

Venues are matched by OSM id, so re-running is safe:

- OSM-owned fields and cuisines are refreshed, unless a person has edited the
  venue (`osm_sync = false`), in which case only `osm_last_seen_at` moves.
- Venues no longer in OSM become `status = 'closed'` with
  `closed_by_import = true`. If they reappear they come back to `active`,
  unless a person rejected them. A venue a person closed stays closed.
  To close one by hand (OSM often lags months behind a closure):
  `update restaurants set status = 'closed', closed_by_import = false where id = '<uuid>';` If the snapshot has under 80% of the venues
  already active, nothing is closed, in case the download was cut short.
- Reviews, photos and lists are never touched.
- Each run is logged in `osm_import_runs` with its stats.

## Launch shortlist

The import ranks venues and marks the top 250 `verification_status =
'shortlisted'` with a `shortlist_rank`. With no reviews yet, the rank measures
how well documented and likely open a place is: Wikidata entry, website,
opening hours, cuisine, phone, address, Latin name, social links, a survey or
`check_date` in the last 2 years, a recent edit (stale objects lose points),
how many tags mappers added, and closeness to the centre. Restaurants weigh
most, fast food least. No first cuisine takes more than 15% of the list.

It is a starting order for a person to check, not a quality rating. Work
through `data/osm/sofia-shortlist.csv` (fill in `verified` and `notes`), then
set `verification_status` to `verified` or `rejected`. Later imports refresh
ranks but never undo a `verified` or `rejected` call.

All imported venues are `active` (searchable) by default, not only the
shortlist. Whether the app should show only verified venues at launch is a
product decision still open, so it is one switch, with no deploy:

```sql
update app_settings set value = 1 where key = 'venues_verified_only';  -- 0 = list everything
```

When on, the venue list, venue page and reviews only see venues with
`verification_status = 'verified'` (SQL function `venue_is_listed`).

## Licence and attribution (ODbL)

OSM data is © OpenStreetMap contributors, under the Open Database Licence 1.0.

- The apps must show "© OpenStreetMap contributors" where venue data appears
  (for example on the venue screen and in About), linking to
  https://www.openstreetmap.org/copyright.
- The `restaurants` table is a derivative database of OSM. If we use it
  publicly we must be able to offer it (the OSM-derived columns) under the
  ODbL on request. Reviews, photos and user data are our own and are not
  covered, because they are kept in separate tables.
- Snapshots in `data/osm/` carry the same licence.
