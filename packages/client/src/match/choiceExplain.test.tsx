// @vitest-environment jsdom
/**
 * Scenario audit r1 group 5 H3 and group 2 M3: each option of an event card says what it does («Зберегти: Довідка» →
 * what the pass is for; «Виставити власність» → who bids and what comes back), and the line about time names the
 * option it picks, only when a timer runs.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { CardPanel } from './CardPanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = createRulesetConfig(40, 3) as unknown as Config;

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

function show(cardId: string, withTimer: boolean): Element | null {
  const session = {
    ...emptySession('m'),
    welcome: { config, seat: 1 },
    timers: withTimer ? { deadlines: [{ scope: 'cardChoice', seat: 1, msLeft: 20_000 }] } : null,
    state: {
      cardChoice: { seat: 1, cardId, disabled: [] },
      globalEvent: null,
      round: 2,
      seq: 7,
      seats: [{ seat: 1, cash: 900 }],
      cells: [],
    } as unknown as State,
  } as unknown as RoomSession;
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <CardPanel session={session} send={() => {}} drawn={null} />
      </I18nProvider>,
    ),
  );
  return host.querySelector('[data-testid="choice-card"]');
}

describe('event card options say what they do', () => {
  it('«Юристка»: the pass option says what a pass is for', () => {
    const card = show('14', true);
    const notes = [...(card?.querySelectorAll('.choice-option .hint') ?? [])].map(
      (n) => n.textContent,
    );
    expect(notes[0]).toMatch(/виводить із «.+» без штрафу/);
    expect(notes[1]).toMatch(/^Банк дасть \d+/);
  });

  it('the time line names the option and is gone without timers', () => {
    expect(show('14', true)?.querySelector('[data-testid="choice-default"]')?.textContent).toMatch(
      /^Час мине: обереться «.+»$/,
    );
    expect(show('14', false)?.querySelector('[data-testid="choice-default"]')).toBeNull();
  });

  it('«Торги на площі»: who bids and what comes back', () => {
    const card = show('7', true);
    expect(card?.querySelector('.choice-option .hint')?.textContent).toMatch(
      /інші торгуються, тобі виручка і бонус банку/,
    );
  });
});
