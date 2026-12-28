// @vitest-environment jsdom
/** З511 (D771): the room names people by a seat reference; `refs` tells which of them are friends, senders, blocked. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyMessage, emptySession, type RoomSession } from '../net/session.ts';
import { usePeople, type PeopleView } from './usePeople.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MATCH = '0f8fad5b-d9cb-469f-a165-70867728950e';
const NEXT = '1f8fad5b-d9cb-469f-a165-70867728950e';
const REQUEST = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const ref = (match: string, seat: number): string => `seat:${match}:${seat}`;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.setItem('rollisle.session', 'tok');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
});

const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};

function session(match: string): RoomSession {
  const s = { ...emptySession(match), welcome: { seat: 0 } } as unknown as RoomSession;
  return applyMessage(s, {
    type: 'players',
    seats: [
      { seat: 0, userId: 'me', nick: 'Я', tag: 1 },
      ...([1, 2, 3, 4] as const).map((seat) => ({
        seat,
        userId: ref(match, seat),
        nick: `Г${seat}`,
        tag: 7,
      })),
    ],
  });
}

const view: { current: PeopleView | null } = { current: null };
function Probe({ s, fetchFn }: { s: RoomSession; fetchFn: typeof fetch }) {
  view.current = usePeople(s, fetchFn);
  return null;
}
const people = (): PeopleView => {
  if (view.current === null) throw new Error('not rendered');
  return view.current;
};

const answer = (match: string): object => ({
  code: 'ABCD',
  tag: 1,
  friends: [{ userId: 'f', nick: 'Друг', tag: 1, status: { kind: 'hidden' } }],
  incoming: [{ id: REQUEST, fromUserId: 'i', nick: 'Просить', tag: 2 }],
  blocked: [{ userId: 'b', nick: null, tag: null }],
  refs: [
    { userId: 'f', ref: ref(match, 1) },
    { userId: 'i', ref: ref(match, 2) },
    { userId: 'b', ref: ref(match, 3) },
  ],
});

describe('people named by a seat reference', () => {
  it('knows the friend, the sender and the blocked player, and acts by the reference', async () => {
    const calls: { url: string; body: string }[] = [];
    const f: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), body: typeof init?.body === 'string' ? init.body : '' });
      return Response.json(init?.method === 'POST' ? { ok: 'sent' } : answer(MATCH));
    };
    act(() => root.render(<Probe s={session(MATCH)} fetchFn={f} />));
    await settle();
    expect(calls[0]?.url.endsWith(`/api/friends?match=${MATCH}`)).toBe(true);
    expect([1, 2, 3, 4].map((n) => people().canAdd(ref(MATCH, n)))).toEqual([
      false,
      true,
      false,
      true,
    ]);
    expect(people().withFriend).toBe(true);
    expect(people().incomingSeats.map((p) => p.seat)).toEqual([2]);
    expect(people().blocked(ref(MATCH, 3))).toBe(true);
    await act(async () => people().add(ref(MATCH, 4)));
    expect(JSON.parse(calls.at(-1)?.body ?? '')).toEqual({
      source: 'after_game',
      toUserId: ref(MATCH, 4),
      matchId: MATCH,
    });
  });

  it('a block holds when the server that took the match over names people anew', async () => {
    let refs: object[] = [];
    const f: typeof fetch = async () => Response.json({ ...answer(MATCH), refs });
    const named = session(MATCH);
    const byId = applyMessage(named, {
      type: 'players',
      seats: named.players.map((p) => (p.seat === 3 ? { ...p, userId: 'b' } : p)),
    });
    act(() => root.render(<Probe s={byId} fetchFn={f} />));
    await settle();
    expect(people().blocked('b')).toBe(true);
    refs = [{ userId: 'b', ref: ref(MATCH, 3) }];
    act(() => root.render(<Probe s={named} fetchFn={f} />));
    await settle();
    expect(people().blocked(ref(MATCH, 3))).toBe(true);
  });

  it('a rematch asks again, and nobody can be added before its answer', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const f: typeof fetch = async (url) => {
      if (String(url).includes(NEXT)) await gate;
      return Response.json(answer(String(url).includes(NEXT) ? NEXT : MATCH));
    };
    act(() => root.render(<Probe s={session(MATCH)} fetchFn={f} />));
    await settle();
    act(() => root.render(<Probe s={session(NEXT)} fetchFn={f} />));
    await settle();
    expect(people().canAdd(ref(NEXT, 1))).toBe(false);
    expect(people().canAdd(ref(NEXT, 4))).toBe(false);
    release();
    await settle();
    expect(people().canAdd(ref(NEXT, 1))).toBe(false);
    expect(people().canAdd(ref(NEXT, 4))).toBe(true);
    expect(people().blocked(ref(NEXT, 3))).toBe(true);
  });
});
