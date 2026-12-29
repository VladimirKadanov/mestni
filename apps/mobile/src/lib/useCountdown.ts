import { useCallback, useEffect, useState } from 'react';
import { secondsUntil } from './format';

/**
 * Whole seconds left, and a way to start again. Counts to a moment, not in
 * ticks: timers stand still while the app is in the background, which is
 * where the person goes to read the email with the code.
 */
export function useCountdown(initialSeconds: number): [left: number, restart: (seconds: number) => void] {
  const [until, setUntil] = useState(() => Date.now() + initialSeconds * 1000);
  const [now, setNow] = useState(() => Date.now());
  const left = secondsUntil(until, now);
  const running = left > 0;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running, until]);

  const restart = useCallback((seconds: number) => {
    setNow(Date.now());
    setUntil(Date.now() + seconds * 1000);
  }, []);
  return [left, restart];
}
