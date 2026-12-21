import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/**
 * Re-audit r3 u5 M3: the UI kit's pixel baselines (e2e/ui-kit*.e2e.ts) on every pull request that touches the client,
 * so a change to a shared component fails its PR instead of the next night. The kit page needs no game server: one
 * Vite on its own port. Text renders with e2e/fonts/fonts.conf, not the machine's fontconfig, and a pinned hinting, so
 * the baselines made in an agent's container hold on the GitHub runner. Run: `pnpm --filter @rollisle/client e2e:kit`
 * (`-- --update-snapshots=all` after a deliberate change of the kit's look).
 */
const WEB_PORT = 5186;
const FONTCONFIG_FILE = fileURLToPath(new URL('./e2e/fonts/fonts.conf', import.meta.url));

export default defineConfig({
  testDir: 'e2e',
  testMatch: 'ui-kit*.e2e.ts',
  timeout: 30_000,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? 'line' : 'list',
  use: { baseURL: `http://127.0.0.1:${WEB_PORT}`, trace: 'off' },
  projects: [
    {
      name: 'kit',
      use: {
        ...devices['Desktop Chrome'],
        // The hinting is pinned too: a headless Chromium picked `full` on the runner and `none` here, which moved
        // every glyph's advance (a 240 px button label came out 238 px on CI).
        launchOptions: {
          args: ['--font-render-hinting=full'],
          env: { ...process.env, FONTCONFIG_FILE },
        },
      },
    },
  ],
  webServer: {
    // --bypass-lock: Vite 8 refuses a second dev server of the project otherwise (an e2e run may hold one).
    command: `pnpm exec vite --port ${WEB_PORT} --strictPort --host 127.0.0.1 --bypass-lock`,
    url: `http://127.0.0.1:${WEB_PORT}/ui-kit.html`,
    reuseExistingServer: false,
  },
});
