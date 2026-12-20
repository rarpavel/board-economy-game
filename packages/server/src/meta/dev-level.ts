/**
 * e2e only (#112): `POST /dev/level { level }` puts the signed-in user at a level and grants its rewards, so a DB e2e
 * can equip a frame or a title without playing dozens of matches. Twice guarded like `/dev/last-email-code`: the
 * route is on only with `DEV_PROGRESS=1` outside production (`devProgressFromEnv` throws otherwise), and every request
 * checks NODE_ENV again.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import type { GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { userProgress } from '../db/schema.ts';
import { readBody, send } from '../profile.ts';
import { grantLevelRewards } from '../shop/rewards.ts';
import { MAX_LEVEL, xpForLevel } from './levels.ts';

type Env = Readonly<Record<string, string | undefined>>;

export const DEV_LEVEL_PATH = '/dev/level';

export function devProgressFromEnv(env: Env): boolean {
  if (env['DEV_PROGRESS'] !== '1') return false;
  if (env['NODE_ENV'] === 'production')
    throw new Error('DEV_PROGRESS=1 is not allowed with NODE_ENV=production');
  return true;
}

const Body = z.strictObject({ level: z.number().int().min(1).max(MAX_LEVEL) });

function parse(raw: string | null): z.infer<typeof Body> | null {
  if (raw === null) return null;
  try {
    const parsed = Body.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export interface DevLevelDeps {
  readonly enabled: boolean;
  readonly nodeEnv: string | undefined;
  readonly auth: GameAuth;
  readonly db: Db | null;
}

/** 404 when off, in production or without a DB; 401 without a session. Never throws. */
export async function handleDevLevel(
  deps: DevLevelDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (!deps.enabled || deps.nodeEnv === 'production' || deps.db === null) return send(res, 404);
    if (req.method !== 'POST') return send(res, 405);
    const headers = new Headers();
    if (req.headers.authorization !== undefined)
      headers.set('authorization', req.headers.authorization);
    const session = await deps.auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    const body = parse(await readBody(req, 256));
    if (body === null) return send(res, 400, { error: 'invalid' });
    const { level } = body;
    const me = session.user.id;
    const xpTotal = xpForLevel(level);
    await deps.db
      .insert(userProgress)
      .values({ userId: me, xpTotal, level })
      .onConflictDoUpdate({ target: userProgress.userId, set: { xpTotal, level } });
    await grantLevelRewards(deps.db, me, level);
    return send(res, 200, { level });
  } catch (err) {
    console.error('dev level failed', err);
    if (!res.headersSent) send(res, 500);
  }
}
