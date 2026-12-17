import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Deterministic fast-check seed (fuzz/fc-seed.setup.ts).
    setupFiles: ['./fuzz/fc-seed.setup.ts'],
  },
});
