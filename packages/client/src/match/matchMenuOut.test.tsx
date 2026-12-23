// @vitest-environment jsdom
/**
 * Scenario audit r1 group 2 H5: a seat that surrendered sees «Вийти» explained for someone already out, not the
 * warning «за тебе гратиме бот, місце останнє» meant for a player who still plays.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchMenu } from './MatchMenu.tsx';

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
const button = (scope: ParentNode, name: string): HTMLButtonElement | undefined =>
  [...scope.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);

function askLeave(out: boolean): () => void {
  const onLeave = vi.fn();
  act(() =>
    root.render(
      <MatchMenu
        config={null}
        playing={!out}
        running
        out={out}
        onSurrender={() => {}}
        onLeave={onLeave}
      />,
    ),
  );
  act(() => byTestId('menu-open')?.click());
  const menu = byTestId('match-menu');
  expect(menu).not.toBeNull();
  if (out) expect(button(menu as HTMLElement, 'Здатися')).toBeUndefined();
  act(() => button(menu as HTMLElement, 'Вийти')?.click());
  return onLeave;
}

describe('MatchMenu for a seat that is out', () => {
  it('«Вийти» says the place stays and the game goes on', () => {
    const onLeave = askLeave(true);
    const confirm = byTestId('match-confirm');
    expect(confirm?.textContent).toContain('Ти вже поза грою');
    expect(confirm?.textContent).not.toContain('за тебе гратиме бот');
    act(() => byTestId('match-confirm-confirm')?.click());
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('a player who still plays keeps the warning', () => {
    askLeave(false);
    expect(byTestId('match-confirm')?.textContent).toContain('за тебе гратиме бот');
  });
});
