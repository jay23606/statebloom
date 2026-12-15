import { defineConfig } from 'vite';

// The runnable "clone and `pnpm dev`" entry for the kernel-in-React demo. Vite serves
// index.html -> src/main.tsx; esbuild handles the TSX. Tests run under Vitest (vitest.config.ts),
// not here.
export default defineConfig({});
