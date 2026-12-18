// @vitest-environment jsdom
/** Issue 106 part 3: the «План» layer's landmarks, cell names, player lines, field keys and journal. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PlanLayer } from './PlanLayer.tsx';
import { fieldLabels, playerLine } from './planModel.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  board: [
    { kind: 'start' },
    { kind: 'property', group: 'A', indexInGroup: 0 },
    { kind: 'property', group: 'A', indexInGroup: 1 },
    { kind: 'property', group: 'A', indexInGroup: 2 },
    { kind: 'infra', infraIndex: 0 },
    { kind: 'event' },
  ],
  groups: { A: { price: 100, baseRent: 10, levelPrice: 100 } },
  groupRentMultiplier: 2,
  levelRentMultipliers: [5, 15, 40],
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  upgradeSaleBp: 5000,
  mortgageBp: 5000,
  jailFine: 50,
  passStartBonus: 200,
} as unknown as Config;

type Cell = State['cells'][number];
const state = {
  status: 'playing',
  round: 3,
  turn: { seat: 1 },
  seats: [
    { seat: 0, cash: 900, role: 'logist', status: 'active', position: 2, jailPasses: 0 },
    { seat: 1, cash: 1450, role: null, status: 'active', position: 2, jailPasses: 0 },
    { seat: 2, cash: 0, role: null, status: 'bankrupt', position: 0, jailPasses: 0 },
  ],
  cells: [null, 1, 1, 1, null, null].map(
    (owner, index) => ({ index, owner, level: index === 2 ? 1 : 0, mortgage: null }) as Cell,
  ),
  globalEvent: null,
} as unknown as State;

const text = { t: createTranslator('uk'), locale: 'uk' as const, skin: null };

describe('plan model (texts §7, §4.52)', () => {
  it('names cells by the one template, «ти» first among those here', () => {
    const cells = fieldLabels(state, config, 0, text);
    expect(cells).toHaveLength(6);
    expect(cells[0]).toBe('0. Роздоріжжя, старт, +200 за прохід');
    expect(cells[2]).toMatch(/^2\. 2, група A, власник 2, рівень 1: 1, рента \d+; тут: ти, 2$/);
    expect(cells[4]).toBe('4. 4, інфраструктура, вільно');
  });

  it('writes a player line with role, cash, capital, spare time and turn', () => {
    expect(playerLine(state, config, 0, 250_000, text)).toMatch(
      /^1, .+, готівка 900, капітал 900, запас 4:10$/,
    );
    expect(playerLine(state, config, 1, undefined, text)).toMatch(/, ходить$/);
    expect(playerLine(state, config, 2, undefined, text)).toMatch(/, вибув$/);
  });
});

describe('PlanLayer (UX v2 §7.1)', () => {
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

  const render = (journal: { id: number; text: string }[] = []) =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <PlanLayer
            state={state}
            config={config}
            you={0}
            timers={null}
            zapas={new Map()}
            skin={null}
            journal={journal}
          />
        </I18nProvider>,
      ),
    );

  it('has the landmarks in order, each named by its heading, and a field without list semantics', () => {
    render();
    const sections = [...host.querySelectorAll('section')];
    expect(
      sections.map(
        (s) => document.getElementById(s.getAttribute('aria-labelledby') ?? '')?.textContent,
      ),
    ).toEqual(['Стан партії', 'Гравці', 'Поле', 'Журнал']);
    const field = host.querySelector('[data-testid="plan-field"]');
    expect(field?.getAttribute('role')).toBe('group');
    expect(field?.querySelector('ul, ol, li')).toBeNull();
    expect(host.textContent).toContain('Раунд 3');
    expect(host.textContent).toContain('Подій ще не було');
  });

  it('moves focus along the field with arrows, Home and End (roving tabindex)', () => {
    render();
    const buttons = () => [
      ...host.querySelectorAll<HTMLButtonElement>('[data-testid="plan-field"] button'),
    ];
    expect(buttons().map((b) => b.tabIndex)).toEqual([0, -1, -1, -1, -1, -1]);
    act(() => buttons()[0]?.focus());
    const key = (k: string) =>
      act(() =>
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key: k, bubbles: true }),
        ),
      );
    key('ArrowRight');
    expect(document.activeElement).toBe(buttons()[1]);
    key('ArrowLeft');
    key('ArrowLeft');
    expect(document.activeElement).toBe(buttons()[5]);
    key('Home');
    expect(document.activeElement).toBe(buttons()[0]);
    key('End');
    expect(document.activeElement).toBe(buttons()[5]);
    expect(buttons()[5]?.tabIndex).toBe(0);
  });

  it('lists the journal newest first', () => {
    render([
      { id: 2, text: 'Рента → 2: 20' },
      { id: 1, text: 'Твій хід' },
    ]);
    expect(
      [...host.querySelectorAll('[data-testid="plan-journal"] li')].map((li) => li.textContent),
    ).toEqual(['Рента → 2: 20', 'Твій хід']);
  });
});
