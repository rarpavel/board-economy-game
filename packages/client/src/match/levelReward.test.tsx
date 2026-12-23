// @vitest-environment jsdom
/** Retention audit H4: the new level names its reward, «Вдягнути» puts it on, and the block sits above the breakdown. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { MatchRewardsMsg } from '../net/session.ts';
import type { RewardsLoader } from './rewards.ts';
import { Results } from './Results.tsx';
import { LevelReward, rewardsOfLevel, type Wear } from './LevelReward.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  board: [{ kind: 'start' }, { kind: 'property', group: 'A', indexInGroup: 0 }],
  groups: { A: { price: 100, baseRent: 2, levelPrice: 100 } },
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  jailFine: 50,
  redeemFeeBp: 1000,
  upgradeSaleBp: 5000,
  groupRentMultiplier: 2,
} as unknown as Config;
const state = {
  status: 'finished',
  seats: [
    { seat: 0, cash: 300, jailPasses: 0, role: null, status: 'active' },
    { seat: 1, cash: 500, jailPasses: 0, role: null, status: 'active' },
  ],
  cells: [
    { index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
    { index: 1, owner: 1, level: 0, mortgage: null, builtAtGlobalTurn: null },
  ],
  result: { ranking: [1, 0] },
} as unknown as State;

const loadRewards: RewardsLoader = async () => ({
  progress: { xpTotal: 180, view: { level: 2, stars: 0, xp: 30, next: 190 } },
  goals: null,
});

describe('results: the reward of the new level', () => {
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
  });

  const render = async (level: number, wear: Wear): Promise<void> => {
    const matchRewards: MatchRewardsMsg = { type: 'matchRewards', xp: 240, level, unlocked: [] };
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            you={0}
            onLeave={() => {}}
            loadRewards={loadRewards}
            matchRewards={matchRewards}
            wear={wear}
          />
        </I18nProvider>,
      ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 0)));
  };
  const rows = () => [...host.querySelectorAll('[data-testid="results-level-reward"]')];

  it('level 2 names the frame «Перший берег»; «Вдягнути» puts it on and says «Обрано»', async () => {
    const wear = vi.fn<Wear>().mockResolvedValue(true);
    await render(2, wear);
    expect(rows().map((r) => r.querySelector('.what')?.textContent)).toEqual([
      'Нове: Рамка «Перший берег»',
    ]);
    await act(async () => rows()[0]?.querySelector('button')?.click());
    expect(wear).toHaveBeenCalledWith('frame', 'frame.first-shore');
    expect(rows()[0]?.textContent).toContain('Обрано');
  });

  it('a refused wear keeps the button; a draft-art pawn set has its name only', async () => {
    await render(2, vi.fn<Wear>().mockResolvedValue(false));
    await act(async () => rows()[0]?.querySelector('button')?.click());
    expect(rows()[0]?.querySelector('button')).not.toBeNull();
    act(() => root.unmount());
    root = createRoot(host);
    await render(5, vi.fn<Wear>());
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toBe('Нове: «Ремесла острова»');
  });

  it('a refused or broken wear says there is no connection and frees the button', async () => {
    await render(2, vi.fn<Wear>().mockRejectedValue(new Error('net')));
    await act(async () => rows()[0]?.querySelector('button')?.click());
    expect(host.querySelector('[data-testid="results-wear-failed"]')?.textContent).toBe(
      "Немає зв'язку",
    );
    expect(rows()[0]?.querySelector('button')?.getAttribute('aria-busy')).toBeNull();
  });

  it('a match that climbed two levels names the rewards of both', () => {
    const one = rewardsOfLevel(3).map((i) => i.id);
    const both = rewardsOfLevel(3, 1).map((i) => i.id);
    expect(both).toContain('frame.first-shore');
    expect(both.length).toBeGreaterThan(one.length);
  });

  it('level 30: each «Вдягнути» is described by its own item; one call at a time', async () => {
    let done: (ok: boolean) => void = () => {};
    const wear = vi.fn<Wear>(() => new Promise<boolean>((r) => (done = r)));
    act(() =>
      root.render(
        <I18nProvider locale="en">
          <LevelReward level={30} wear={wear} />
        </I18nProvider>,
      ),
    );
    const buttons = [...host.querySelectorAll('button')];
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      const what = document.getElementById(b.getAttribute('aria-describedby') ?? '');
      expect(what?.textContent).toMatch(/^New: /);
    }
    await act(async () => buttons[0]?.click());
    expect(buttons[0]?.getAttribute('aria-busy')).toBe('true');
    if (buttons[1] !== undefined) expect(buttons[1].disabled).toBe(true);
    await act(async () => done(true));
    expect(host.textContent).toContain('Chosen');
  });

  it('the rewards block comes before the capital breakdown', async () => {
    await render(2, vi.fn<Wear>());
    const xp = host.querySelector('[data-testid="results-xp"]');
    const mine = host.querySelector('[data-testid="results-mine"]');
    if (xp === null || mine === null) throw new Error('no results blocks');
    expect(xp.compareDocumentPosition(mine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
