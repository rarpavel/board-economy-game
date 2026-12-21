/**
 * Entry point of the game server for client end-to-end tests that need known dice (Playwright `scripted` project):
 * the same server as `main.ts` with `scriptedRng` (every roll is 1 + 2, shuffles keep their order). Never used in
 * production: the deploy starts `main.ts`, which always uses the OS CSPRNG (AGENTS.md MUST: randomness only via
 * crypto.randomInt on the server).
 */
import { MatchRoom } from './match-room.ts';
import { scriptedRng } from './random.ts';
import { nickRandom } from './auth/nick.ts';

MatchRoom.rng = scriptedRng();
// The same guest nick on every run («{noun 7} 0007»): the visual baselines show it.
nickRandom.fn = (n) => Math.min(7, n - 1);
await import('./main.ts');
