// @vitest-environment jsdom
/**
 * Issue 112 decision 5 (D182): the frame ring and the title of the other players. Waiting room: frame and title per
 * member; match HUD: frame only, the title only on the player card (avatar menu); results: the title in the row.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Appearance, ServerMessage } from '@rollisle/protocol';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PlayerPanel } from '../match/PlayerPanel.tsx';
import { Results } from '../match/Results.tsx';
import { WaitingRoom } from '../screens/WaitingRoom.tsx';
import { appearanceMap } from './Worn.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LOBBY: Extract<ServerMessage, { type: 'lobby' }> = {
  type: 'lobby',
  code: 'ABC234',
  host: 0,
  you: 0,
  seats: 3,
  members: [
    { slot: 0, connected: true },
    { slot: 1, connected: true },
  ],
};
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
  turn: null,
  result: { ranking: [1, 0] },
  seats: [
    { seat: 0, cash: 300, jailPasses: 0, role: null, status: 'active' },
    { seat: 1, cash: 500, jailPasses: 0, role: null, status: 'active' },
  ],
  cells: [
    { index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
    { index: 1, owner: 1, level: 0, mortgage: null, builtAtGlobalTurn: null },
  ],
} as unknown as State;
const WORN: Appearance = { frame: 'frame.rope', title: 'title.housewarming' };

describe('worn frame and title (issue 112)', () => {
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
  const q = (sel: string): Element[] => [...host.querySelectorAll(sel)];

  it('maps the room lists by seat or slot', () => {
    expect(appearanceMap([{ seat: 1, appearance: WORN }], 'seat').get(1)).toEqual(WORN);
    expect(appearanceMap([{ slot: 3, appearance: WORN }], 'slot').get(3)).toEqual(WORN);
  });

  it('waiting room: the member who wears them gets the ring and the title, the others stay as they were', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <WaitingRoom
            lobby={LOBBY}
            link="https://x/r/ABC234"
            onStart={() => undefined}
            onKick={() => undefined}
            onLeave={() => undefined}
            appearance={new Map([[1, WORN]])}
          />
        </I18nProvider>,
      ),
    );
    const seats = q('[data-testid="seat"]');
    expect(seats[0]?.querySelector('[data-testid="frame-ring"]')).toBeNull();
    expect(seats[0]?.querySelector('[data-testid="worn-title"]')).toBeNull();
    expect(seats[1]?.querySelector('[data-testid="frame-ring"]')?.getAttribute('data-frame')).toBe(
      'frame.rope',
    );
    expect(seats[1]?.querySelector('[data-testid="worn-title"]')?.textContent).toBe('Новосілля');
  });

  it('match HUD: the frame rings the avatar; the title only on the player card', () => {
    act(() =>
      root.render(
        <I18nProvider locale="en">
          <PlayerPanel
            state={{ ...state, status: 'playing' } as State}
            you={0}
            onToggleMute={() => undefined}
            appearance={new Map([[1, WORN]])}
          />
        </I18nProvider>,
      ),
    );
    const other = host.querySelector('[data-testid="player"][data-seat="1"]');
    expect(other?.querySelector('[data-testid="frame-ring"]')).not.toBeNull();
    expect(q('[data-testid="frame-ring"]')).toHaveLength(1);
    expect(q('[data-testid="worn-title"]')).toHaveLength(0);
    act(() => other?.querySelector<HTMLButtonElement>('button.avatar-menu')?.click());
    expect(other?.querySelector('[data-testid="worn-title"]')?.textContent).toBe('Housewarming');
  });

  it('results: the title under the player in its row; an unknown id shows nothing', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            you={0}
            onLeave={() => {}}
            appearance={
              new Map<number, Appearance>([
                [1, WORN],
                [0, { title: 'title.no-such' }],
              ])
            }
          />
        </I18nProvider>,
      ),
    );
    const titles = q('[data-testid="result-row"] [data-testid="worn-title"]');
    expect(titles.map((t) => t.textContent)).toEqual(['Новосілля']);
  });
});
