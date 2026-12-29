import type { Strings } from '@/i18n/strings';
import { TimeoutError } from './timeout';

/**
 * An API failure with the server's stable `code` (see openapi.yaml Error).
 * Screens switch on `code`, never on the English `message`.
 * `status` 0 means the request never got an answer (offline, DNS, timeout).
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** For `validation_error`: the fields the server refused (`path` is the field name). */
    readonly details: readonly { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** No answer came: the request failed on the way (`network_error`) or took too long (`timeout`). */
  static network(cause?: unknown): ApiError {
    const code = cause instanceof TimeoutError ? 'timeout' : 'network_error';
    return new ApiError(0, code, cause instanceof Error ? cause.message : 'Network request failed');
  }

  /** Build one from an openapi-fetch `error` body and the response. */
  static from(body: unknown, response: { status: number } | undefined): ApiError {
    const status = response?.status ?? 0;
    const e = (body as { error?: { code?: unknown; message?: unknown; details?: unknown } } | undefined)?.error;
    const code = typeof e?.code === 'string' ? e.code : status >= 500 ? 'internal_error' : 'unknown_error';
    const message = typeof e?.message === 'string' ? e.message : `HTTP ${status}`;
    const details = Array.isArray(e?.details)
      ? e.details.filter(
          (d): d is { path: string; message: string } =>
            typeof d?.path === 'string' && typeof d?.message === 'string',
        )
      : [];
    return new ApiError(status, code, message, details);
  }
}

export function errorCode(err: unknown): string | null {
  return err instanceof ApiError ? err.code : null;
}

/** A sentence for the person, for errors a screen doesn't handle itself. */
export function errorMessage(err: unknown, t: Strings): string {
  if (!(err instanceof ApiError)) return t.errors.generic;
  switch (err.code) {
    case 'network_error':
    case 'timeout':
      return t.errors.network;
    case 'rate_limited':
      return t.errors.rateLimited;
    case 'not_found':
      return t.errors.notFound;
    case 'unauthorized':
      return t.errors.unauthorized;
    case 'invalid_code':
      return t.auth.invalidCode;
    case 'code_attempts_exceeded':
      return t.auth.attemptsExceeded;
    case 'review_exists':
      return t.review.exists;
    case 'review_hidden':
      return t.review.hiddenByModeration;
    case 'already_reported':
      return t.report.already;
    case 'cannot_report_own_review':
      return t.report.own;
    case 'list_limit_reached':
      return t.lists.limitReached;
    case 'list_full':
      return t.lists.full;
    case 'default_list_immutable':
      return t.lists.immutable;
    case 'photo_too_large':
      return t.photos.tooLarge;
    case 'unsupported_image_type':
      return t.photos.unsupported;
    case 'invalid_image':
      return t.photos.invalid;
    case 'image_too_large':
      return t.photos.tooManyPixels;
    case 'photo_limit_reached':
      return t.photos.limitReached;
    case 'photo_storage_unavailable':
      return t.photos.storageUnavailable;
    default:
      return t.errors.generic;
  }
}

/** Retry only what might soon succeed on a second try: a failed connection, or a 5xx. After a timeout the person has waited enough. */
export function shouldRetry(failureCount: number, err: unknown): boolean {
  if (failureCount >= 2 || errorCode(err) === 'timeout') return false;
  return !(err instanceof ApiError) || err.status === 0 || err.status >= 500;
}
