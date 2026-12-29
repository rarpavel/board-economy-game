// @vitest-environment jsdom
/** Spec §25 З750: a row of «Останні партії» opens the match: places, names, the chart where there is one. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { HistoryEntry } from '../net/history.ts';
import { loadPastMatch, parsePastMatch, type PastMatch } from '../net/pastMatch.ts';
import { TOKENS } from '../app/endpoint.ts';
import { History } from './History.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const line = (seat: number, place: number, capital: number[]) => ({
  seat,
  place,
  exit: 'finished',
  capital,
  rentGot: null,
  rentPaid: seat === 0 ? { round: 2, cell: 9, amount: 700, other: 1 } : null,
  group: null,
  outRound: null,
});
const body = {
  match: {
    skin: 'skin.island',
    seats: [
      { seat: 1, place: 1, who: 'player', nick: 'Марко' },
      { seat: 0, place: 2, who: 'you', nick: null },
      { seat: 3, place: 3, who: 'player', nick: null },
      { seat: 2, place: 4, who: 'bot', nick: null },
    ],
    story: {
      seats: [
        line(0, 2, [1500, 1600, 900, 1100]),
        line(1, 1, [1500, 1550, 2300, 2650]),
        line(2, 4, [1500, 1400, 500, 300]),
        line(3, 3, [1500, 1450, 800, 700]),
      ],
    },
  },
};
const list: HistoryEntry[] = [
  { matchId: 'a', place: 2, xp: 51, people: 3, finishedAt: new Date('2026-12-20T18:00:00Z') },
];

describe('a past match from the profile (З750)', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });
  const at = (id: string): HTMLElement | null =>
    document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const open = async (
    load: (id: string) => Promise<PastMatch | null>,
    loadPack: () => Promise<null> = () => Promise.resolve(null),
  ): Promise<void> => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <History list={list} load={load} loadPack={loadPack} />
        </I18nProvider>,
      ),
    );
    act(() => host.querySelector<HTMLElement>('.history-open')?.click());
    await vi.waitFor(async () => {
      await act(() => new Promise((r) => setTimeout(r, 5)));
      expect(at('past-seats') ?? at('past-match-failed')).not.toBeNull();
    });
  };

  it('shows places with names and capital, and the story', async () => {
    const load = vi.fn(() => Promise.resolve(parsePastMatch(body)));
    await open(load);
    expect(load).toHaveBeenCalledWith('a');
    expect(at('past-match')?.querySelector('h2')?.textContent).toBe('2-ге місце');
    const rows = [...(at('past-seats')?.children ?? [])].map((r) =>
      [...r.children].map((c) => c.textContent?.replace(/\s/g, ' ')),
    );
    expect(rows).toEqual([
      ['Місце 1', 'Марко', '2 650'],
      ['Місце 2', 'Ти', '1 100'],
      // No name to show: a deleted or blocked player.
      ['Місце 3', 'Гравець 4', '700'],
      ['Місце 4', 'Бот 3', '300'],
    ]);
    expect(at('results-story')).not.toBeNull();
    expect(at('story-moments')?.textContent).toContain('Отримує Марко');
  });

  it('an old match without a story shows the places alone', async () => {
    await open(() => Promise.resolve(parsePastMatch({ match: { ...body.match, story: null } })));
    expect(at('past-seats')?.children).toHaveLength(4);
    expect(at('past-seats')?.querySelector('.num')).toBeNull();
    expect(at('results-story')).toBeNull();
  });

  it('the places do not wait for the names of the field', async () => {
    let come = (): void => undefined;
    await open(
      () => Promise.resolve(parsePastMatch(body)),
      () => new Promise((r) => (come = () => r(null))),
    );
    expect(at('past-seats')?.children).toHaveLength(4);
    expect(at('results-story')).toBeNull();
    await act(async () => come());
    expect(at('results-story')).not.toBeNull();
  });

  it('says so when the match does not load', async () => {
    await open(() => Promise.resolve(null));
    expect(at('past-match-failed')?.textContent).toContain('Партія не відкрилася');
    expect(at('past-seats')).toBeNull();
  });

  it('asks the server for this match and rejects a malformed answer', async () => {
    vi.spyOn(TOKENS, 'get').mockResolvedValue('t1');
    const fetchFn = vi.fn((url: string) => {
      expect(url).toMatch(/\/api\/profile\/matches\/m%2F1$/);
      return Promise.resolve(new Response(JSON.stringify(body)));
    });
    expect((await loadPastMatch('m/1', fetchFn as unknown as typeof fetch))?.seats).toHaveLength(4);
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(parsePastMatch({ match: null })).toBeNull();
    expect(parsePastMatch({ match: { skin: 'skin.ua', seats: [{ seat: 0 }] } })).toBeNull();
    // Seats without the player: not an answer about their match.
    expect(
      parsePastMatch({ match: { ...body.match, seats: body.match.seats.slice(0, 1) } }),
    ).toBeNull();
  });
});
