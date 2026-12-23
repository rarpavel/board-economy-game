import { defineConfig, devices } from '@playwright/test';
import db from './playwright.db.config.ts';

/**
 * Smoke (#57): a whole match end to end, too slow for every PR. Run: `pnpm --filter @rollisle/client e2e:smoke`.
 * Tech-lead re-audit r2 M2: it spread the e2e config, whose projects carry their own `testDir: 'e2e'`, so it found no
 * test at all. Now one chromium project on e2e-smoke/, against the Postgres server of the e2e-db config (the hub's
 * account requests answer there, so «no console errors» holds as for a real player); needs DATABASE_URL.
 */
export default defineConfig({
  ...db,
  testDir: 'e2e-smoke',
  testMatch: '**/*.smoke.ts',
  // A 15-minute match clock runs no faster than real time, plus the last round and results.
  timeout: 45 * 60_000,
  retries: 0,
  // As the e2e suite: a CI runner draws the board slowly.
  expect: { timeout: 10_000 },
  updateSnapshots: 'none',
  // The loop reads attributes of buttons that may go the next instant: none may wait out the whole test.
  use: { ...db.use, actionTimeout: 15_000 },
  projects: [{ name: 'chromium', testDir: 'e2e-smoke', use: { ...devices['Desktop Chrome'] } }],
});
