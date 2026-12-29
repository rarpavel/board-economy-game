import { defineConfig, devices } from '@playwright/test';

/**
 * Diorama bench guard (#79 decision 5): the bench page headless with CPU throttling ×4. Headless numbers are not the
 * device verdict (that needs the minimum Android of #7). Run: `pnpm --filter @rollisle/client bench`.
 */
const WEB_PORT = 5185;

export default defineConfig({
  testDir: 'e2e-bench',
  // Its own place: a run empties it first, and in CI the e2e before it leaves its evidence in test-results.
  outputDir: 'test-results/bench',
  testMatch: '**/*.e2e.ts',
  timeout: 300_000,
  // One at a time: a neighbour would take CPU from the frame times.
  workers: 1,
  reporter: process.env['CI'] ? 'line' : 'list',
  use: { baseURL: `http://127.0.0.1:${WEB_PORT}`, trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm exec vite --port ${WEB_PORT} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${WEB_PORT}/bench/diorama.html`,
    reuseExistingServer: false,
  },
});
