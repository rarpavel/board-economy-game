// @vitest-environment jsdom
/**
 * Scenario audit r1 group 5 H5: the board says «Карантин документів» and «Довідка», the glossary said only «Затримка»
 * and «пропуск»; «Як грати» sat last in the match menu.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HowToPlay } from './HowToPlay.tsx';
import { MatchMenu } from '../match/MatchMenu.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  document.documentElement.dataset['motion'] = 'none';
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete document.documentElement.dataset['motion'];
});

const byTestId = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe('glossary names what the board shows', () => {
  it('«Затримка» also says «Карантин документів» and «Довідка»', () => {
    act(() => root.render(<HowToPlay />));
    act(() => document.querySelector<HTMLButtonElement>('.how-to-play button')?.click());
    const row = byTestId('gloss-board-11')?.textContent ?? '';
    expect(row).toContain('Карантин документів');
    expect(row).toContain('Довідка');
  });

  it('a term the board does not rename gets no extra line', () => {
    act(() => root.render(<HowToPlay />));
    act(() => document.querySelector<HTMLButtonElement>('.how-to-play button')?.click());
    // «Ярмарок» is the same on the Ukrainian board.
    expect(byTestId('gloss-board-12')).toBeNull();
  });

  it('«Як грати» comes first in the match menu', () => {
    act(() =>
      root.render(
        <MatchMenu
          config={null}
          playing
          running
          withLabels
          onSurrender={() => undefined}
          onLeave={() => undefined}
        />,
      ),
    );
    act(() => byTestId('menu-open')?.click());
    const sheet = byTestId('match-menu');
    const how = sheet?.querySelector('[data-testid="how-to-play"]');
    const others = [...(sheet?.querySelectorAll('.rl-set-card, section, fieldset') ?? [])].filter(
      (el) => how !== null && how !== undefined && !el.contains(how),
    );
    expect(how).toBeTruthy();
    expect(others.length).toBeGreaterThan(0);
    for (const el of others) {
      // how precedes every other settings block
      expect(
        (how as Node).compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });
});
