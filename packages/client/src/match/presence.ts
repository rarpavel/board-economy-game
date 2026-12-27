/**
 * Substitute and connection marks (#67): who plays each seat, from the room's `presence` message. Pure, so the
 * banner, the toast and the seat badges are unit-tested.
 */
import type { ServerMessage } from '@rollisle/protocol';

type Presence = Extract<ServerMessage, { type: 'presence' }>;
export type SeatPresence = Presence['seats'][number];

export function presenceBySeat(p: Presence | null): ReadonlyMap<number, SeatPresence> {
  return new Map((p?.seats ?? []).map((s) => [s.seat, s]));
}

/** The substitute plays this viewer's seat: `ui.banner.botPlays` with «Я тут». */
export function botPlaysForMe(p: Presence | null, me: number | null): boolean {
  if (me === null) return false;
  return presenceBySeat(p).get(me)?.control === 'substitute';
}

/**
 * Other seats the substitute took between two presence messages: `ui.toast.botTakeover.others` once each. Nothing
 * on the first message (a join or rejoin shows the badges, not a toast).
 */
export function newTakeovers(
  prev: Presence | null,
  next: Presence | null,
  me: number | null,
  skip: ReadonlySet<number> = new Set(),
): number[] {
  if (prev === null || next === null) return [];
  const before = presenceBySeat(prev);
  return next.seats
    .filter(
      (s) =>
        s.seat !== me &&
        !skip.has(s.seat) &&
        s.control === 'substitute' &&
        before.get(s.seat)?.control === 'human',
    )
    .map((s) => s.seat);
}

type LeftSeats = Extract<ServerMessage, { type: 'leftSeats' }>;

/** Scenario audit r2 group 2 H-2: seats left with «Вийти» (D243). */
export function leftSeatSet(m: LeftSeats | null): ReadonlySet<number> {
  return new Set(m?.seats ?? []);
}

/**
 * Scenario audit r5 group 2 L-8 (spec §25 З421): how many other people left the table, with «Вийти» or by
 * surrendering; the «Грати далі» card says «Суперники вийшли» from two on.
 */
export function goneOthers(
  people: readonly { readonly seat: number }[],
  seats: readonly { readonly seat: number; readonly status: string }[],
  left: ReadonlySet<number>,
  me: number | null,
): number {
  return people.filter(
    (p) =>
      p.seat !== me &&
      (left.has(p.seat) || seats.some((s) => s.seat === p.seat && s.status === 'surrendered')),
  ).length;
}

/**
 * Seats that left with «Вийти» since the last `leftSeats`: `ui.hud.leftToast` once each. Nothing on the first
 * message (a join shows the chips), nor for the viewer's own seat.
 */
export function newLeavers(
  prev: LeftSeats | null,
  next: LeftSeats | null,
  me: number | null,
): number[] {
  if (prev === null || next === null) return [];
  const before = leftSeatSet(prev);
  return next.seats.filter((s) => s !== me && !before.has(s));
}

/**
 * Scenario audit r1 group 4 M1: seats a person took from a bot since the last presence («Покликати друга»), so the
 * others are told; the bot's name used to change into a nick without a word. Not the own seat.
 */
export function newFriendSeats(
  prev: Presence | null,
  next: Presence | null,
  me: number | null,
): number[] {
  if (prev === null || next === null) return [];
  const before = presenceBySeat(prev);
  return next.seats
    .filter((s) => s.seat !== me && s.control === 'human' && before.get(s.seat)?.control === 'bot')
    .map((s) => s.seat);
}

type SeatStatus = { readonly seat: number; readonly status: 'active' | 'surrendered' | 'bankrupt' };

/**
 * Scenario audit r7 group 3 (spec §25 З405): the room's pause belongs to those still at the table (in play, not
 * «Вийти», not a bot). Null when the viewer is one of them: their banner asks «Продовжити?». Otherwise (surrendered,
 * bankrupt, a spectator) the seats it waits for, which the viewer neither holds nor lifts: any of them back (or back to
 * the tab) lifts it, so all of them.
 */
export function pauseWaitsFor(
  seats: readonly SeatStatus[],
  p: Presence | null,
  left: LeftSeats | null,
  me: number | null,
): number[] | null {
  const presence = presenceBySeat(p);
  const gone = leftSeatSet(left);
  const table = seats
    .filter((s) => {
      const control = presence.get(s.seat)?.control;
      return (
        s.status === 'active' && !gone.has(s.seat) && control !== undefined && control !== 'bot'
      );
    })
    .map((s) => s.seat);
  return me !== null && table.includes(me) ? null : table;
}
