/** The last few searches, newest first, kept on the phone only. Plain functions, unit-tested. */
export const MAX_RECENT = 6;

export function addRecent(list: readonly string[], text: string): string[] {
  const q = text.trim().replace(/\s+/g, ' ');
  if (q.length < 2) return [...list];
  const same = (a: string) => a.toLocaleLowerCase('bg') === q.toLocaleLowerCase('bg');
  return [q, ...list.filter((x) => !same(x))].slice(0, MAX_RECENT);
}

export function parseRecent(saved: string | null): string[] {
  try {
    const v: unknown = JSON.parse(saved ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}
