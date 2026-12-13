// Development seed: a handful of made-up Sofia venues and reviews so the app
// has something to show before the OpenStreetMap import lands.
// Safe to re-run; refuses to run in production.
import { loadConfig } from './config.js';
import { createPool, withTransaction } from './db.js';
import { runMigrations } from './migrate.js';

const cfg = loadConfig();
if (cfg.NODE_ENV === 'production') throw new Error('seed-dev must not run in production');

const venues = [
  { name: 'Демо Механа „При Баба“', latin: 'Demo Mehana Pri Baba', lat: 42.6935, lng: 23.3245, price: 2, cuisines: ['bulgarian', 'grill'], address: 'ул. Примерна 1, София' },
  { name: 'Демо Бистро Витоша', latin: 'Demo Bistro Vitosha', lat: 42.6901, lng: 23.3186, price: 3, cuisines: ['mediterranean'], address: 'бул. Витоша 100, София' },
  { name: 'Демо Суши Ко', latin: 'Demo Sushi Ko', lat: 42.6969, lng: 23.3302, price: 3, cuisines: ['japanese', 'asian'], address: 'ул. Шишман 10, София' },
  { name: 'Демо Пицария Наполи', latin: 'Demo Pizzeria Napoli', lat: 42.6987, lng: 23.3149, price: 2, cuisines: ['italian', 'pizza'], address: 'ул. Граф Игнатиев 5, София' },
  { name: 'Демо Щастливото кафе', latin: null, lat: 42.6952, lng: 23.3367, price: 1, cuisines: ['cafe', 'dessert'], address: 'ул. Оборище 20, София' },
  { name: 'Демо Таверна Гърция', latin: 'Demo Taverna Gartsia', lat: 42.6843, lng: 23.3211, price: 2, cuisines: ['greek', 'seafood'], address: 'ул. Сребърна 3, София' },
];

const reviewers = [
  { email: 'demo.reviewer1@example.com', name: 'Мария' },
  { email: 'demo.reviewer2@example.com', name: 'Georgi' },
  { email: 'demo.reviewer3@example.com', name: 'Елена' },
  { email: 'demo.reviewer4@example.com', name: 'Ivan' },
  { email: 'demo.reviewer5@example.com', name: 'Петя' },
];

const db = createPool(cfg.DATABASE_URL);
await runMigrations(db);
await withTransaction(db, async (tx) => {
  const city = (await tx.query<{ id: number }>(`select id from cities where slug = 'sofia'`)).rows[0]!;
  const profileIds: string[] = [];
  for (const r of reviewers) {
    const { rows } = await tx.query<{ id: string }>(
      `insert into profiles (email, display_name) values ($1, $2)
       on conflict (email) do update set display_name = excluded.display_name returning id`,
      [r.email, r.name],
    );
    profileIds.push(rows[0]!.id);
  }
  for (const [i, v] of venues.entries()) {
    const { rows } = await tx.query<{ id: string }>(
      `insert into restaurants (city_id, name, name_latin, address, price_level, location, osm_type, osm_id)
       values ($1, $2, $3, $4, $5, st_makepoint($6, $7)::geography, 'node', $8)
       on conflict (osm_type, osm_id) do update set name = excluded.name returning id`,
      [city.id, v.name, v.latin, v.address, v.price, v.lng, v.lat, -1000 - i], // negative ids = not real OSM
    );
    const venueId = rows[0]!.id;
    await tx.query(
      `insert into restaurant_cuisines (restaurant_id, cuisine_id)
       select $1, id from cuisines where slug = any($2) on conflict do nothing`,
      [venueId, v.cuisines],
    );
    for (const [j, profileId] of profileIds.entries()) {
      // Not everyone reviews everything; the last venue stays below the
      // minimum review count, so the app can show "too few reviews".
      if ((i + j) % 3 === 2 || (i === venues.length - 1 && j > 1)) continue;
      await tx.query(
        `insert into reviews (restaurant_id, profile_id, rating, body, visited_on)
         values ($1, $2, $3, $4, current_date - $5::int) on conflict do nothing`,
        [venueId, profileId, 3 + ((i + j) % 3), 'Демо ревю. Demo review.', 7 * (j + 1)],
      );
    }
  }
});
console.log(`seeded ${venues.length} demo venues and ${reviewers.length} demo reviewers`);
await db.end();
