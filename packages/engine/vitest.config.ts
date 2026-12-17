import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Deterministic fast-check seed (fuzz/fc-seed.setup.ts).
    setupFiles: ['./fuzz/fc-seed.setup.ts'],
    // Exhaustive conformance tests (projection of every viewer at every journal step) take ~3 s locally and
    // went over the 5 s default on a loaded CI runner; 30 s still shows a real hang.
    testTimeout: 30_000,
  },
});
