/**
 * Waiting room (spec v9 §12 «Кімната», D86, D87; ADR 0006 §2). Pure model: the Colyseus room owns sockets and
 * timers and calls this. Members sit in lobby slots; the earliest member still in the room is the host. A seat
 * token is issued once per member and only its sha256 is kept.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { SeatId } from '@rollisle/engine';
import type { BotLevel, Rng } from '@rollisle/bots';
import { shuffle } from './random.ts';

export interface Member {
  readonly slot: number;
  tokenHash: string;
  /** Better Auth user of this seat (#69, D87: seat = userId); null without auth (tests, stage A). */
  readonly userId: string | null;
  connected: boolean;
  /** Finished matches of the player; null = unknown (no signed-in user), which counts as not new. */
  finishedMatches: number | null;
  /** #97: bot level of the player's solo matches when they joined; null = unknown (counts as easy, D120). */
  botLevel?: BotLevel | null;
}

/** D132, Р4-К3: a player with no finished match. */
export function isNewcomer(m: Readonly<Member>): boolean {
  return m.finishedMatches === 0;
}

export type LobbyRefusal = 'NOT_HOST' | 'WRONG_PHASE' | 'NO_SUCH_MEMBER';

/** One entry of the turn order drawn at the start. */
export type Participant =
  | { readonly kind: 'human'; readonly slot: number }
  | { readonly kind: 'bot'; readonly index: number };

export interface StartedTable {
  /** Engine seat i = participants[i] (turn order). */
  readonly participants: readonly Participant[];
  /** playerRef per engine seat for SYS_START: opaque, no account ids in the journal (engine-draft §6 inv. 8, D90). */
  readonly seatOrder: readonly string[];
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class Lobby {
  /** In join order: members[0] is the host. */
  private readonly members: Member[] = [];
  private table: StartedTable | null = null;

  readonly seats: number;

  constructor(seats: number) {
    this.seats = seats;
  }

  /**
   * The table of a started match rebuilt after a restart (#64): `seatOrder` from SYS_START, each human seat's token
   * hash and user (#69) from `match_seats`. Every member starts disconnected until it rejoins.
   */
  static restored(
    seats: number,
    seatOrder: readonly string[],
    tokenHashBySeat: ReadonlyMap<number, string>,
    userIdBySeat: ReadonlyMap<number, string> = new Map(),
  ): Lobby {
    const lobby = new Lobby(seats);
    const participants: Participant[] = seatOrder.map((ref, seat) => {
      const m = /^(human|bot)-(\d+)$/.exec(ref);
      if (m === null) throw new Error(`unknown player ref ${ref}`);
      const n = Number(m[2]);
      if (m[1] === 'bot') return { kind: 'bot', index: n };
      const tokenHash = tokenHashBySeat.get(seat);
      if (tokenHash === undefined) throw new Error(`no seat token for seat ${seat}`);
      lobby.members.push({
        slot: n,
        tokenHash,
        userId: userIdBySeat.get(seat) ?? null,
        connected: false,
        finishedMatches: null,
      });
      return { kind: 'human', slot: n };
    });
    lobby.members.sort((a, b) => a.slot - b.slot);
    lobby.table = { participants, seatOrder: [...seatOrder] };
    return lobby;
  }

  get started(): boolean {
    return this.table !== null;
  }

  get startedTable(): StartedTable | null {
    return this.table;
  }

  /** Host slot, or null when the room is empty. */
  get host(): number | null {
    return this.members[0]?.slot ?? null;
  }

  list(): readonly Readonly<Member>[] {
    return this.members;
  }

  /** A newcomer is in the room (Р4-К3). */
  get hasNewcomer(): boolean {
    return this.members.some(isNewcomer);
  }

  member(slot: number): Member | undefined {
    return this.members.find((m) => m.slot === slot);
  }

  /**
   * A new member in the lowest free slot, or null when the waiting room is full or already started. A user holds at
   * most one seat: callers look up `slotOfUser` first.
   */
  join(
    user: {
      readonly id: string;
      readonly finishedMatches: number | null;
      readonly botLevel?: BotLevel | null;
    } | null = null,
  ): { slot: number; seatToken: string } | null {
    if (this.started || this.members.length >= this.seats) return null;
    if (user !== null && this.slotOfUser(user.id) !== null) return null;
    let slot = 0;
    while (this.members.some((m) => m.slot === slot)) slot++;
    const seatToken = randomBytes(32).toString('base64url');
    this.members.push({
      slot,
      tokenHash: hashToken(seatToken),
      userId: user?.id ?? null,
      connected: true,
      finishedMatches: user?.finishedMatches ?? null,
      botLevel: user?.botLevel ?? null,
    });
    return { slot, seatToken };
  }

  /** A fresh seat token for a member (its user joined again by code): the old token stops working. */
  reissue(slot: number): string | null {
    const m = this.member(slot);
    if (m === undefined) return null;
    const seatToken = randomBytes(32).toString('base64url');
    m.tokenHash = hashToken(seatToken);
    return seatToken;
  }

  /** Slot of this user's seat, or null. */
  slotOfUser(userId: string): number | null {
    return this.members.find((m) => m.userId === userId)?.slot ?? null;
  }

  /** Slot of the member holding this token, or null. */
  slotOfToken(seatToken: string): number | null {
    const h = hashToken(seatToken);
    return this.members.find((m) => m.tokenHash === h)?.slot ?? null;
  }

  /**
   * A member left the waiting room for good: the slot is freed and the next member becomes host (D86). After the
   * start the seat stays in the match; only the connection flag changes.
   */
  leave(slot: number): void {
    if (this.started) {
      const m = this.member(slot);
      if (m !== undefined) m.connected = false;
      return;
    }
    const i = this.members.findIndex((m) => m.slot === slot);
    if (i !== -1) this.members.splice(i, 1);
  }

  kick(by: number, slot: number): LobbyRefusal | null {
    if (this.started) return 'WRONG_PHASE';
    if (by !== this.host) return 'NOT_HOST';
    if (slot === by || this.member(slot) === undefined) return 'NO_SUCH_MEMBER';
    this.leave(slot);
    return null;
  }

  /** D86, §12: the host starts; free seats go to bots; the turn order is drawn with the room's randomness. */
  start(by: number, rng: Rng): StartedTable | 'NOT_HOST' | 'WRONG_PHASE' {
    if (this.started) return 'WRONG_PHASE';
    if (by !== this.host) return 'NOT_HOST';
    const people: Participant[] = this.members.map((m) => ({ kind: 'human', slot: m.slot }));
    const bots: Participant[] = Array.from({ length: this.seats - people.length }, (_, index) => ({
      kind: 'bot',
      index,
    }));
    const participants = shuffle(rng, [...people, ...bots]);
    const seatOrder = participants.map((p) =>
      p.kind === 'human' ? `human-${p.slot}` : `bot-${p.index}`,
    );
    this.table = { participants, seatOrder };
    return this.table;
  }

  /** Engine seat of a member after the start. */
  seatOf(slot: number): SeatId | null {
    const i = this.table?.participants.findIndex((p) => p.kind === 'human' && p.slot === slot);
    return i === undefined || i === -1 ? null : (i as SeatId);
  }
}
