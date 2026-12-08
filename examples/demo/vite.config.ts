import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const src = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [react()],
  // Use the packages' source so edits show up without rebuilding them.
  resolve: {
    alias: [
      { find: /^continuity-graph-react$/, replacement: src('../../packages/react/src/index.ts') },
      { find: /^continuity-graph$/, replacement: src('../../packages/core/src/index.ts') },
    ],
  },
});
