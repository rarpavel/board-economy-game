import { defineConfig, devices } from '@playwright/test';
import { LEGAL_VERSION } from './src/legal/links.ts';
import { LEGAL_SEEN_KEY } from './src/legal/seen.ts';

/**
 * #64/#65: the grey client against a game server the test itself kills and starts again (Postgres required,
 * DATABASE_URL). Run: `pnpm --filter @rollisle/client e2e:restart` (CI job `recovery`).
 */
export const RESTART_SERVER_PORT = 2578;
const WEB_PORT = 5184;

export default defineConfig({
  testDir: 'e2e-restart',
  testMatch: '**/*.e2e.ts',
  timeout: 150_000,
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? 'line' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'off',
    locale: 'uk-UA',
    // Past the first-launch steps and with «Підказки» off, as in the other e2e configs (#94, #96).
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
      command: `pnpm exec vite --port ${WEB_PORT} --strictPort --host 127.0.0.1`,
      env: { VITE_SERVER_URL: `http://127.0.0.1:${RESTART_SERVER_PORT}` },
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
    },
  ],
});
