// OSM `cuisine=*` values -> our cuisine slugs (the `cuisines` table).
// OSM allows several values separated by ";". One OSM value can map to more
// than one of ours (sushi is Japanese and Asian). Values not listed here are
// counted in the import report so the table can grow.

import type { VenueType } from './venue-types.js';

const MAP: Record<string, string[]> = {
  // Bulgarian and neighbours
  bulgarian: ['bulgarian'],
  regional: ['bulgarian'],
  local: ['bulgarian'],
  mehana: ['bulgarian'],
  banitsa: ['bakery', 'bulgarian'],
  mekitsa: ['bulgarian'],
  traditional: ['bulgarian'],
  balkan: ['balkan'],
  serbian: ['balkan'],
  macedonian: ['balkan'],
  bosnian: ['balkan'],
  romanian: ['balkan'],
  albanian: ['balkan'],
  // Mediterranean
  mediterranean: ['mediterranean'],
  spanish: ['mediterranean'],
  tapas: ['mediterranean'],
  portuguese: ['mediterranean'],
  greek: ['greek'],
  gyros: ['greek'],
  souvlaki: ['greek'],
  turkish: ['turkish'],
  kebab: ['turkish'],
  doner: ['turkish'],
  kebap: ['turkish'],
  baklava: ['turkish', 'dessert'],
  döner: ['turkish'],
  italian: ['italian'],
  pasta: ['italian'],
  italian_pizza: ['italian', 'pizza'],
  pizza: ['pizza'],
  // Asian
  asian: ['asian'],
  thai: ['asian'],
  vietnamese: ['asian'],
  korean: ['asian'],
  indonesian: ['asian'],
  filipino: ['asian'],
  pan_asian: ['asian'],
  noodle: ['asian'],
  noodles: ['asian'],
  poke: ['asian'],
  japanese: ['japanese', 'asian'],
  sushi: ['japanese', 'asian'],
  ramen: ['japanese', 'asian'],
  chinese: ['chinese', 'asian'],
  dim_sum: ['chinese', 'asian'],
  indian: ['indian'],
  nepalese: ['indian'],
  pakistani: ['indian'],
  // Middle East
  middle_eastern: ['middle_eastern'],
  lebanese: ['middle_eastern'],
  arab: ['middle_eastern'],
  syrian: ['middle_eastern'],
  persian: ['middle_eastern'],
  iranian: ['middle_eastern'],
  israeli: ['middle_eastern'],
  armenian: ['middle_eastern'],
  georgian: ['middle_eastern'],
  falafel: ['middle_eastern'],
  shawarma: ['middle_eastern'],
  hummus: ['middle_eastern'],
  // Formats
  burger: ['burger'],
  hot_dog: ['burger'],
  american: ['burger', 'international'],
  grill: ['grill'],
  barbecue: ['grill'],
  bbq: ['grill'],
  bar_and_grill: ['grill'],
  steak_house: ['grill'],
  meat: ['grill'],
  chicken: ['grill'],
  seafood: ['seafood'],
  fish: ['seafood'],
  fish_and_chips: ['seafood'],
  vegetarian: ['vegetarian'],
  vegan: ['vegetarian'],
  salad: ['vegetarian'],
  salads: ['vegetarian'],
  bakery: ['bakery'],
  bread: ['bakery'],
  pastry: ['dessert'],
  coffee_shop: ['cafe'],
  coffee: ['cafe'],
  cafe: ['cafe'],
  bubble_tea: ['cafe'],
  juice: ['cafe'],
  fresh_juice: ['cafe'],
  tea: ['cafe'],
  breakfast: ['cafe'],
  brunch: ['cafe'],
  cake: ['dessert'],
  dessert: ['dessert'],
  ice_cream: ['dessert'],
  frozen_yogurt: ['dessert'],
  crepe: ['dessert'],
  pancake: ['dessert'],
  waffle: ['dessert'],
  donut: ['dessert'],
  chocolate: ['dessert'],
  // Everything else from far away
  international: ['international'],
  european: ['international'],
  french: ['international'],
  german: ['international'],
  czech: ['international'],
  russian: ['international'],
  ukrainian: ['international'],
  mexican: ['international'],
  tex_mex: ['international'],
  latin_american: ['international'],
  brazilian: ['international'],
  argentinian: ['international'],
  peruvian: ['international'],
  ethiopian: ['international'],
  african: ['international'],
  fusion: ['international'],
  bavarian: ['international'],
  dutch: ['international'],
  moroccan: ['international'],
  caribbean: ['international'],
  uzbek: ['middle_eastern'],
  afghan: ['middle_eastern'],
};

/** What a venue type implies when OSM says nothing about cuisine. */
const TYPE_DEFAULTS: Partial<Record<VenueType, string[]>> = {
  cafe: ['cafe'],
  ice_cream: ['dessert'],
  bakery: ['bakery'],
  pastry: ['dessert'],
};

export interface CuisineResult {
  slugs: string[];
  unmapped: string[];
}

export function mapCuisines(tags: Record<string, string>, type: VenueType): CuisineResult {
  const slugs = new Set<string>();
  const unmapped: string[] = [];
  const values = (tags.cuisine ?? '')
    .split(/[;,]/)
    .map((v) => v.trim().toLowerCase().replace(/\s+/g, '_'))
    .filter(Boolean);
  for (const v of values) {
    const hit = MAP[v];
    if (hit) hit.forEach((s) => slugs.add(s));
    else unmapped.push(v);
  }
  // diet:vegan=only / diet:vegetarian=only means the whole menu is meat-free.
  if (tags['diet:vegan'] === 'only' || tags['diet:vegetarian'] === 'only') slugs.add('vegetarian');
  for (const s of TYPE_DEFAULTS[type] ?? []) slugs.add(s);
  return { slugs: [...slugs].sort(), unmapped };
}
