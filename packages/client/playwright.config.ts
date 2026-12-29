import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import { LEGAL_VERSION } from './src/legal/links.ts';
import { LEGAL_SEEN_KEY } from './src/legal/seen.ts';

/**
 * End-to-end tests of the grey client against a real game server (#46). Both are started here on their own ports,
 * so a running dev server is not disturbed. Run: `pnpm --filter @rollisle/client e2e`.
 */
const SERVER_PORT = 2577;
const WEB_PORT = 5183;
/** A second pair for tests that need known dice: the server's e2e entry point with scripted randomness. */
const SCRIPTED_SERVER_PORT = 2578;
const SCRIPTED_WEB_PORT = 5184;
/**
 * The role pick of the servers that play on real dice, s (the product's is 10): a slow CI runner draws the board through
 * most of the 10 s, and the room gave a role before the click landed (nightly of 29.12, six tests, issue 341).
 */
export const ROLE_PICK_MIN_SEC = '30';
/** The UI kit's pinned text rendering (playwright.kit.config.ts), so pixel baselines made in an agent's container hold on CI. */
const FONTCONFIG_FILE = fileURLToPath(new URL('./e2e/fonts/fonts.conf', import.meta.url));

/** The first pair serves e2e/, the second e2e-scripted/ (callers such as playwright.critical.config.ts slice by index). */
const SERVERS = [
  {
    command: 'pnpm --filter @rollisle/server start',
    env: { PORT: String(SERVER_PORT), ROLE_PICK_MIN_SEC },
    port: SERVER_PORT,
    reuseExistingServer: false,
  },
  {
    command: `pnpm exec vite --port ${WEB_PORT} --strictPort --host 127.0.0.1`,
    env: { VITE_SERVER_URL: `http://127.0.0.1:${SERVER_PORT}` },
    url: `http://127.0.0.1:${WEB_PORT}`,
    reuseExistingServer: false,
  },
  {
    command: 'pnpm --filter @rollisle/server start:e2e',
    env: { PORT: String(SCRIPTED_SERVER_PORT) },
    port: SCRIPTED_SERVER_PORT,
    reuseExistingServer: false,
  },
  {
    // A second dev server of the same project: Vite 8 would refuse it without --bypass-lock.
    command: `pnpm exec vite --port ${SCRIPTED_WEB_PORT} --strictPort --host 127.0.0.1 --bypass-lock`,
    // Its own dependency cache (vite.config.ts): sharing the first server's made pages reload mid-test.
    env: {
      VITE_SERVER_URL: `http://127.0.0.1:${SCRIPTED_SERVER_PORT}`,
      VITE_CACHE_DIR: 'node_modules/.vite-scripted',
    },
    url: `http://127.0.0.1:${SCRIPTED_WEB_PORT}`,
    reuseExistingServer: false,
  },
];

export default defineConfig({
  testDir: 'e2e',
  // Not *.spec.ts / *.test.ts, so Vitest does not pick these up.
  testMatch: '**/*.e2e.ts',
  // The UI kit's baselines run on their own config, with a fixed font rendering (playwright.kit.config.ts).
  testIgnore: '**/ui-kit*.e2e.ts',
  // The bound on a whole test. A GitHub runner draws the board about 2.5 times slower than a desktop, and a test with
  // three browsers in one room took over 30 s there with every step in time (nightly of 29.12). Each check keeps its own
  // bound below; this one only stops a test that hangs.
  timeout: process.env['CI'] ? 90_000 : 30_000,
  // Round 2 C1: decisions show once the board has played the roll, up to the hold cap (3.8 s) plus the card's fade,
  // and a CI runner draws the board slowly, so 5 s from a click is too tight for the next card.
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  // A baseline missing on CI fails every try: written on the first, it would let the retry pass (scripted retries).
  updateSnapshots: process.env['CI'] ? 'none' : 'missing',
  reporter: process.env['CI'] ? 'line' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'off',
    // UK is the default language (spec §12); the tests read UK labels and UK number format.
    locale: 'uk-UA',
    // #94: the tests start past the first-launch steps; e2e/onboarding.e2e.ts opens a clean context for them.
    // #96: and with «Підказки» off, so the screens and baselines made before hints stay as they were;
    // e2e-scripted/hints.e2e.ts turns them on.
    storageState: {
      cookies: [],
      origins: [WEB_PORT, SCRIPTED_WEB_PORT].map((port) => ({
        origin: `http://127.0.0.1:${port}`,
        localStorage: [
          { name: 'rl.onboarded', value: '1' },
          // З513: this device has read the news about the legal texts.
          { name: LEGAL_SEEN_KEY, value: LEGAL_VERSION },
          { name: 'rl.hints', value: '0' },
        ],
      })),
    },
  },
  projects: [
    { name: 'chromium', testDir: 'e2e', use: { ...devices['Desktop Chrome'] } },
    // #128 decision 4: the release smoke on the other supported engines and two phones (Chromium and WebKit
    // emulation); the rest of the suite stays on chromium.
    ...(
      [
        ['firefox', devices['Desktop Firefox']],
        ['webkit', devices['Desktop Safari']],
        ['Pixel 7', devices['Pixel 7']],
        // Playwright's iPhone 13 says iOS 15.0, which the game rightly calls outdated (banner, issue 128), so the release
        // smoke never reached a match on mobile WebKit (compat audit r1 M5). Real iOS 26 Safari reports OS 18_6.
        [
          'iPhone 13',
          {
            ...devices['iPhone 13'],
            userAgent: devices['iPhone 13'].userAgent.replace('OS 15_0 ', 'OS 18_6 '),
          },
        ],
      ] as const
    ).map(([name, device]) => ({ name, testDir: 'e2e', grep: /@release/, use: { ...device } })),
    {
      // Every roll is 1 + 2 and the host moves first (packages/server/src/e2e-main.ts).
      name: 'scripted',
      testDir: 'e2e-scripted',
      // Tests are spread one by one over workers and CI shards: a file of six sizes (cards-matrix) no longer lands whole
      // on one shard. Every test opens its own context and room, so their order inside a file does not matter.
      fullyParallel: true,
      // On a loaded CI runner headless Chromium (software WebGL) now and then stops producing frames for a large
      // viewport: a screenshot then times out after «fonts loaded», a click waits forever for a stable element (the
      // page itself is fine, error-context shows the hub before «Місця −»). One retry on CI; a real look or rules
      // change fails both tries, and the report names the test flaky.
      retries: process.env['CI'] ? 1 : 0,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://127.0.0.1:${SCRIPTED_WEB_PORT}`,
        // A click had no bound of its own: one that waited on a stalled page took the whole test timeout, and the report
        // named only the `context.close()` of the test's `finally`. 30 s is far above any healthy click on CI.
        actionTimeout: 30_000,
        // Tech-lead audit r1 (nightly red): the match, desktop and tablet baselines render text as the kit's do, so the
        // pull request job compares them too instead of leaving every look change to the nightly.
        launchOptions: {
          args: ['--font-render-hinting=full'],
          env: { ...process.env, FONTCONFIG_FILE },
        },
      },
    },
  ],
  // The e2e-scripted CI job runs only the scripted project: E2E_SCRIPTED_ONLY=1 leaves out the first pair (their
  // Vite warm-up and server took CPU from the scripted pages' software WebGL on a 4-core runner).
  webServer: SERVERS.filter((_, i) => process.env['E2E_SCRIPTED_ONLY'] !== '1' || i >= 2),
});
