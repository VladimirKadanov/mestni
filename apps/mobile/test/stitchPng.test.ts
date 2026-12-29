// @ts-nocheck: runs in Node only, and the app has no Node types.
import { inflateSync, crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { stitchUri } from '@/lib/stitchPng';

const bytes = (id: string) => Buffer.from(stitchUri(id).split(',')[1]!, 'base64');

describe('stitchUri', () => {
  it('is a valid PNG', () => {
    const b = bytes('47aa7308-5858-46d4-b858-eb6dea165e88');
    expect(b.subarray(1, 4).toString()).toBe('PNG');
    let at = 8;
    const types: string[] = [];
    while (at < b.length) {
      const length = b.readUInt32BE(at);
      const body = b.subarray(at + 4, at + 8 + length);
      types.push(body.subarray(0, 4).toString());
      expect(b.readUInt32BE(at + 8 + length)).toBe(crc32(body));
      // inflate checks the zlib checksum too.
      if (types.at(-1) === 'IDAT') expect(inflateSync(body.subarray(4)).length).toBeGreaterThan(5000);
      at += 12 + length;
    }
    expect(types).toEqual(['IHDR', 'PLTE', 'IDAT', 'IEND']);
  });
  it('is the same for a venue every time, and differs between venues', () => {
    expect(stitchUri('a')).toBe(stitchUri('a'));
    expect(stitchUri('a')).not.toBe(stitchUri('b'));
  });
});
