import { defineConfig } from 'vitest/config';

/** kill -9 recovery run (#65): spawns the real server against Postgres (DATABASE_URL), one scenario at a time. */
export default defineConfig({
  test: {
    include: ['test/e2e/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 60_000,
  },
});
