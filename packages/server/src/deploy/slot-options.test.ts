/**
 * Tech-lead audit r3 M2: the wiring of the VPS slots (deploy/slot-options.ts, built in main.ts) asks and relays to
 * the right slot, and stays off where there are no slots. Fake database lookups and a fake fetch; the lookups and
 * the HTTP helpers themselves have their own tests (owners-of-user.db, routing.db, relay-http, rematch-elsewhere).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import type { Db } from '../db/client.ts';
import type { PendingRematch } from '../match-room.ts';
import { FORWARDED_HEADER } from './routing.ts';
import { slotOptions, type SlotEnv, type SlotRepo } from './slot-options.ts';

const DB = {} as Db;
const NOW = 1_800_000_000_000;
const MATCH = '0f5e3a1c-1234-4abc-8def-0123456789ab';

function repo(over: Partial<SlotRepo> = {}): SlotRepo {
  return {
    ownersOfUserMatches: () => Promise.resolve([]),
    ownersOfWaitingRooms: () => Promise.resolve([]),
    routeById: () => Promise.resolve(null),
    routeByCode: () => Promise.resolve(null),
    codeStartedElsewhere: () => Promise.resolve(false),
    peerWaitingCodes: () => Promise.resolve(new Map()),
    ...over,
  };
}

function slots(over: Partial<SlotEnv> = {}, fetchFn?: typeof fetch) {
  return slotOptions({
    db: DB,
    self: 'server-a',
    peers: 'server-a,server-b',
    internalToken: 'token',
    port: 2567,
    repo: repo(),
    now: () => NOW,
    ...(fetchFn === undefined ? {} : { fetchFn }),
    ...over,
  });
}

/** A fetch that records the URLs it is asked for and answers with `answer(url)`. */
function recordingFetch(answer: (url: string) => Response): {
  fetchFn: typeof fetch;
  urls: string[];
} {
  const urls: string[] = [];
  const fetchFn: typeof fetch = (input) => {
    const url = String(input);
    urls.push(url);
    return Promise.resolve(answer(url));
  };
  return { fetchFn, urls };
}

const req = (headers: Record<string, string> = {}): IncomingMessage =>
  ({ headers, method: 'POST', url: `/api/invites/${MATCH}` }) as unknown as IncomingMessage;

function res(): ServerResponse & { status: number | null } {
  const r = {
    status: null as number | null,
    writeHead(status: number) {
      r.status = status;
      return r;
    },
    end() {
      return r;
    },
  };
  return r as unknown as ServerResponse & { status: number | null };
}

describe('slotOptions', () => {
  it('is off without a database or a VPS slot (Fly, local play, e2e)', () => {
    for (const env of [{ db: null }, { self: null }]) {
      const o = slots(env);
      expect(o.elsewhereMatchOf).toBeNull();
      expect(o.startedElsewhere).toBeNull();
      expect(o.relayInvite).toBeNull();
      expect(o.peerInviteCodes).toBeNull();
    }
    expect(slots({ self: null }).rematchElsewhere).toBeNull();
    expect(slots({ peers: null }).elsewhereMatchOf).toBeNull();
    expect(slots({ peers: 'server-a' }).relayInvite).toBeNull();
  });

  it('asks the peer slots that own a match or waiting room of the player, matches first, once each', async () => {
    const { fetchFn, urls } = recordingFetch((url) =>
      url.startsWith('http://server-b:')
        ? Response.json({ matchId: MATCH, waiting: true })
        : new Response(null, { status: 404 }),
    );
    const asked: string[] = [];
    const o = slots(
      {
        repo: repo({
          ownersOfUserMatches: (_db, userId, self, now) => {
            asked.push(`${userId} ${self} ${now.getTime()}`);
            // A machine that is not a slot of this VPS (a leftover owner) is never asked.
            return Promise.resolve(['fly-old', 'server-c']);
          },
          // Waiting rooms list server-b first: the order asked must still be the matches' one.
          ownersOfWaitingRooms: () => Promise.resolve(['server-b', 'server-c']),
        }),
        peers: 'server-a,server-b,server-c',
      },
      fetchFn,
    );
    expect(await o.elsewhereMatchOf?.('u1', 'Bearer t')).toEqual({ matchId: MATCH, waiting: true });
    expect(asked).toEqual([`u1 server-a ${NOW}`]);
    expect(urls).toEqual([
      'http://server-c:2567/api/me/match',
      'http://server-b:2567/api/me/match',
    ]);
  });

  it('answers «nothing elsewhere» when the lookup fails', async () => {
    const { fetchFn, urls } = recordingFetch(() => Response.json({ matchId: MATCH }));
    const o = slots(
      { repo: repo({ ownersOfUserMatches: () => Promise.reject(new Error('db down')) }) },
      fetchFn,
    );
    expect(await o.elsewhereMatchOf?.('u1', 'Bearer t')).toBeNull();
    expect(urls).toEqual([]);
  });

  it('relays an invite request to the slot holding a live lease on the room, and nothing else', async () => {
    const { fetchFn, urls } = recordingFetch(() => Response.json({ ok: true }));
    const live = { ownerMachine: 'server-b', leaseUntil: NOW + 5_000, status: 'waiting' as const };
    const o = slots({ repo: repo({ routeById: () => Promise.resolve(live) }) }, fetchFn);
    const relay = o.relayInvite;
    expect(relay).not.toBeNull();
    if (relay === null) return;

    const answered = res();
    expect(await relay({ id: MATCH }, req(), answered, '{}')).toBe(true);
    expect(answered.status).toBe(200);
    expect(urls).toEqual([`http://server-b:2567/api/invites/${MATCH}`]);
    // A request a peer already relayed, and an id that is not a match id, stay here.
    expect(await relay({ id: MATCH }, req({ [FORWARDED_HEADER]: '1' }), res(), '{}')).toBe(false);
    expect(await relay({ id: 'nope' }, req(), res(), '{}')).toBe(false);
    expect(urls).toHaveLength(1);

    const expired = { ...live, leaseUntil: NOW - 1 };
    const stale = slots({ repo: repo({ routeByCode: () => Promise.resolve(expired) }) }, fetchFn);
    expect(await stale.relayInvite?.({ code: 'ABC123' }, req(), res(), '{}')).toBe(false);
    const failing = slots(
      { repo: repo({ routeById: () => Promise.reject(new Error('db down')) }) },
      fetchFn,
    );
    expect(await failing.relayInvite?.({ id: MATCH }, req(), res(), '{}')).toBe(false);
    expect(urls).toHaveLength(1);
  });

  it('asks about a code started elsewhere as this slot, and says no when the lookup fails', async () => {
    const seen: string[] = [];
    const o = slots({
      repo: repo({
        codeStartedElsewhere: (_db, code, self, now) => {
          seen.push(`${code} ${self} ${now.getTime()}`);
          return Promise.resolve(true);
        },
      }),
    });
    expect(await o.startedElsewhere?.('ABC123')).toBe(true);
    expect(seen).toEqual([`ABC123 server-a ${NOW}`]);
    const failing = slots({
      repo: repo({ codeStartedElsewhere: () => Promise.reject(new Error('db down')) }),
    });
    expect(await failing.startedElsewhere?.('ABC123')).toBe(false);
  });

  it('reads the friend invites of the other slots as this slot', async () => {
    const codes = new Map([['friend', 'ABC123']]);
    const at = new Date(NOW);
    const o = slots({
      repo: repo({
        peerWaitingCodes: (_db, userId, self, now) =>
          Promise.resolve(userId === 'u1' && self === 'server-a' && now === at ? codes : new Map()),
      }),
    });
    expect(await o.peerInviteCodes?.('u1', at)).toBe(codes);
  });

  it('sends a rematch to the other slot with the internal token, also without a database', async () => {
    const seen: { url: string; auth: string | null }[] = [];
    const fetchFn: typeof fetch = (input, init) => {
      seen.push({ url: String(input), auth: new Headers(init?.headers).get('authorization') });
      return Promise.resolve(Response.json({ roomId: 'r2' }));
    };
    const o = slots({ db: null }, fetchFn);
    expect(o.rematchElsewhere).not.toBeNull();
    expect(await o.rematchElsewhere?.({} as PendingRematch)).toBe('r2');
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url.startsWith('http://server-b:2567/')).toBe(true);
    expect(seen[0]?.auth).toBe('Bearer token');
    expect(slots({ internalToken: null }).rematchElsewhere).toBeNull();
    expect(slots({ peers: 'server-a' }).rematchElsewhere).toBeNull();
  });
});
