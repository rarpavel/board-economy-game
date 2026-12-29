/**
 * #100: what the match room reports (texts-v1 §10): `game_start` and `rematch` through `track`, and the first roll
 * of a friend who came by a `call_friend` invite, whose inviter the room does not know (the invite row does).
 * Everything is fire and forget: analytics never delays or breaks the match.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { invites } from '../db/schema.ts';
import { consentOf, type Analytics } from './analytics.ts';

export interface RoomAnalytics {
  readonly track: Analytics['track'];
  /** `invite_first_roll` for `userId`, with the pid of whoever created `inviteId` if they agreed too (З824). */
  inviteFirstRoll(userId: string, inviteId: string): void;
}

export function roomAnalytics(db: Db, analytics: Analytics): RoomAnalytics {
  return {
    track: (userId, name, props, at) => analytics.track(userId, name, props, at),
    inviteFirstRoll: (userId, inviteId) => {
      const at = new Date();
      void (async () => {
        try {
          const [row] = await db
            .select({ createdBy: invites.createdBy })
            .from(invites)
            .where(eq(invites.id, inviteId));
          if (row?.createdBy == null) return;
          // З824: nothing about an inviter who did not agree to statistics or is 13–17, not even the pid.
          const agreed = await consentOf(db, row.createdBy, at);
          await analytics.track(
            userId,
            'invite_first_roll',
            {
              invite_id: inviteId,
              ...(agreed ? { inviter_pid: analytics.pid(row.createdBy) } : {}),
            },
            at,
          );
        } catch (e) {
          console.error('invite_first_roll event failed', (e as Error).message);
        }
      })();
    },
  };
}
