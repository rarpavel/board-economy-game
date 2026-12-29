import { defineConfig, devices } from '@playwright/test';
import { LEGAL_VERSION } from './src/legal/links.ts';
import { LEGAL_SEEN_KEY } from './src/legal/seen.ts';

/**
 * Spec §25 З980: the built game opened and played without a network. The service worker keeps a copy only of a built
 * page, so this runs on the built client with its packs (`build:app`), not on the dev server. Run:
 * `pnpm --filter @rollisle/client e2e:offline`.
 */
const SERVER_PORT = 2579;
const WEB_PORT = 5185;

export default defineConfig({
  testDir: 'e2e-offline',
  testMatch: '**/*.e2e.ts',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? 'line' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'off',
    locale: 'uk-UA',
    storageState: {
      cookies: [],
      origins: [
        {
          origin: `http://127.0.0.1:${WEB_PORT}`,
          localStorage: [
            { name: 'rl.onboarded', value: '1' },
            { name: LEGAL_SEEN_KEY, value: LEGAL_VERSION },
            { name: 'rl.hints', value: '0' },
          ],
        },
      ],
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @rollisle/server start',
      env: { PORT: String(SERVER_PORT) },
      port: SERVER_PORT,
      reuseExistingServer: false,
    },
    {
      command: `pnpm run build:app && pnpm exec vite preview --outDir dist-app --port ${WEB_PORT} --strictPort --host 127.0.0.1`,
      // As the site's own build: no site of its own to name (src/app/siteOrigin.ts).
      env: { VITE_SERVER_URL: `http://127.0.0.1:${SERVER_PORT}`, VITE_SITE_ORIGIN: '' },
      url: `http://127.0.0.1:${WEB_PORT}`,
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
