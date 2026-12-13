// OpenStreetMap venue import.
//
//   pnpm --filter @mestni/api osm:fetch  -- --city sofia
//       Downloads venues from Overpass into data/osm/<city>.overpass.json.
//   pnpm --filter @mestni/api osm:import -- --city sofia [--dry-run]
//       Loads that snapshot into the database (DATABASE_URL) and writes the
//       ranked shortlist and a report next to it.
//
// Options: --file <path>  --overpass-url <url>  --shortlist <n>  --keep-missing
// Data © OpenStreetMap contributors, ODbL 1.0.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { getOsmCity } from './cities.js';
import { loadExistingVenues, type PreparedImport, prepareImport, writeImport } from './import.js';
import { compactSnapshot, DEFAULT_OVERPASS_URL, fetchOverpass, type OverpassResult } from './overpass.js';
import { importReport, shortlistCsv } from './report.js';

const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
export const DATA_DIR = resolve(REPO_ROOT, 'data/osm');

const [command, ...rest] = process.argv.slice(2);
const { values: opts } = parseArgs({
  args: rest.filter((a) => a !== '--'),
  options: {
    city: { type: 'string', default: 'sofia' },
    file: { type: 'string' },
    'overpass-url': { type: 'string', default: DEFAULT_OVERPASS_URL },
    shortlist: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    'keep-missing': { type: 'boolean', default: false },
  },
});

const city = getOsmCity(opts.city!);
const snapshotPath = resolve(opts.file ?? `${DATA_DIR}/${city.slug}.overpass.json`);

if (command === 'fetch') {
  const raw = await fetchOverpass(city, { url: opts['overpass-url'] });
  const snap = compactSnapshot(raw);
  mkdirSync(dirname(snapshotPath), { recursive: true });
  // One element per line: readable diffs between weekly snapshots.
  const body = `{"osm3s":${JSON.stringify(snap.osm3s)},"elements":[\n${snap.elements.map((e) => JSON.stringify(e)).join(',\n')}\n]}\n`;
  writeFileSync(snapshotPath, body);
  console.log(`wrote ${snap.elements.length} elements (OSM data as of ${snap.osm3s?.timestamp_osm_base}) to ${snapshotPath}`);
} else if (command === 'import') {
  const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8')) as OverpassResult;
  const shortlistSize = opts.shortlist ? Number(opts.shortlist) : undefined;
  const outDir = dirname(snapshotPath);
  const writeFiles = (prepared: PreparedImport) => {
    writeFileSync(`${outDir}/${city.slug}-shortlist.csv`, shortlistCsv(prepared.shortlist));
    writeFileSync(`${outDir}/${city.slug}-report.json`, `${JSON.stringify(importReport(prepared), null, 2)}\n`);
    console.log(JSON.stringify(prepared.stats, null, 2));
    console.log(`shortlist: ${prepared.shortlist.length} venues -> ${outDir}/${city.slug}-shortlist.csv`);
  };

  if (opts['dry-run']) {
    writeFiles(prepareImport(snapshot, city, { shortlistSize }));
  } else {
    const { loadConfig } = await import('../config.js');
    const { createPool, withTransaction } = await import('../db.js');
    const { runMigrations } = await import('../migrate.js');
    const cfg = loadConfig({ AUTH_CODE_SECRET: 'unused-by-the-import-script', ...process.env });
    const db = createPool(cfg.DATABASE_URL);
    try {
      await runMigrations(db);
      const result = await withTransaction(db, async (tx) => {
        const existing = await loadExistingVenues(tx, city);
        const prepared = prepareImport(snapshot, city, { shortlistSize, existing });
        writeFiles(prepared);
        return writeImport(tx, prepared, city, { source: snapshotPath.replace(REPO_ROOT, ''), closeMissing: !opts['keep-missing'] });
      });
      console.log(JSON.stringify(result, null, 2));
    } finally {
      await db.end();
    }
  }
} else {
  console.error('usage: cli.ts fetch|import [--city sofia] [--file path] [--dry-run] [--shortlist n] [--keep-missing]');
  process.exit(2);
}
