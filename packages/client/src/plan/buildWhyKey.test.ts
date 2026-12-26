// @vitest-environment jsdom
/**
 * Scenario audit r2 group 7 L-8: B on a «Будувати» that cannot open (no full group) takes focus to the button, whose
 * description says why; nothing is pressed. Switched-off keys and typing stay silent.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { onMatchKey } from './matchKeys.ts';

let build: HTMLButtonElement;
let input: HTMLInputElement;
let clicks = 0;

beforeEach(() => {
  document.body.innerHTML = `
    <button data-key="build" id="build" aria-disabled="true" aria-describedby="build-why">Будувати</button>
    <p id="build-why">Будувати можна, коли вся група твоя</p>
    <input id="input" />`;
  build = document.getElementById('build') as HTMLButtonElement;
  input = document.getElementById('input') as HTMLInputElement;
  clicks = 0;
  build.addEventListener('click', () => (clicks += 1));
});
afterEach(() => {
  document.body.innerHTML = '';
});

const press = (target: Element, shortcuts = true): boolean => {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code: 'KeyB' });
  Object.defineProperty(e, 'target', { value: target });
  return onMatchKey(e, document, { shortcuts });
};

describe('B on a «Будувати» that cannot open (scenario r2 g7 L-8)', () => {
  it('focuses the button with its reason and presses nothing', () => {
    expect(press(document.body)).toBe(false);
    expect(document.activeElement).toBe(build);
    expect(clicks).toBe(0);
  });

  it('stays silent when keys are off or the player is typing', () => {
    press(document.body, false);
    expect(document.activeElement).not.toBe(build);
    input.focus();
    press(input);
    expect(document.activeElement).toBe(input);
  });
});
