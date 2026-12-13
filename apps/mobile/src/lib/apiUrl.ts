/**
 * Where the API lives.
 *
 * 1. `EXPO_PUBLIC_API_URL` when set (staging, production builds).
 * 2. In development, port 3000 on the computer running `expo start`, taken
 *    from Metro's host (`hostUri`, e.g. "192.168.1.20:8081"). That works on a
 *    phone on the same Wi-Fi, the iOS simulator and the Android emulator.
 * 3. Otherwise localhost:3000.
 */
export function resolveApiUrl(envUrl: string | undefined, hostUri: string | null | undefined): string {
  if (envUrl && envUrl.trim()) return envUrl.trim().replace(/\/+$/, '');
  const host = hostUri?.split(':')[0];
  if (host) return `http://${host}:3000`;
  return 'http://localhost:3000';
}
