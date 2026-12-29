import { palette } from '@mestni/ui/src/theme/tokens';
import { SIZE, motif, type Ground } from './stitch';

/**
 * A venue's pattern as a small PNG data URI. One image per row of a list is
 * much cheaper than the hundred views its stitches would take, and needs no
 * SVG library. The PNG is written by hand: four colours, two bits a pixel,
 * not compressed (about 7 KB).
 */

/** Cloth, main thread, accent: as on the website. */
const COLORS: Record<Ground, readonly [string, string, string]> = {
  paprika: [palette.paprika, palette.linen, '#F0B8A6'],
  pine: [palette.pine, palette.linen, '#A9C9BC'],
  sand: [palette.sand, palette.paprika, palette.pine],
  tint: [palette.paprikaTint, palette.paprika, palette.ink],
};

/** Pixels per stitch, of which GAP show the cloth between two stitches. */
const CELL = 10;
const GAP = 2;
const MARGIN = 6;
const PIXELS = SIZE * CELL + GAP + MARGIN * 2;

const cache = new Map<string, string>();
/** Enough for any screen; the oldest go first. */
const CACHE_SIZE = 200;

export function stitchUri(venueId: string): string {
  const known = cache.get(venueId);
  if (known) return known;
  const uri = `data:image/png;base64,${base64(png(venueId))}`;
  if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
  cache.set(venueId, uri);
  return uri;
}

function png(venueId: string): Uint8Array {
  const { ground, cells } = motif(venueId);
  // Rows of 2-bit palette indexes, each after a "no filter" byte.
  const stride = Math.ceil(PIXELS / 4) + 1;
  const raw = new Uint8Array(stride * PIXELS);
  for (let y = 0; y < PIXELS; y++) {
    const row = cellAt(y);
    if (row < 0) continue;
    for (let x = 0; x < PIXELS; x++) {
      const col = cellAt(x);
      const c = col < 0 ? 0 : cells[row]![col]!;
      if (c) raw[y * stride + 1 + (x >> 2)]! |= c << (6 - 2 * (x & 3));
    }
  }

  const header = [...u32(PIXELS), ...u32(PIXELS), 2, 3, 0, 0, 0];
  const colors = COLORS[ground].flatMap((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  // zlib with one stored block: header, final block, its length and complement, data, checksum.
  const n = raw.length;
  const data = new Uint8Array(n + 11);
  data.set([0x78, 0x01, 1, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255]);
  data.set(raw, 7);
  data.set(u32(adler32(raw)), n + 7);

  const parts = [
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk('IHDR', header),
    chunk('PLTE', colors),
    chunk('IDAT', data),
    chunk('IEND', []),
  ];
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The stitch a pixel belongs to along one axis, or -1 between stitches. */
function cellAt(pixel: number): number {
  const p = pixel - MARGIN - GAP;
  if (p < 0 || p % CELL >= CELL - GAP) return -1;
  const cell = Math.floor(p / CELL);
  return cell < SIZE ? cell : -1;
}

function u32(n: number): number[] {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}

function chunk(type: string, data: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  out.set(u32(data.length));
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  out.set(u32(crc32(out.subarray(4, data.length + 8))), data.length + 8);
  return out;
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const v of bytes) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[n >> 18]! + B64[(n >> 12) & 63]!;
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63]! : '=';
    out += i + 2 < bytes.length ? B64[n & 63]! : '=';
  }
  return out;
}
