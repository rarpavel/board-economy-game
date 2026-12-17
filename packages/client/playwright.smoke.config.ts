import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

/**
 * Nightly smoke (#57): a whole match end to end, too slow for every PR. Same servers and browser as the e2e suite.
 * Run: `pnpm --filter @rollisle/client e2e:smoke`.
 */
export default defineConfig({
  ...base,
  testDir: 'e2e-smoke',
  testMatch: '**/*.smoke.ts',
  // A 15-minute match clock runs no faster than real time, plus the last round and results.
  timeout: 45 * 60_000,
  retries: 0,
});
