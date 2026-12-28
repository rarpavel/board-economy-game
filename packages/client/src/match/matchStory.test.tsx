// @vitest-environment jsdom
/** Spec §25 З640: the story card waits for the server, names players and moments, and reads any round. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { Story } from '../net/story.ts';
import { MatchStory, STORY_TRIES_MS } from './MatchStory.tsx';
import { SeatColoursProvider } from './seatColours.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base = { exit: 'finished', rentGot: null, rentPaid: null, group: null, outRound: null };
const story: Story = {
  seats: [
    {
      ...base,
      seat: 0,
      place: 2,
      capital: [1500, 1700, 1600, 900],
      rentPaid: { round: 3, cell: 9, amount: 700, other: 1 },
    },
    {
      ...base,
      seat: 1,
      place: 1,
      capital: [1500, 1400, 1650, 2600],
      group: { group: 'B', round: 1, rent: 940 },
    },
  ],
};

describe('MatchStory', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.useFakeTimers();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });
  const render = (load: () => Promise<Story | null>): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <SeatColoursProvider value={(seat) => 5 - seat}>
            <MatchStory
              matchId="m1"
              you={0}
              cellLabel={(c) => `клітинка ${c}`}
              groupLabel={(g) => `група ${g}`}
              load={load}
            />
          </SeatColoursProvider>
        </I18nProvider>,
      ),
    );
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const text = (id: string): string =>
    host.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';

  it('asks again until the server has counted the match, then shows the moments', async () => {
    const load = vi.fn<() => Promise<Story | null>>().mockResolvedValueOnce(null);
    load.mockResolvedValue(story);
    render(load);
    await pass(STORY_TRIES_MS[0] ?? 0);
    expect(host.innerHTML).toBe('');
    await pass(STORY_TRIES_MS[1] ?? 0);
    expect(
      [...host.querySelectorAll('[data-testid="story-moments"] li')].map((x) => x.textContent),
    ).toEqual([
      'Раунд 1 2 має всю групу «група B»: 940 ренти за партію',
      'Раунд 2 Попереду 2, і вже до кінця',
      'Раунд 3 Твоя найдорожча рента: клітинка 9, 700. Отримує 2',
    ]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('a match of one or two rounds has no story to draw', async () => {
    const short = { seats: story.seats.map((s) => ({ ...s, capital: s.capital.slice(0, 3) })) };
    render(() => Promise.resolve(short));
    await pass(STORY_TRIES_MS[0] ?? 0);
    expect(host.innerHTML).toBe('');
  });

  it('stops asking a server that never answers, and shows nothing', async () => {
    const load = vi.fn(() => Promise.reject(new Error('offline')));
    render(load);
    for (const ms of [...STORY_TRIES_MS, 60_000]) await pass(ms);
    expect(load).toHaveBeenCalledTimes(STORY_TRIES_MS.length);
    expect(host.innerHTML).toBe('');
  });

  it('uses the match colours and reads the capital of the chosen round', async () => {
    render(() => Promise.resolve(story));
    await pass(STORY_TRIES_MS[0] ?? 0);
    const marks = [...host.querySelectorAll<HTMLElement>('.story-legend .story-mark')];
    expect(marks.map((m) => m.style.getPropertyValue('--pc'))).toEqual([
      'var(--player-4)',
      'var(--player-5)',
    ]);
    expect(text('story-legend').replace(/\s/g, '')).toBe('222' + '600' + '1Ти900');
    const slider = host.querySelector<HTMLInputElement>('[data-testid="story-slider"]');
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(slider, '1');
      slider?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(text('story-at')).toBe('Капітал: Раунд 1');
    expect(text('story-legend').replace(/\s/g, '')).toBe('22' + '1400' + '1Ти1700');
    expect(slider?.getAttribute('aria-valuetext')).toMatch(/^Раунд 1: 2 1.400, 1 1.700$/);
  });
});
