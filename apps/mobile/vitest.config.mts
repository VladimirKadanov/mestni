import { defineConfig } from 'vitest/config';

// Tests cover the plain TypeScript modules (formatting, i18n, API errors, dates).
// They never import react-native, so they run in Node.
export default defineConfig({
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
