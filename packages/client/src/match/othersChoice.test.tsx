// @vitest-environment jsdom
/**
 * Round 2 fix H17 (UI game feel H3): another seat's choice card is a compact row (who, «думає…») without the art, the
 * text or the options; the own one keeps them. The bubble over a deciding bot's token follows the token.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { CardPanel } from './CardPanel.tsx';
import { ThinkingBubble } from './ThinkingBubble.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = createRulesetConfig(40, 3) as unknown as Config;
const deck = (config as unknown as { deck: { id: string; effect: { type: string } }[] }).deck;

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

const choiceSession = (me: number): RoomSession => {
  const card = deck.find((c) => c.effect.type === 'choice');
  if (card === undefined) throw new Error('no choice card');
  return {
    ...emptySession('m'),
    welcome: { config, seat: me },
    state: {
      cardChoice: { seat: 1, cardId: card.id, disabled: [] },
      globalEvent: null,
      round: 2,
      seq: 7,
      seats: [{ seat: 1, cash: 900 }],
      cells: [],
    } as unknown as State,
  } as unknown as RoomSession;
};

const panel = (s: RoomSession): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <CardPanel session={s} send={() => {}} drawn={null} />
      </I18nProvider>,
    ),
  );

describe("another seat's choice card (round 2 fix H17)", () => {
  it('is a compact row: who and «думає…», no art, text or options', () => {
    panel(choiceSession(0));
    const card = host.querySelector('[data-testid="choice-card"]');
    expect(card).not.toBeNull();
    expect(card?.querySelector('.choice-top')).toBeNull();
    expect(card?.querySelector('.who .thinking')?.textContent).toBe('думає…');
    expect(card?.querySelector('button')).toBeNull();
    expect(card?.querySelector('h3')?.textContent).not.toBe('');
  });

  it('stays full for the seat that chooses', () => {
    panel(choiceSession(1));
    const card = host.querySelector('[data-testid="choice-card"]');
    expect(card?.querySelector('.choice-top')).not.toBeNull();
    expect(card?.querySelector('.who')).toBeNull();
  });
});

describe('the thinking bubble (round 2 fix H17)', () => {
  it('stands at the token, in the board column, and hides without one', () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb));
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const wrap = createRef<HTMLDivElement>();
    let at: { x: number; y: number } | null = { x: 130, y: 90 };
    act(() =>
      root.render(
        <div ref={wrap}>
          <ThinkingBubble seat={2} locate={() => at} wrap={wrap} />
        </div>,
      ),
    );
    const bubble = host.querySelector<HTMLElement>('[data-testid="thinking-bubble"]');
    // jsdom lays nothing out: the column's box is at 0, 0.
    expect(bubble?.style.transform).toBe('translate(130px, 90px)');
    at = null;
    act(() => frames.shift()?.(0));
    expect(bubble?.style.visibility).toBe('hidden');
  });
});
