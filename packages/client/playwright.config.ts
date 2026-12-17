import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests of the grey client against a real game server (#46). Both are started here on their own ports,
 * so a running dev server is not disturbed. Run: `pnpm --filter @rollisle/client e2e`.
 */
const SERVER_PORT = 2577;
const WEB_PORT = 5183;

export default defineConfig({
  testDir: 'e2e',
  // Not *.spec.ts / *.test.ts, so Vitest does not pick these up.
  testMatch: '**/*.e2e.ts',
  timeout: 30_000,
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? 'line' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'off',
    // UK is the default language (spec §12); the tests read UK labels and UK number format.
    locale: 'uk-UA',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // `pnpm --filter @rollisle/server start` runs strip-only Node, which the server's parameter properties need
      // transforms for; reported to the server owner. Until then the server runs with transform-types.
      command: 'node --experimental-transform-types --no-warnings ../server/src/main.ts',
      env: { PORT: String(SERVER_PORT) },
      port: SERVER_PORT,
      reuseExistingServer: false,
    },
    {
      command: `pnpm exec vite --port ${WEB_PORT} --strictPort --host 127.0.0.1`,
      env: { VITE_SERVER_URL: `http://127.0.0.1:${SERVER_PORT}` },
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
    },
  ],
});
