// @vitest-environment jsdom
/**
 * Tech-lead audit r3 M2: the app's wiring around a rollout of the server slots, rendered, with a fake room
 * connection. `followWithResume`, `rejoinWithBackoff` and `findRematch` have their own tests; these check that the
 * app calls them the way PRs 799 and 802 meant:
 * - a stored seat whose match answers 426 (it runs on a server of another build) moves the tab to that build's
 *   client with the seat (network audit r3 H1);
 * - the same from the hub: «Повернутися» follows with the seat, a room code with the code;
 * - a drop on the results after this seat voted for the rematch, once the results room is gone (522), finds the
 *   rematch and joins it (network audit r3 H2, r4 H1).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { RoomHandlers, StoredSeat } from '../net/connection.ts';

const MATCH = '00000000-0000-4000-8000-0000000000a1';
const REMATCH = '00000000-0000-4000-8000-0000000000b2';
const CODE = 'ABC234';

const fake = vi.hoisted(() => ({
  rejoin: vi.fn(),
  joinRematch: vi.fn(),
  joinByCode: vi.fn(),
  followWithResume: vi.fn(),
  findRematch: vi.fn(),
}));

vi.mock(import('../net/connection.ts'), async (original) => {
  const real = await original();
  const RoomConnection = {
    rejoin: fake.rejoin,
    joinRematch: fake.joinRematch,
    joinByCode: fake.joinByCode,
  };
  return { ...real, RoomConnection: RoomConnection as unknown as typeof real.RoomConnection };
});
vi.mock(
  import('../net/guest.ts'),
  async (original) =>
    ({
      ...(await original()),
      withGuest: (_endpoint: string, _tokens: unknown, join: (token: string) => Promise<unknown>) =>
        join('token'),
    }) as unknown as Awaited<ReturnType<typeof original>>,
);
vi.mock(import('../net/bundle.ts'), async (original) => ({
  ...(await original()),
  followWithResume: fake.followWithResume,
}));
vi.mock(import('../net/rematchFind.ts'), async (original) => ({
  ...(await original()),
  findRematch: fake.findRematch,
}));
vi.mock(import('../net/rejoin.ts'), async (original) => {
  const real = await original();
  // No waiting between tries: a failure is tried again (3 tries in all), a gone room ends at once, as in the real one.
  return {
    ...real,
    rejoinWithBackoff: async (join: () => Promise<unknown>) => {
      for (let n = 1; ; n++) {
        try {
          return await join();
        } catch (e) {
          if (e instanceof real.RoomGoneError || n === 3) throw e;
        }
      }
    },
  } as unknown as typeof real;
});
// The screens themselves are not under test: the hub and the match screen are stubs.
vi.mock(import('../screens/Home.tsx'), async (original) => ({
  ...(await original()),
  // «Повернутися» on the return card and a room code, as the hub calls them.
  Home: ({
    onReturn,
    onJoin,
  }: {
    onReturn?: (id: string) => void;
    onJoin: (code: string) => void;
  }) => (
    <div data-testid="hub">
      <button data-testid="return" onClick={() => onReturn?.(MATCH)} />
      <button data-testid="code" onClick={() => onJoin(CODE)} />
    </div>
  ),
}));
vi.mock(import('../screens/MatchScreen.tsx'), async (original) => ({
  ...(await original()),
  MatchScreen: () => <div data-testid="match" />,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  for (const f of Object.values(fake)) f.mockReset();
  window.sessionStorage.clear();
  window.localStorage.clear();
  // Hub requests (session check, profile, friends…) get nothing; none of them is under test.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 404 })),
  );
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
  vi.unstubAllGlobals();
});

async function renderApp(seat: StoredSeat): Promise<void> {
  const { saveSeat } = await import('../net/connection.ts');
  const { tabStorage } = await import('./storage.ts');
  saveSeat(tabStorage(), seat);
  const { App } = await import('./App.tsx');
  await act(async () => {
    root = createRoot(host);
    root.render(
      <I18nProvider locale="uk">
        <App />
      </I18nProvider>,
    );
  });
}

const settle = (): Promise<void> => act(() => new Promise<void>((r) => setTimeout(r, 0)));

it('a stored seat whose match runs on another build follows that build with the seat', async () => {
  const refusal = { code: 426, message: 'protocol version; build=abc1234' };
  fake.rejoin.mockRejectedValue(refusal);
  fake.followWithResume.mockResolvedValue(true);
  const seat = { matchId: MATCH, seatToken: 'seat-token' };
  await renderApp(seat);
  await settle();
  expect(fake.followWithResume).toHaveBeenCalledTimes(1);
  expect(fake.followWithResume.mock.calls[0]?.[0]).toBe(refusal);
  expect(fake.followWithResume.mock.calls[0]?.[1]).toEqual({ seat });
});

it('a drop on the results after a rematch vote, with the results room gone, joins the rematch', async () => {
  let handlers: RoomHandlers | null = null;
  const room = { matchId: MATCH, leave: vi.fn(async () => {}), shortenReconnect: vi.fn() };
  fake.rejoin.mockImplementationOnce(
    async (_e: string, _seat: StoredSeat, _s: Storage, h: RoomHandlers) => {
      handlers = h;
      return room;
    },
  );
  fake.findRematch.mockResolvedValue(REMATCH);
  fake.joinRematch.mockReturnValue(new Promise(() => {}));
  await renderApp({ matchId: MATCH, seatToken: 'seat-token' });
  await settle();
  expect(handlers).not.toBeNull();
  const h = handlers as unknown as RoomHandlers;

  // The match ended; this seat (1) voted for the rematch, whose countdown still runs.
  const said = (m: unknown): void => act(() => h.onMessage(m as ServerMessage));
  said({ type: 'welcome', protocolVersion: 1, matchId: MATCH, seat: 1, config: { board: [1] } });
  said({ type: 'state', state: { status: 'finished', seq: 40 } });
  said({ type: 'rematch', ready: [1], of: 2, msLeft: 20_000 });

  // The connection drops past the reconnect window; the rejoin finds no results room (522).
  fake.rejoin.mockRejectedValue({ code: 522, message: 'room not found' });
  await act(async () => h.onLeave('network'));
  await settle();

  expect(fake.rejoin).toHaveBeenCalledTimes(2);
  expect(fake.findRematch).toHaveBeenCalledTimes(1);
  expect(fake.findRematch.mock.calls[0]?.[1]).toBe(MATCH);
  expect(fake.joinRematch).toHaveBeenCalledTimes(1);
  expect(fake.joinRematch.mock.calls[0]?.[1]).toBe(REMATCH);
});

it('a drop on the results without a vote rejoins the results room and stays there when it is gone', async () => {
  let handlers: RoomHandlers | null = null;
  fake.rejoin.mockImplementationOnce(
    async (_e: string, _seat: StoredSeat, _s: Storage, h: RoomHandlers) => {
      handlers = h;
      return { matchId: MATCH, leave: vi.fn(async () => {}), shortenReconnect: vi.fn() };
    },
  );
  await renderApp({ matchId: MATCH, seatToken: 'seat-token' });
  await settle();
  const h = handlers as unknown as RoomHandlers;
  const said = (m: unknown): void => act(() => h.onMessage(m as ServerMessage));
  said({ type: 'welcome', protocolVersion: 1, matchId: MATCH, seat: 1, config: { board: [1] } });
  said({ type: 'state', state: { status: 'finished', seq: 40 } });

  fake.rejoin.mockRejectedValue({ code: 522, message: 'room not found' });
  await act(async () => h.onLeave('network'));
  await settle();

  // The results room was asked for once more, and its 522 ended the tries at once; with no vote there is no rematch to look for, the results stay.
  expect(fake.rejoin).toHaveBeenCalledTimes(2);
  expect(fake.findRematch).not.toHaveBeenCalled();
  // The match view stays (its screen may still be loading), not the hub.
  expect(host.querySelector('[data-testid="hub"]')).toBeNull();
  expect(host.querySelector('[data-testid="match"], [data-testid="loading-board"]')).not.toBeNull();
});

it.each([
  ['«Повернутися» on the return card', 'return', { seat: { matchId: MATCH, seatToken: null } }],
  ['a room code', 'code', { code: CODE }],
] as const)(
  '%s whose room runs on another build follows that build',
  async (_name, button, resume) => {
    const refusal = { code: 426, message: 'protocol version; build=abc1234' };
    fake.followWithResume.mockResolvedValue(true);
    // No stored seat: the tab opens on the hub.
    const { App } = await import('./App.tsx');
    await act(async () => {
      root = createRoot(host);
      root.render(
        <I18nProvider locale="uk">
          <App />
        </I18nProvider>,
      );
    });
    await settle();
    fake.rejoin.mockRejectedValue(refusal);
    fake.joinByCode.mockRejectedValue(refusal);
    act(() => host.querySelector<HTMLButtonElement>(`[data-testid="${button}"]`)?.click());
    await settle();
    expect(fake.followWithResume).toHaveBeenCalledTimes(1);
    expect(fake.followWithResume.mock.calls[0]?.[0]).toBe(refusal);
    expect(fake.followWithResume.mock.calls[0]?.[1]).toEqual(resume);
  },
);
