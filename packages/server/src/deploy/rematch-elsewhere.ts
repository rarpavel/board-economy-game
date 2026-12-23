/**
 * Network audit r2 N5: a match that ends on a draining server slot (ADR 0009) has its rematch room made on the slot
 * that takes new rooms. The draining slot sends what the room needs (`PendingRematch`) to `POST /internal/rematch` of
 * its peer over the private Docker network, with INTERNAL_TOKEN; the peer answers the new room's id, and the ready
 * members join it by id (routing.ts sends them there).
 */
import type { BotLevel } from '@rollisle/bots';
import { MAX_ROOM_SEATS } from '@rollisle/protocol';
import { z } from 'zod';
import type { PendingRematch } from '../match-room.ts';
import { INSTANCE_ID } from './forward.ts';

export const REMATCH_PATH = '/internal/rematch';

// Well above the peer's slowest room store: a late answer would leave a rematch room nobody is told about.
const TIMEOUT_MS = 30_000;
const Id = z.string().min(1).max(200);

/** The body of `POST /internal/rematch`: a `PendingRematch` as the draining slot built it. */
export const PendingRematchBody = z.strictObject({
  seats: z.int().min(2).max(MAX_ROOM_SEATS),
  // Host settings as the room keeps them (validated when the first match was made); unknown keys are dropped.
  settings: z.object({
    limitMin: z.int().min(1).max(600).optional(),
    stepSec: z.int().min(1).max(600).optional(),
    reserveSec: z.int().min(0).max(600).optional(),
    calmPace: z.boolean().optional(),
    learningPace: z.boolean().optional(),
    noTimers: z.boolean().optional(),
  }),
  skin: z.string().min(1).max(200).optional(),
  order: z.array(Id.nullable()).max(MAX_ROOM_SEATS).optional(),
  members: z
    .array(
      z.strictObject({
        userId: Id,
        finishedMatches: z.int().min(0).nullable(),
        botLevel: z
          .enum(['easy', 'intermediate', 'medium'] as const satisfies readonly BotLevel[])
          .nullable(),
        deviceHash: z.string().max(200).nullable().optional(),
      }),
    )
    .min(1)
    .max(MAX_ROOM_SEATS),
});

/** Sends a rematch to `instance` and resolves the id of the room it made there; rejects on any failure. */
export function forwardRematch(
  port: number,
  token: string,
  fetchFn: typeof fetch = fetch,
): (instance: string, pending: PendingRematch) => Promise<string> {
  return async (instance, pending) => {
    if (!INSTANCE_ID.test(instance)) throw new Error(`bad instance ${instance}`);
    const res = await fetchFn(`http://${instance}:${port}${REMATCH_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(pending),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => null)) as { roomId?: unknown } | null;
    if (!res.ok || typeof body?.roomId !== 'string')
      throw new Error(`rematch on ${instance} failed: ${res.status}`);
    return body.roomId;
  };
}

/** The rematch in a `POST /internal/rematch` body, or null when it is not one. */
export function parseRematchBody(body: unknown): PendingRematch | null {
  const parsed = PendingRematchBody.safeParse(body);
  if (!parsed.success) return null;
  const { skin, order, members, ...rest } = parsed.data;
  return {
    ...rest,
    ...(skin === undefined ? {} : { skin }),
    ...(order === undefined ? {} : { order }),
    members: members.map(({ deviceHash, ...m }) => ({
      ...m,
      ...(deviceHash === undefined ? {} : { deviceHash }),
    })),
  };
}
