// @vitest-environment jsdom
/**
 * Re-audit r5 u3 L4: in «Перша гра» the role card stood only ~2.7 s (the bots pick fast) before the goal card took its
 * place, too short to read the Builder's discount. The goal card says it again under the goal.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { ActionBar } from './ActionBar.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const session = (): RoomSession =>
  ({
    ...emptySession('m'),
    welcome: {
      seat: 1,
      config: {
        board: [],
        groups: {},
        infra: { price: 0 },
        limitMin: 20,
        roles: { builder: { id: 'builder', upgradeDiscountBp: 2500 } },
      },
    },
    state: {
      seq: 5,
      status: 'playing',
      round: 1,
      turn: { seat: 1, phase: 'preRoll', pendingExtraRoll: false, rollsThisTurn: 0, turnId: 1 },
      interrupts: [],
      cardChoice: null,
      seats: [{ seat: 1, cash: 1000, position: 0, jail: null }],
      cells: [],
    },
    timers: { type: 'timers', seq: 5, clockMs: 0, limitMs: 1_200_000, deadlines: [] },
  }) as unknown as RoomSession;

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

it('the goal card repeats the Builder line under the goal', () => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ActionBar session={session()} send={() => {}} firstGame />
      </I18nProvider>,
    ),
  );
  const goal = host.querySelector('[data-testid="goal-card"]');
  expect(goal).not.toBeNull();
  expect(goal?.querySelector('[data-testid="goal-role"]')?.textContent).toBe(
    'Твоя роль: Будівельник. Рівні для тебе на 25% дешевші',
  );
});
