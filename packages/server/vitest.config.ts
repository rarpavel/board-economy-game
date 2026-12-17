import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Tests that need Postgres run in `test:db` (vitest.db.config.ts, CI job `db`);
    // the kill -9 recovery run in `test:kill9` (vitest.kill9.config.ts, CI job `recovery`).
    exclude: [...configDefaults.exclude, '**/*.db.test.ts', 'test/e2e/**'],
  },
});
