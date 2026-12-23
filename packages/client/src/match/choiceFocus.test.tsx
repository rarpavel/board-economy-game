// @vitest-environment jsdom
/**
 * Scenario audit r2 group 7 M-4 (UX v2 §7.3, as the auction's З40): the player's own event-card choice takes free focus
 * to its heading, so the two options are the next Tab stops. Focus held elsewhere stays, no option takes focus, and
 * another player's choice never moves focus.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { CardPanel } from './CardPanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = createRulesetConfig(40, 3) as unknown as Config;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    f(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function show(me: number): Element | null {
  const session = {
    ...emptySession('m'),
    welcome: { config, seat: me },
    timers: { deadlines: [{ scope: 'cardChoice', seat: 1, msLeft: 20_000 }] },
    state: {
      cardChoice: { seat: 1, cardId: '14', disabled: [] },
      globalEvent: null,
      round: 2,
      seq: 7,
      seats: [
        { seat: 0, cash: 900 },
        { seat: 1, cash: 900 },
      ],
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

describe('own choice card takes free focus (scenario r2 g7 M-4)', () => {
  it('free focus moves to the heading, not to an option', () => {
    const card = show(1);
    const at = document.activeElement;
    expect(at?.closest('h3')).not.toBeNull();
    expect(card?.contains(at)).toBe(true);
    expect(at?.tagName).not.toBe('BUTTON');
  });

  it('focus in a field elsewhere stays', () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    show(1);
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  it("another player's choice leaves focus alone", () => {
    show(0);
    expect(document.activeElement).toBe(document.body);
  });
});
