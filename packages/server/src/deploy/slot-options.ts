/**
 * The VPS slot wiring of the game server (ADR 0009, network audits r2 N1/N5/N9, r3 M1–M3): during a rollout the old
 * slot keeps its matches and waiting rooms while new requests reach the other one, so a few lookups also ask the
 * peer slot. Built once from the environment in main.ts; without a database or a VPS instance id (Fly, local play,
 * e2e) every option is off. Tech-lead audit r3 M2: kept here, out of main.ts, so the wiring has tests.
 */
import type { Db } from '../db/client.ts';
import {
  codeStartedElsewhere,
  ownersOfUserMatches,
  ownersOfWaitingRooms,
  routeByCode,
  routeById,
} from '../db/matches-repo.ts';
import { peerWaitingCodes } from '../friends/room-invites.ts';
import type { PendingRematch } from '../match-room.ts';
import type { GameServerOptions } from '../server.ts';
import {
  askPeerReturn,
  askPeerSeat,
  peersFromEnv,
  relayHttp,
  type PeerReturn,
  type SeatElsewhere,
} from './forward.ts';
import { forwardRematch } from './rematch-elsewhere.ts';
import { FORWARDED_HEADER, MATCH_ID, relayTargetOf } from './routing.ts';

/** The database lookups the options make; the real ones by default, fakes in tests. */
export interface SlotRepo {
  readonly ownersOfUserMatches: typeof ownersOfUserMatches;
  readonly ownersOfWaitingRooms: typeof ownersOfWaitingRooms;
  readonly routeById: typeof routeById;
  readonly routeByCode: typeof routeByCode;
  readonly codeStartedElsewhere: typeof codeStartedElsewhere;
  readonly peerWaitingCodes: typeof peerWaitingCodes;
}

const REPO: SlotRepo = {
  ownersOfUserMatches,
  ownersOfWaitingRooms,
  routeById,
  routeByCode,
  codeStartedElsewhere,
  peerWaitingCodes,
};

export interface SlotEnv {
  readonly db: Db | null;
  /** INSTANCE_ID of this slot on the VPS; null on Fly and without slots. */
  readonly self: string | null;
  /** INSTANCE_PEERS as set (comma-separated slot names, this one included). */
  readonly peers: string | null;
  /** INTERNAL_TOKEN of the peer routes (rematch). */
  readonly internalToken: string | null;
  /** The game port, the same on every slot. */
  readonly port: number;
  readonly repo?: SlotRepo;
  readonly fetchFn?: typeof fetch;
  readonly now?: () => number;
}

export interface SlotOptions {
  readonly elsewhereMatchOf: NonNullable<GameServerOptions['elsewhereMatchOf']> | null;
  readonly startedElsewhere: NonNullable<GameServerOptions['startedElsewhere']> | null;
  readonly relayInvite: NonNullable<GameServerOptions['relayInvite']> | null;
  readonly peerInviteCodes: NonNullable<GameServerOptions['peerInviteCodes']> | null;
  /** For MatchRoom.rematchElsewhere: needs only the peer and the token, not the database. */
  readonly rematchElsewhere: ((pending: PendingRematch) => Promise<string>) | null;
  /**
   * Network audit r7 M2: a seat of this session on the other slots (asked directly, no database: a rematch vote is
   * not stored there). Null without peers.
   */
  readonly seatElsewhere: SeatElsewhere | null;
}

export function slotOptions(e: SlotEnv): SlotOptions {
  const repo = e.repo ?? REPO;
  const fetchFn = e.fetchFn ?? fetch;
  const now = e.now ?? Date.now;
  const self = e.self;
  const allPeers = peersFromEnv(e.peers);
  const others = self === null ? [] : allPeers.filter((p) => p !== self);
  const peer = others[0];
  const rematchElsewhere =
    self !== null && e.internalToken !== null && peer !== undefined
      ? (
          (send) => (pending: PendingRematch) =>
            send(peer, pending)
        )(forwardRematch(e.port, e.internalToken, fetchFn))
      : null;
  const seatElsewhere: SeatElsewhere | null =
    self === null || others.length === 0
      ? null
      : (
          (ask) => async (authorization: string) =>
            (await Promise.all(others.map((o) => ask(o, authorization)))).some((x) => x)
        )(askPeerSeat(e.port, fetchFn));
  if (e.db === null || self === null) {
    return {
      seatElsewhere,
      elsewhereMatchOf: null,
      startedElsewhere: null,
      relayInvite: null,
      peerInviteCodes: null,
      rematchElsewhere,
    };
  }
  const gameDb = e.db;
  return {
    elsewhereMatchOf: allPeers.length === 0 ? null : elsewhereMatchOf(self),
    startedElsewhere: async (code) => {
      try {
        return await repo.codeStartedElsewhere(gameDb, code, self, new Date(now()));
      } catch (err) {
        console.error('looking up a code on other slots failed', (err as Error).message);
        return false;
      }
    },
    relayInvite: others.length === 0 ? null : relayInvite(self),
    peerInviteCodes: (userId, at) => repo.peerWaitingCodes(gameDb, userId, self, at),
    rematchElsewhere,
    seatElsewhere,
  };

  /** Network audit r2 N1: a player who closed the tab is looked up in the other container too. */
  function elsewhereMatchOf(
    me: string,
  ): (userId: string, authorization: string) => Promise<PeerReturn | null> {
    const ask = askPeerReturn(e.port, fetchFn);
    return async (userId, authorization) => {
      let owners: string[];
      try {
        const at = new Date(now());
        owners = await repo.ownersOfUserMatches(gameDb, userId, me, at);
        // Network audit r3 M1: a waiting room of the other slot is asked about too, after the matches.
        for (const o of await repo.ownersOfWaitingRooms(gameDb, me, at))
          if (!owners.includes(o)) owners.push(o);
      } catch (err) {
        // Without the database the hub answers as before: nothing to come back to here.
        console.error('looking up matches on other slots failed', (err as Error).message);
        return null;
      }
      for (const owner of owners.filter((o) => allPeers.includes(o))) {
        const found = await ask(owner, authorization);
        if (found !== null) return found;
      }
      return null;
    };
  }

  /**
   * Network audit r2 N9: an invite request about a room on the other slot is answered there. Only a peer whose lease
   * on that room is live; never a request a peer already relayed.
   */
  function relayInvite(me: string): NonNullable<GameServerOptions['relayInvite']> {
    const relay = relayHttp(e.port, fetchFn);
    return async (room, req, res, body) => {
      if (req.headers[FORWARDED_HEADER] !== undefined) return false;
      if ('id' in room && !MATCH_ID.test(room.id)) return false;
      let row: Awaited<ReturnType<typeof routeById>>;
      try {
        row =
          'id' in room
            ? await repo.routeById(gameDb, room.id)
            : await repo.routeByCode(gameDb, room.code);
      } catch (err) {
        console.error('invite routing lookup failed', (err as Error).message);
        return false;
      }
      const target = relayTargetOf(row, me, others, now());
      return target !== null && relay(target, req, res, body);
    };
  }
}
