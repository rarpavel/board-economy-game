import { defineConfig } from 'vite';

/**
 * Grey client (#46). The game server URL comes from `VITE_SERVER_URL`; without it the client uses port 2567 on the
 * host that served the page (`pnpm --filter @rollisle/server start`).
 */
export default defineConfig({
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
});
