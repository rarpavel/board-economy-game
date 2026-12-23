import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

/**
 * Tech-lead audit r1 H2: the browser scenarios a player cannot do without (a turn with buy, auction and end turn,
 * «Моє майно», a trade draft, a new device into a room by code), on chromium against the real server. They run on
 * every pull request that touches the client or the server and on main before each deploy (workflow critical.yml),
 * about 1.5 minutes; the rest of the e2e suite stays nightly. Run: `pnpm --filter @rollisle/client e2e:critical`.
 */
const CRITICAL = ['turn', 'manage', 'trade', 'auction', 'release'];
const servers = Array.isArray(base.webServer) ? base.webServer : [];

export default defineConfig({
  ...base,
  testMatch: CRITICAL.map((name) => `**/e2e/${name}.e2e.ts`),
  projects: (base.projects ?? []).filter((project) => project.name === 'chromium'),
  // This set gates the deploy of main, and the turn and auction files play on the server's real dice: one retry in
  // CI keeps a slow draw from blocking a release. A retried pass shows as "flaky" in the report, so it stays visible.
  retries: process.env['CI'] ? 1 : 0,
  // These files need only the plain server and its Vite (the first pair); the scripted pair is for e2e-scripted.
  webServer: servers.slice(0, 2),
});
