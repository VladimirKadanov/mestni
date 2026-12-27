export interface Start {
  lat: number;
  lng: number;
  zoom: number;
}

/** Where the map opens: the address's `lat`, `lng` and `zoom` when they make sense, else the city. */
export function mapStart(lat: string | undefined, lng: string | undefined, zoom: string | undefined, city: { lat: number; lng: number }): Start {
  const y = Number(lat ?? NaN);
  const x = Number(lng ?? NaN);
  if (!(Math.abs(y) <= 85 && Math.abs(x) <= 180)) return { ...city, zoom: 13 };
  const z = Number(zoom ?? NaN);
  return { lat: y, lng: x, zoom: z >= 5 && z <= 19 ? z : 15 };
}

/** `west,south,east,north` for the API, or null when it is wider than the API takes (10 degrees). */
export function bboxParam(b: { west: number; south: number; east: number; north: number }): string | null {
  const box = [Math.max(-180, b.west), Math.max(-90, b.south), Math.min(180, b.east), Math.min(90, b.north)] as const;
  const wide = box[2] - box[0];
  const tall = box[3] - box[1];
  if (!(wide > 0 && tall > 0) || wide > 10 || tall > 10) return null;
  return box.map((n) => n.toFixed(5)).join(',');
}
