import { defineConfig } from 'vitest/config';

/** Tests against a real Postgres (DATABASE_URL); one file at a time, they share the database. */
export default defineConfig({
  test: {
    include: ['src/**/*.db.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
