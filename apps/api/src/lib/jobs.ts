// Periodic background jobs inside the API process.

import type { FastifyBaseLogger } from 'fastify';

export interface JobOptions {
  /** Used in log lines. */
  name: string;
  /** Time between the end of one run and the start of the next. */
  everyMs: number;
  /** Delay before the first run (default: everyMs). */
  firstRunAfterMs?: number;
  run: () => Promise<unknown>;
  log: Pick<FastifyBaseLogger, 'error'>;
}

/**
 * Runs `run` every `everyMs`. The next run is scheduled only after the
 * current one finishes, so runs never overlap. Errors are logged, never
 * thrown. Returns a function that stops the job (a run in progress finishes).
 * The timer doesn't keep the process alive.
 */
export function startJob({ name, everyMs, firstRunAfterMs, run, log }: JobOptions): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const schedule = (ms: number) => {
    if (stopped) return;
    timer = setTimeout(() => void tick(), ms);
    timer.unref();
  };

  const tick = async () => {
    try {
      await run();
    } catch (err) {
      log.error({ err, job: name }, 'background job failed');
    }
    schedule(everyMs);
  };

  schedule(firstRunAfterMs ?? everyMs);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
