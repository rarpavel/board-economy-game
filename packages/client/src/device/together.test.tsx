// @vitest-environment jsdom
/** Spec §25 З1000: several people round one device: who holds it, and what the screen shows meanwhile. */
import { createRulesetConfig } from '@rollisle/engine';
import type { ServerMessage } from '@rollisle/protocol';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import type { PlayedEvent } from '../events/eventQueue.ts';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { Auction } from '../match/auction.ts';
import { AuctionCard } from '../match/AuctionCard.tsx';
import { MatchMenu } from '../match/MatchMenu.tsx';
import { emptySession, rejoinedSession, type RoomSession } from '../net/session.ts';
import { MatchScreen } from '../screens/MatchScreen.tsx';
import { openDeviceMatch, type DeviceRound, type DeviceSetup } from './deviceLink.ts';
import { savedDeviceMatch } from './deviceMatch.ts';

const played = vi.hoisted(() => ({ current: null as ((e: PlayedEvent) => void) | null }));
vi.mock(import('../board/boardEvents.ts'), async (original) => {
  const real = await original();
  return {
    ...real,
    useBoardEvents: (options: Parameters<typeof real.useBoardEvents>[0]) => {
      played.current = options.onEvent;
      return real.useBoardEvents(options);
    },
  };
});
vi.mock('../board/BoardCanvas.tsx', () => ({ BoardCanvas: () => null }));
vi.mock(import('../skin/loadSkin.ts'), async (original) => ({
  ...(await original()),
  loadSkin: () => new Promise(() => {}),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let inbox: ServerMessage[];
let link: ReturnType<typeof openDeviceMatch> | null;
beforeEach(() => {
  vi.useFakeTimers();
  resetStoragesForTest(null, null);
  inbox = [];
  link = null;
  document.documentElement.dataset['motion'] = 'none';
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  void link?.leave();
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset['motion'];
});

const at = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const all = (id: string): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
];
const show = (node: ReactNode): void =>
  act(() => root.render(<I18nProvider locale="uk">{node}</I18nProvider>));
const click = (el: HTMLElement | null | undefined): void => act(() => el?.click());
const TWO: DeviceSetup = {
  kind: 'together',
  names: ['Оля', 'Ігор'],
  bots: 0,
  level: 'easy',
};
const now = (): RoomSession => rejoinedSession(null, link?.matchId ?? '', inbox);
const open = (what: 'saved' | DeviceSetup): DeviceRound => {
  link = openDeviceMatch(what === 'saved' ? what : { setup: what, skin: 'skin.ua' }, {
    onMessage: (m) => void inbox.push(m),
  });
  if (link.round === null) throw new Error('no people round the device');
  return link.round;
};

describe('the link', () => {
  it('nobody holds the device at first: the screen gets no seat, so no role offers either', () => {
    const round = open(TWO);
    expect(round.people.map((p) => p.name)).toEqual(['Оля', 'Ігор']);
    expect(round.ask()).toMatchObject({ kind: 'pass' });
    expect(now().welcome?.seat ?? null).toBeNull();
    expect(Object.values(now().state?.rolePick?.offers ?? {}).flat()).toEqual([]);
  });

  it('only the one asked for takes it, and sees their own offers alone', () => {
    const round = open(TWO);
    const ask = round.ask();
    if (ask?.kind !== 'pass') throw new Error('nobody asked for');
    const other = round.people.find((p) => p.seat !== ask.to);
    if (other !== undefined) round.take(other.seat);
    expect(round.ask()).toBe(ask);
    round.take(ask.to);
    expect(round.ask()).toBeNull();
    expect(now().welcome?.seat).toBe(ask.to);
    const offers = now().state?.rolePick?.offers ?? {};
    expect(Object.keys(offers).filter((s) => (offers[Number(s) as 0] ?? []).length > 0)).toEqual([
      String(ask.to),
    ]);
  });

  it('is kept with the names and goes on with nobody holding the device', () => {
    const round = open(TWO);
    const ask = round.ask();
    if (ask?.kind === 'pass') round.take(ask.to);
    expect(savedDeviceMatch()).toMatchObject({ names: ['Оля', 'Ігор'] });
    void link?.leave();
    inbox = [];
    const again = open('saved');
    expect(again.people).toEqual(round.people);
    expect(again.ask()).toEqual(ask);
    expect(now().welcome?.seat ?? null).toBeNull();
  });
});

describe('the match screen', () => {
  it('asks for the next person by name; a stray tap does not take the device', () => {
    const round = open(TWO);
    const screen = (): void =>
      show(
        <MatchScreen
          session={now()}
          feed={() => () => {}}
          send={() => {}}
          onImBack={() => {}}
          onLeave={() => {}}
          device
          round={round}
        />,
      );
    screen();
    act(() => void vi.advanceTimersByTime(3000));
    const ask = round.ask();
    if (ask?.kind !== 'pass') throw new Error('nobody asked for');
    const name = round.people.find((p) => p.seat === ask.to)?.name ?? '';
    expect(at('pass-card')?.textContent).toContain(name);
    expect(document.querySelector('.role-card')).toBeNull();
    const clock = vi.spyOn(performance, 'now');
    clock.mockReturnValue(0);
    click(at('pass-take'));
    expect(round.ask()).not.toBeNull();
    clock.mockReturnValue(60_000);
    click(at('pass-take'));
    expect(round.ask()).toBeNull();
    screen();
    act(() => void vi.advanceTimersByTime(3000));
    expect(at('pass-card')).toBeNull();
    expect(document.querySelector('.role-card')).not.toBeNull();
  });
});

describe('news of one person', () => {
  const inJournal = (): string =>
    [...document.querySelectorAll('.journal, [data-testid="journal"]')]
      .map((e) => e.textContent ?? '')
      .join(' ');
  const toasts = (): string =>
    [...document.querySelectorAll('.rl-toasts')].map((e) => e.textContent ?? '').join(' ');
  const event = (type: string, payload: unknown): PlayedEvent =>
    ({ seq: 50, event: { type, payload }, durationMs: 0 }) as unknown as PlayedEvent;
  const screen = (session: RoomSession, round: DeviceRound | null): void =>
    show(
      <MatchScreen
        session={session}
        feed={() => () => {}}
        send={() => {}}
        onImBack={() => {}}
        onLeave={() => {}}
        device
        round={round}
      />,
    );
  const held = (): { round: DeviceRound; me: number; other: number } => {
    vi.stubGlobal('innerWidth', 1366);
    vi.stubGlobal('innerHeight', 768);
    const round = open(TWO);
    const ask = round.ask();
    if (ask?.kind !== 'pass') throw new Error('nobody asked for');
    round.take(ask.to);
    const other = round.people.find((p) => p.seat !== ask.to)?.seat ?? -1;
    return { round, me: ask.to, other };
  };

  it('a refused offer is a toast for its author, never a line of the journal all of them read', () => {
    const { round, me, other } = held();
    screen(now(), round);
    act(() => played.current?.(event('TRADE_REJECTED', { from: me, to: other })));
    expect(toasts()).toContain('відхиляє');
    expect(inJournal()).not.toContain('відхиляє');
    // The device goes on: the toast does not wait for the next person.
    const s = now();
    screen({ ...s, welcome: s.welcome === null ? null : { ...s.welcome, seat: null } }, round);
    act(() => void vi.advanceTimersByTime(600));
    expect(toasts()).not.toContain('відхиляє');
  });

  it('one player alone keeps it in the journal, as before', () => {
    const { me, other } = held();
    screen(now(), null);
    act(() => played.current?.(event('TRADE_REJECTED', { from: me, to: other })));
    expect(inJournal()).toContain('відхиляє');
  });

  it('who bought at an auction stands by name, not «Ти»', () => {
    const { round, me } = held();
    screen(now(), round);
    act(() => played.current?.(event('AUCTION_CLOSED', { cell: 3, winner: me, amount: 95 })));
    expect(inJournal()).toContain(round.people.find((p) => p.seat === me)?.name);
    expect(inJournal()).not.toContain('Ти купуєш');
  });
});

describe('one auction card for all', () => {
  const config = createRulesetConfig(40, 3) as unknown as Config;
  const lot = {
    kind: 'auction',
    cell: 3,
    reason: 'declined',
    nominal: 190,
    minBid: 95,
    maxBid: null,
    high: null,
    eligible: [0, 1, 2],
    mortgaged: false,
    proceedsTo: { kind: 'bank' },
  } as unknown as Auction;
  const table = (over: Partial<Auction> = {}, cash = [1500, 1500, 50], open = true) => {
    const ask = { kind: 'auction', open };
    const round = {
      matchId: 'device-m',
      people: [
        { seat: 0, name: 'Оля' },
        { seat: 1, name: 'Ігор' },
        { seat: 2, name: 'Марта' },
      ],
      ask: () => ask,
      onAsk: () => () => {},
      take: vi.fn(),
      bid: vi.fn(),
      noMoreBids: vi.fn(),
      passedFor: vi.fn(() => [1]),
    } as unknown as DeviceRound;
    const session = {
      ...emptySession('device-m'),
      welcome: { config, seat: null },
      state: {
        seq: 1,
        interrupts: [{ ...lot, ...over }],
        seats: [0, 1, 2].map((seat) => ({
          seat,
          cash: cash[seat],
          role: seat === 0 ? 'auctioneer' : 'builder',
        })),
      } as unknown as State,
    } as unknown as RoomSession;
    show(<AuctionCard session={session} send={() => {}} round={round} />);
    return round;
  };
  const later = (): void => {
    const t = performance.now() + 60_000;
    vi.spyOn(performance, 'now').mockReturnValue(t);
  };

  it('a tap on a name bids the chosen sum for that person; one without the money cannot', () => {
    const round = table();
    later();
    const bids = all('table-bid');
    expect(bids).toHaveLength(3);
    const sum = Number(
      document.querySelector<HTMLElement>('.table-sums [data-amount]')?.dataset['amount'],
    );
    click(bids[2]);
    expect(round.bid).not.toHaveBeenCalled();
    click(bids[1]);
    expect(round.bid).toHaveBeenCalledExactlyOnceWith(1, sum, null);
  });

  it('the leader does not outbid themselves; «Більше ніхто» ends it for all', () => {
    const round = table({ high: { seat: 1, bid: 95 } } as Partial<Auction>);
    later();
    click(all('table-bid')[1]);
    expect(round.bid).not.toHaveBeenCalled();
    click(at('table-no-more'));
    expect(round.noMoreBids).toHaveBeenCalledOnce();
  });

  it('right after the card opens or the bid changes a late tap does nothing', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    const round = table();
    click(all('table-bid')[0]);
    click(at('table-no-more'));
    expect(round.bid).not.toHaveBeenCalled();
    expect(round.noMoreBids).not.toHaveBeenCalled();
  });

  it('after «Більше ніхто» the bots go on: nothing to tap', () => {
    const round = table({}, undefined, false);
    later();
    expect(at('table-no-more')).toBeNull();
    expect(at('table-bids')?.textContent).toContain('лише боти');
    click(all('table-bid')[0]);
    expect(round.bid).not.toHaveBeenCalled();
  });

  it('who passed stays closed until the auctioneer opens it', () => {
    const round = table();
    expect(round.passedFor).not.toHaveBeenCalled();
    expect(at('table-passed')).toBeNull();
    click(at('table-passed-open'));
    expect(round.passedFor).toHaveBeenCalledWith(0);
    expect(at('table-passed')).not.toBeNull();
  });
});

it('leaving in the middle says the match can go on', () => {
  show(
    <MatchMenu
      config={null}
      playing={false}
      running
      device
      together
      onSurrender={() => {}}
      onLeave={() => {}}
    />,
  );
  click(at('menu-open'));
  const buttons = [...(at('match-menu')?.querySelectorAll('button') ?? [])];
  click(buttons.find((b) => b.textContent.trim() === 'Вийти'));
  expect(document.body.textContent).toContain('Партія лишиться на цьому пристрої');
});
