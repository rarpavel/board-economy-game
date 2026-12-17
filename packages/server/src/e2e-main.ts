/**
 * Entry point of the game server for client end-to-end tests that need known dice (Playwright `scripted` project):
 * the same server as `main.ts` with `scriptedRng` (every roll is 1 + 2, shuffles keep their order). Never used in
 * production: the deploy starts `main.ts`, which always uses the OS CSPRNG (AGENTS.md MUST: randomness only via
 * crypto.randomInt on the server).
 */
import { MatchRoom } from './match-room.ts';
import { scriptedRng } from './random.ts';

MatchRoom.rng = scriptedRng();
await import('./main.ts');
