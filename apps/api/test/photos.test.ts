import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  expectContract,
  insertVenue,
  multipartFile,
  setup,
  signIn,
  teardown,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
let venueId: string;
let alice: string;
let bob: string;
let aliceReview: string;
let bobReview: string;

const MAX_BYTES = 200 * 1024;

beforeAll(async () => {
  // A small upload limit keeps the oversized-file test fast.
  ctx = await setup({ env: { PHOTO_MAX_BYTES: String(MAX_BYTES) } });
  venueId = await insertVenue(ctx.db, { name: 'Снимки' });
  alice = await signIn(ctx, 'alice@example.com', 'Alice');
  bob = await signIn(ctx, 'bob@example.com', 'Bob');
  const review = (token: string) =>
    ctx.app.inject({
      method: 'POST',
      url: `/v1/venues/${venueId}/reviews`,
      headers: bearer(token),
      payload: { rating: 4, visitedOn: '2026-12-01' },
    });
  aliceReview = (await review(alice)).json().id;
  bobReview = (await review(bob)).json().id;
});
afterAll(() => teardown(ctx));

/** A 64 x 32 JPEG that says "rotate 90°" and carries a camera make and GPS position. */
async function jpegWithGps(): Promise<Buffer> {
  return sharp({ create: { width: 64, height: 32, channels: 3, background: '#c03020' } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD0: { Make: 'TestCam' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '42/1 41/1 3/1', GPSLongitudeRef: 'E', GPSLongitude: '23/1 19/1 0/1' },
    })
    .toBuffer();
}

/** Tags of the first IFD of an EXIF block (the GPS IFD hangs off tag 0x8825 there). */
function ifd0Tags(exif: Buffer): number[] {
  const tiff = exif.toString('latin1', 0, 4) === 'Exif' ? exif.subarray(6) : exif;
  const le = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const ifd = u32(4);
  return Array.from({ length: u16(ifd) }, (_, i) => u16(ifd + 2 + i * 12));
}

const upload = (token: string | null, reviewId: string, data: Buffer, opts?: Parameters<typeof multipartFile>[1]) => {
  const { payload, headers } = multipartFile(data, opts);
  return ctx.app.inject({
    method: 'POST',
    url: `/v1/reviews/${reviewId}/photos`,
    headers: { ...headers, ...(token ? bearer(token) : {}) },
    payload,
  });
};

const getImage = (url: string) => ctx.app.inject({ method: 'GET', url });

describe('photo upload', () => {
  let photo: { id: string; width: number; height: number; urls: { large: string; thumb: string } };

  it('stores an upright JPEG with all metadata, GPS included, removed', async () => {
    const input = await jpegWithGps();
    const before = await sharp(input).metadata();
    expect(ifd0Tags(before.exif!)).toContain(0x8825); // the test image really has GPS

    const res = await upload(alice, aliceReview, input);
    expectContract(res, 'POST', '/v1/reviews/{reviewId}/photos', 201);
    photo = res.json();
    // Rotated by the EXIF orientation: 64 x 32 becomes 32 x 64.
    expect(photo).toMatchObject({ width: 32, height: 64 });
    expect(photo.urls).toEqual({ large: `/v1/photos/${photo.id}/large`, thumb: `/v1/photos/${photo.id}/thumb` });

    for (const url of [photo.urls.large, photo.urls.thumb]) {
      const img = await getImage(url);
      expect(img.statusCode).toBe(200);
      expect(img.headers['content-type']).toBe('image/jpeg');
      expect(img.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      const meta = await sharp(img.rawPayload).metadata();
      expect(meta.format).toBe('jpeg');
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.icc).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
      expect(img.rawPayload.includes(Buffer.from('TestCam'))).toBe(false);
      expect(img.rawPayload.includes(Buffer.from('GPS'))).toBe(false);
    }
  });

  it('makes a 2048 px large and a 480 px thumb, without enlarging small images', async () => {
    const big = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#2050c0' } })
      .png()
      .toBuffer();
    // Content decides the type, not the declared one.
    const res = await upload(alice, aliceReview, big, { filename: 'x.gif', contentType: 'image/gif' });
    expectContract(res, 'POST', '/v1/reviews/{reviewId}/photos', 201);
    expect(res.json()).toMatchObject({ width: 2048, height: 1024 });
    const thumb = await sharp((await getImage(res.json().urls.thumb)).rawPayload).metadata();
    expect([thumb.width, thumb.height]).toEqual([480, 240]);

    const webp = await sharp({ create: { width: 100, height: 80, channels: 4, background: '#0000' } }).webp().toBuffer();
    const small = await upload(alice, aliceReview, webp, { filename: 'a.webp', contentType: 'image/webp' });
    expectContract(small, 'POST', '/v1/reviews/{reviewId}/photos', 201);
    expect(small.json()).toMatchObject({ width: 100, height: 80 });
  });

  it('refuses other types, undecodable images, oversized files and pixel bombs', async () => {
    const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
    const asGif = await upload(alice, aliceReview, gif, { contentType: 'image/jpeg' });
    expectContract(asGif, 'POST', '/v1/reviews/{reviewId}/photos', 415);
    expect(asGif.json().error.code).toBe('unsupported_image_type');

    const text = await upload(alice, aliceReview, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
    expect(text.json().error.code).toBe('unsupported_image_type');

    // JPEG magic bytes, then garbage.
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
    const bad = await upload(alice, aliceReview, broken);
    expectContract(bad, 'POST', '/v1/reviews/{reviewId}/photos', 422);
    expect(bad.json().error.code).toBe('invalid_image');

    const huge = await upload(alice, aliceReview, Buffer.alloc(MAX_BYTES + 1, 0xff));
    expectContract(huge, 'POST', '/v1/reviews/{reviewId}/photos', 413);
    expect(huge.json().error.code).toBe('photo_too_large');

    // 8000 x 8000 = 64 MP of one colour compresses to a few kB.
    const bomb = await sharp({ create: { width: 8000, height: 8000, channels: 3, background: '#fff' } })
      .png({ compressionLevel: 9 })
      .toBuffer();
    expect(bomb.length).toBeLessThan(MAX_BYTES);
    const bombRes = await upload(alice, aliceReview, bomb);
    expectContract(bombRes, 'POST', '/v1/reviews/{reviewId}/photos', 422);
    expect(bombRes.json().error.code).toBe('image_too_large');
  });

  it('needs the file in the "file" field, as multipart', async () => {
    const jpeg = await jpegWithGps();
    const wrongField = await upload(alice, aliceReview, jpeg, { field: 'image' });
    expectContract(wrongField, 'POST', '/v1/reviews/{reviewId}/photos', 400);
    const json = await ctx.app.inject({
      method: 'POST',
      url: `/v1/reviews/${aliceReview}/photos`,
      headers: bearer(alice),
      payload: { file: 'x' },
    });
    expectContract(json, 'POST', '/v1/reviews/{reviewId}/photos', 400);
  });

  it("only the review's author can upload", async () => {
    const jpeg = await jpegWithGps();
    expectContract(await upload(null, aliceReview, jpeg), 'POST', '/v1/reviews/{reviewId}/photos', 401);
    expectContract(await upload(bob, aliceReview, jpeg), 'POST', '/v1/reviews/{reviewId}/photos', 403);
    expectContract(
      await upload(alice, '00000000-0000-4000-8000-000000000000', jpeg),
      'POST',
      '/v1/reviews/{reviewId}/photos',
      404,
    );
  });

  it('caps photos per review (app setting)', async () => {
    await ctx.db.query(`update app_settings set value = 4 where key = 'max_photos_per_review'`);
    try {
      const jpeg = await jpegWithGps();
      expectContract(await upload(alice, aliceReview, jpeg), 'POST', '/v1/reviews/{reviewId}/photos', 201);
      const over = await upload(alice, aliceReview, jpeg);
      expectContract(over, 'POST', '/v1/reviews/{reviewId}/photos', 422);
      expect(over.json().error.code).toBe('photo_limit_reached');
    } finally {
      await ctx.db.query(`update app_settings set value = 6 where key = 'max_photos_per_review'`);
    }
  });

  it('shows photos on reviews, on the venue and in its photo list', async () => {
    const reviews = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}/reviews` });
    expectContract(reviews, 'GET', '/v1/venues/{venueId}/reviews', 200);
    const mine = reviews.json().items.find((r: { id: string }) => r.id === aliceReview);
    expect(mine.photos).toHaveLength(4);
    expect(mine.photos[0].id).toBe(photo.id); // upload order

    const me = await ctx.app.inject({ method: 'GET', url: '/v1/me/reviews', headers: bearer(alice) });
    expectContract(me, 'GET', '/v1/me/reviews', 200);
    expect(me.json().items[0].photos).toHaveLength(4);

    const venue = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}`, headers: bearer(alice) });
    expectContract(venue, 'GET', '/v1/venues/{venueId}', 200);
    expect(venue.json().photoCount).toBe(4);
    expect(venue.json().myReview.photos).toHaveLength(4);
    const newest = mine.photos.at(-1);
    expect(venue.json().coverPhoto).toEqual(newest);

    const list = await ctx.app.inject({ method: 'GET', url: '/v1/venues?q=snimki' });
    expectContract(list, 'GET', '/v1/venues', 200);
    expect(list.json().items[0].coverPhoto).toEqual(newest);

    const page1 = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}/photos?limit=3` });
    expectContract(page1, 'GET', '/v1/venues/{venueId}/photos', 200);
    expect(page1.json().items[0]).toMatchObject({ id: newest.id, reviewId: aliceReview, author: { displayName: 'Alice' } });
    const page2 = await ctx.app.inject({
      method: 'GET',
      url: `/v1/venues/${venueId}/photos?limit=3&cursor=${page1.json().nextCursor}`,
    });
    expect(page2.json().items).toHaveLength(1);
    expect(page2.json().items[0].id).toBe(photo.id);
    expect(page2.json().nextCursor).toBeNull();
  });

  it('hides photos of reviews that are not published', async () => {
    const res = await upload(bob, bobReview, await jpegWithGps());
    const bobPhoto = res.json();
    expect((await getImage(bobPhoto.urls.thumb)).statusCode).toBe(200);

    await ctx.db.query(`update reviews set status = 'hidden' where id = $1`, [bobReview]);
    try {
      const hidden = await getImage(bobPhoto.urls.large);
      expectContract(hidden, 'GET', '/v1/photos/{photoId}/{variant}', 404);
      const photos = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}/photos?limit=50` });
      expect(photos.json().items.map((p: { id: string }) => p.id)).not.toContain(bobPhoto.id);
      const venue = await ctx.app.inject({ method: 'GET', url: `/v1/venues/${venueId}` });
      expect(venue.json().photoCount).toBe(4);
    } finally {
      await ctx.db.query(`update reviews set status = 'published' where id = $1`, [bobReview]);
    }
  });

  it('serves only known photos and variants', async () => {
    expectContract(
      await getImage('/v1/photos/00000000-0000-4000-8000-000000000000/large'),
      'GET',
      '/v1/photos/{photoId}/{variant}',
      404,
    );
    expectContract(await getImage(`/v1/photos/${photo.id}/original`), 'GET', '/v1/photos/{photoId}/{variant}', 400);
  });

  it('only the author deletes a photo; its files go too', async () => {
    const keysBefore = ctx.storage!.objects.size;
    const byBob = await ctx.app.inject({ method: 'DELETE', url: `/v1/photos/${photo.id}`, headers: bearer(bob) });
    expectContract(byBob, 'DELETE', '/v1/photos/{photoId}', 403);
    const anon = await ctx.app.inject({ method: 'DELETE', url: `/v1/photos/${photo.id}` });
    expectContract(anon, 'DELETE', '/v1/photos/{photoId}', 401);

    const del = await ctx.app.inject({ method: 'DELETE', url: `/v1/photos/${photo.id}`, headers: bearer(alice) });
    expectContract(del, 'DELETE', '/v1/photos/{photoId}', 204);
    expect(ctx.storage!.objects.size).toBe(keysBefore - 2);
    expect((await getImage(photo.urls.large)).statusCode).toBe(404);
    const again = await ctx.app.inject({ method: 'DELETE', url: `/v1/photos/${photo.id}`, headers: bearer(alice) });
    expectContract(again, 'DELETE', '/v1/photos/{photoId}', 404);
  });

  it('deleting a review deletes its stored photos', async () => {
    const keys = [...ctx.storage!.objects.keys()].filter((k) => k.includes(aliceReview));
    expect(keys.length).toBe(6); // 3 photos left x 2 variants
    const del = await ctx.app.inject({ method: 'DELETE', url: `/v1/reviews/${aliceReview}`, headers: bearer(alice) });
    expect(del.statusCode).toBe(204);
    expect([...ctx.storage!.objects.keys()].filter((k) => k.includes(aliceReview))).toEqual([]);
  });

  it('deleting the account deletes its stored photos', async () => {
    expect([...ctx.storage!.objects.keys()].some((k) => k.includes(bobReview))).toBe(true);
    const del = await ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(bob) });
    expect(del.statusCode).toBe(204);
    expect([...ctx.storage!.objects.keys()].filter((k) => k.includes(bobReview))).toEqual([]);
    const { rows } = await ctx.db.query(`select count(*)::int as n from review_photos`);
    expect(rows[0].n).toBe(0);
  });
});

describe('without photo storage', () => {
  let bare: TestContext;
  beforeAll(async () => {
    await teardown(ctx);
    bare = await setup({ storage: null, env: { PUBLIC_BASE_URL: 'https://api.example.com/' } });
    ctx = bare;
  });

  it('uploads answer 503, the rest keeps working', async () => {
    const id = await insertVenue(bare.db, { name: 'Без снимки' });
    const token = await signIn(bare, 'carol@example.com', 'Carol');
    const review = await bare.app.inject({
      method: 'POST',
      url: `/v1/venues/${id}/reviews`,
      headers: bearer(token),
      payload: { rating: 5, visitedOn: '2026-12-01' },
    });
    expectContract(review, 'POST', '/v1/venues/{venueId}/reviews', 201);
    expect(review.json().photos).toEqual([]);
    const res = await upload(token, review.json().id, await jpegWithGps());
    expectContract(res, 'POST', '/v1/reviews/{reviewId}/photos', 503);
    expect(res.json().error.code).toBe('photo_storage_unavailable');
    const venue = await bare.app.inject({ method: 'GET', url: `/v1/venues/${id}` });
    expect(venue.json()).toMatchObject({ coverPhoto: null, photoCount: 0 });
  });

  it('builds absolute photo URLs from PUBLIC_BASE_URL', async () => {
    const { photoUrlBuilder } = await import('../src/lib/serialize.js');
    expect(photoUrlBuilder('https://api.example.com')('abc')).toEqual({
      large: 'https://api.example.com/v1/photos/abc/large',
      thumb: 'https://api.example.com/v1/photos/abc/thumb',
    });
    const { loadConfig } = await import('../src/config.js');
    const cfg = loadConfig({ DATABASE_URL: 'x', AUTH_CODE_SECRET: 'a-long-enough-secret', PUBLIC_BASE_URL: 'https://api.example.com/' });
    expect(cfg.PUBLIC_BASE_URL).toBe('https://api.example.com');
  });
});
