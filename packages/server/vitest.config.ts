import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Tests that need Postgres run in `test:db` (vitest.db.config.ts, CI job `db`).
    exclude: [...configDefaults.exclude, '**/*.db.test.ts'],
  },
});
