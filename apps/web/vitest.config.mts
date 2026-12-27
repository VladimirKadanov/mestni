import { defineConfig } from 'vitest/config';

const at = (p: string) => new URL(p, import.meta.url).pathname;

// Plain TypeScript modules only (no React), so the tests run in Node.
export default defineConfig({
  resolve: { alias: { '~': at('./src'), '@mestni/ui': at('../../packages/ui'), '@': at('../mobile/src') } },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
