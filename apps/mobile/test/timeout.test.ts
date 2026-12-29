import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/i18n/strings';
import { ApiError, errorMessage, shouldRetry } from '@/lib/errors';
import { TimeoutError, withTimeout } from '@/lib/timeout';

describe('withTimeout', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('passes the outcome on', async () => {
    await expect(withTimeout(Promise.resolve(1), 10)).resolves.toBe(1);
    await expect(withTimeout(Promise.reject(new Error('no')), 10)).rejects.toThrow('no');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives up on something that never answers, and cancels it', async () => {
    const cancel = vi.fn();
    const result = expect(withTimeout(new Promise(() => {}), 1000, cancel)).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(1000);
    await result;
    expect(cancel).toHaveBeenCalledOnce();
  });
});

it('a timeout reads like a missing connection and is not tried again by itself', () => {
  const err = ApiError.network(new TimeoutError());
  expect(err.code).toBe('timeout');
  expect(errorMessage(err, strings.en)).toBe(strings.en.errors.network);
  expect(shouldRetry(0, err)).toBe(false);
});
