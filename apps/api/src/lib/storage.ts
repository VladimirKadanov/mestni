import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';

/** S3 client for photo storage (used from stage 2), or null if not configured. */
export function createS3(cfg: Config): S3Client | null {
  if (!cfg.S3_ENDPOINT || !cfg.S3_ACCESS_KEY || !cfg.S3_SECRET_KEY) return null;
  return new S3Client({
    endpoint: cfg.S3_ENDPOINT,
    region: cfg.S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: cfg.S3_ACCESS_KEY, secretAccessKey: cfg.S3_SECRET_KEY },
  });
}

/** Creates the photo bucket on first start. Failure is logged, not fatal, in stage 1. */
export async function ensureBucket(cfg: Config, log: FastifyBaseLogger): Promise<void> {
  const s3 = createS3(cfg);
  if (!s3) return;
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
