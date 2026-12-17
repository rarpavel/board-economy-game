/** Entry point: `pnpm --filter @rollisle/server start` (PORT, default 2567). */
import { createGameServer } from './server.ts';

const port = Number(process.env['PORT'] ?? 2567);
await createGameServer().listen(port);
console.log(`rollisle server listening on ${port}`);
