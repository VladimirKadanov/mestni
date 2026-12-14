import type { Readable } from 'node:stream';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';

export interface StoredObject {
  body: Readable | Buffer;
  contentLength?: number;
}

/** Object storage for review photos. The bucket is private; the API serves the files. */
export interface ObjectStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /** null when the object does not exist. */
  get(key: string): Promise<StoredObject | null>;
  /** Deleting a missing object is not an error. */
  delete(key: string): Promise<void>;
}

/** S3 client for photo storage, or null if not configured. */
export function createS3(cfg: Config): S3Client | null {
  if (!cfg.S3_ENDPOINT || !cfg.S3_ACCESS_KEY || !cfg.S3_SECRET_KEY) return null;
  return new S3Client({
    endpoint: cfg.S3_ENDPOINT,
    region: cfg.S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: cfg.S3_ACCESS_KEY, secretAccessKey: cfg.S3_SECRET_KEY },
    // Only send/check checksums when an operation requires them: S3-compatible
    // servers (SeaweedFS) don't all support the SDK's newer default checksums.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

export class S3Storage implements ObjectStorage {
  constructor(
    private readonly s3: S3Client,
    private readonly bucket: string,
  ) {}

  async put(key: string, body: Buffer, contentType: string) {
    await this.s3.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  async get(key: string): Promise<StoredObject | null> {
    try {
      const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!res.Body) return null;
      return { body: res.Body as Readable, contentLength: res.ContentLength };
    } catch (err) {
      if (err instanceof NoSuchKey) return null;
      if (err instanceof S3ServiceException && err.$metadata.httpStatusCode === 404) return null;
      throw err;
    }
  }

  async delete(key: string) {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

/** In-process storage for tests and local runs without S3. */
export class MemoryStorage implements ObjectStorage {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();

  async put(key: string, body: Buffer, contentType: string) {
    this.objects.set(key, { body, contentType });
  }

  async get(key: string): Promise<StoredObject | null> {
    const obj = this.objects.get(key);
    return obj ? { body: obj.body, contentLength: obj.body.length } : null;
  }

  async delete(key: string) {
    this.objects.delete(key);
  }
}

/** The configured photo storage, or null when S3 is not configured. */
export function createStorage(cfg: Config): ObjectStorage | null {
  const s3 = createS3(cfg);
  return s3 ? new S3Storage(s3, cfg.S3_BUCKET) : null;
}

/** Creates the photo bucket on first start. Failure is logged, not fatal. */
export async function ensureBucket(cfg: Config, log: FastifyBaseLogger): Promise<void> {
  const s3 = createS3(cfg);
  if (!s3) {
    log.warn('S3 storage is not configured: photo uploads are disabled');
    return;
  }
  try {
    await s3.send(new HeadBucketCommand({ Bucket: cfg.S3_BUCKET }));
  } catch {
    try {
      await s3.send(new CreateBucketCommand({ Bucket: cfg.S3_BUCKET }));
      log.info({ bucket: cfg.S3_BUCKET }, 'created storage bucket');
    } catch (err) {
      log.warn({ err, bucket: cfg.S3_BUCKET }, 'storage bucket not available');
    }
  }
}
