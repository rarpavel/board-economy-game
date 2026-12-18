// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRulesetConfig } from '@rollisle/engine';
import { HINT_BUDGET_MS, type HintMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { RoomSession } from '../net/session.ts';
import { HintCard } from './HintCard.tsx';
import { onHintAction, type HintAction } from './hintAction.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const session = (hint: HintMessage | null, status = 'playing'): RoomSession =>
  ({
    hint,
    welcome: { config: createRulesetConfig(40, 4) },
    state: { status },
  }) as unknown as RoomSession;

const render = (s: RoomSession): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <HintCard session={s} />
      </I18nProvider>,
    ),
  );

const card = (): Element | null => host.querySelector('[data-testid="hint"]');
const l08: HintMessage = { type: 'hint', concept: 'L08', params: { cell: 1, amount: 35 } };

describe('hint card (#96)', () => {
  it('shows the line while playing and hides after the hint budget', () => {
    render(session(l08));
    expect(card()?.getAttribute('data-concept')).toBe('L08');
    act(() => vi.advanceTimersByTime(HINT_BUDGET_MS));
    expect(card()).toBeNull();
  });

  it('no card outside play or for on-card concepts', () => {
    render(session(l08, 'finished'));
    expect(card()).toBeNull();
    render(session({ type: 'hint', concept: 'L01', params: {} }));
    expect(card()).toBeNull();
  });

  it('the button asks the panel to open and closes the card', () => {
    const got: HintAction[] = [];
    const off = onHintAction((a) => got.push(a));
    render(session(l08));
    act(() => host.querySelector('button')?.click());
    off();
    expect(got).toEqual([{ kind: 'property', cell: 1 }]);
    expect(card()).toBeNull();
  });
});
