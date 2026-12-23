/**
 * «Завантажити мої дані» (safety audit r2 H1, D338): `GET /api/account/export` gives the signed-in player the same
 * copy support sends by email (`exportUser`, EXPORT_COVERAGE), as a JSON download. It works for every way in: an
 * email account, Google and the others, and a guest, whom support cannot recognise by email. The session is the
 * proof of who asks; a few copies an hour per player.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { metrics } from '../metrics.ts';
import { send } from '../profile.ts';
import type { RateLimitStore } from '../rate-limit.ts';
import { isDeleting } from './deleting.ts';
import { exportUser } from './support.ts';

export const ACCOUNT_EXPORT_PATH = '/api/account/export';
/** Copies per player and hour: the copy reads every table of the player. */
export const EXPORT_LIMIT = { windowMs: 60 * 60_000, max: 5 } as const;

export async function handleAccountExport(
  auth: GameAuth,
  db: Db,
  limits: RateLimitStore | null,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'GET') return send(res, 405);
    const headers = new Headers();
    if (req.headers.authorization !== undefined)
      headers.set('authorization', req.headers.authorization);
    const session = await auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    if (isDeleting(session.user)) return send(res, 403, { error: 'deleting' });
    if (limits !== null) {
      const r = await limits.hit(
        `export:${session.user.id}`,
        EXPORT_LIMIT.windowMs,
        EXPORT_LIMIT.max,
        Date.now(),
      );
      if (!r.allowed) {
        metrics.rateLimited.inc('export');
        return send(res, 429, { retryAfterMs: r.retryAfterMs });
      }
    }
    const data = await exportUser(db, session.user.id);
    if (data === null) return send(res, 404);
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': 'attachment; filename="rollisle-data.json"',
      'cache-control': 'no-store',
    });
    res.end(JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('account export request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
