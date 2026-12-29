import { defineConfig, devices } from '@playwright/test';
import { LEGAL_VERSION } from './src/legal/links.ts';
import { LEGAL_SEEN_KEY } from './src/legal/seen.ts';
import { ROLE_PICK_MIN_SEC } from './playwright.config.ts';

/**
 * e2e against a game server with Postgres (DATABASE_URL) and the development stand-ins: the fake billing provider
 * (BILLING_FAKE=1), email codes kept for `/dev/last-email-code` (DEV_EMAIL_CODES=1), `POST /dev/level` (DEV_PROGRESS=1) and the shop on. For flows the
 * memory-only server cannot run: the purchase with the fake provider, linking an email login (#237, #109).
 * Run: `pnpm --filter @rollisle/client e2e:db` (CI job `e2e-db`, nightly and on demand). Tests live in e2e-db/.
 */
export const DB_SERVER_PORT = 2579;
const WEB_PORT = 5185;

export default defineConfig({
  testDir: 'e2e-db',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  fullyParallel: false,
  // One match at a time on CI: with two, a slow runner's software GL falls behind on both boards, and a button waited 20 s
  // for the two frames a click needs (issue 341).
  ...(process.env['CI'] ? { workers: 1 } : {}),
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
            // З513: this device has read the news about the legal texts.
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
      env: {
        PORT: String(DB_SERVER_PORT),
        ROLE_PICK_MIN_SEC,
        BILLING_FAKE: '1',
        DEV_EMAIL_CODES: '1',
        DEV_PROGRESS: '1',
        SHOP_ENABLED: 'true',
        // З930: friends may watch a match (off in production until the lawyer's answer).
        WATCH_FRIENDS: 'on',
        WEB_ORIGIN: `http://127.0.0.1:${WEB_PORT}`,
      },
      port: DB_SERVER_PORT,
      reuseExistingServer: false,
    },
    {
      command: `pnpm exec vite --port ${WEB_PORT} --strictPort --host 127.0.0.1`,
      env: { VITE_SERVER_URL: `http://127.0.0.1:${DB_SERVER_PORT}` },
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
    },
  ],
});
