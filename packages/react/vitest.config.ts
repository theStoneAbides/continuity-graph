import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Test against core's source, not its build output.
    alias: { 'continuity-graph': fileURLToPath(new URL('../core/src/index.ts', import.meta.url)) },
  },
  esbuild: { jsx: 'automatic' },
  test: { environment: 'jsdom' },
});
