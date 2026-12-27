// @vitest-environment jsdom
/** Spec §25 З463: the network goes as the rematch starts; the app keeps trying to join it, not the hub. */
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
  pause: vi.fn(),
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
    rejoinWithBackoff: async (join: () => Promise<unknown>, cancelled: () => boolean) => {
      for (let n = 1; ; n++) {
        if (cancelled()) return null;
        try {
          return await join();
        } catch (e) {
          if (e instanceof real.RoomGoneError || n === 3) throw e;
          await fake.pause();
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

/** A finished match whose room names the rematch. */
async function toRematch(): Promise<void> {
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
  said({ type: 'rematchRoom', roomId: REMATCH });
  await settle();
}
const shown = (id: string): boolean => host.querySelector(`[data-testid="${id}"]`) !== null;
const offline = new TypeError('Failed to fetch');

it("stays on «Відновлюємо зв'язок…» and joins the rematch once the network is back", async () => {
  let back = (): void => {};
  fake.pause.mockReturnValue(new Promise<void>((r) => (back = r)));
  fake.joinRematch
    .mockRejectedValueOnce(offline)
    .mockRejectedValueOnce(offline)
    .mockResolvedValueOnce({ matchId: REMATCH, leave: vi.fn(async () => {}) });
  await toRematch();
  expect(shown('rematch-hold')).toBe(true);
  expect(shown('hub')).toBe(false);
  await act(async () => back());
  await settle();
  expect(fake.joinRematch).toHaveBeenCalledTimes(3);
  expect(shown('rematch-hold')).toBe(false);
  expect(shown('hub')).toBe(false);
});

it.each([
  ['lands', null],
  ['is refused', { code: 426, message: 'protocol version; build=abc1234' }],
] as const)(
  '«На головну» stops the tries; a try that %s after it changes nothing',
  async (_n, no) => {
    let end = (): void => {};
    let wanted: (() => boolean) | undefined;
    fake.joinRematch.mockRejectedValueOnce(offline).mockImplementationOnce((...args: unknown[]) => {
      wanted = args[5] as () => boolean;
      return new Promise((_resolve, reject) => {
        // The real join closes a socket nobody wants and throws; a refusal throws by itself.
        end = () => reject(no ?? new Error('join no longer wanted'));
      });
    });
    await toRematch();
    expect(wanted?.()).toBe(true);
    act(() =>
      host.querySelector<HTMLButtonElement>('[data-testid="rematch-hold"] button')?.click(),
    );
    expect(shown('hub')).toBe(true);
    expect(wanted?.()).toBe(false);
    // The player opens a room by code meanwhile.
    fake.joinByCode.mockResolvedValue({ matchId: MATCH, leave: vi.fn(async () => {}) });
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="code"]')?.click());
    await settle();
    expect(shown('hub')).toBe(false);
    await act(async () => end());
    await settle();
    expect(shown('hub')).toBe(false);
    expect(fake.followWithResume).not.toHaveBeenCalled();
  },
);

it('a refusal that is not the network goes to the hub at once', async () => {
  fake.joinRematch.mockRejectedValue({ code: 410, message: 'gone' });
  await toRematch();
  expect(fake.joinRematch).toHaveBeenCalledTimes(1);
  expect(shown('hub')).toBe(true);
});
