// @vitest-environment jsdom
/** Issue 106 decisions 3, 5 and F8: Enter, B, T and the focus at «Твій хід». */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { focusMainOnTurn, onMatchKey } from './matchKeys.ts';

let main: HTMLButtonElement;
let build: HTMLButtonElement;
let trade: HTMLButtonElement;
let other: HTMLButtonElement;
let off: HTMLButtonElement;
let input: HTMLInputElement;
const clicks: string[] = [];

beforeEach(() => {
  document.body.innerHTML = `
    <section class="action-bar"><button class="rl-cta rl-cta-md" id="main">Кинути</button></section>
    <button data-key="build" id="build">Будувати</button>
    <button data-key="trade" id="trade">Обмін</button>
    <button id="other">Інше</button>
    <button id="off" aria-disabled="true">Вимкнена</button>
    <input id="input" />`;
  const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  [main, build, trade, other, off] = ['main', 'build', 'trade', 'other', 'off'].map((id) =>
    get<HTMLButtonElement>(id),
  ) as [
    HTMLButtonElement,
    HTMLButtonElement,
    HTMLButtonElement,
    HTMLButtonElement,
    HTMLButtonElement,
  ];
  input = get<HTMLInputElement>('input');
  clicks.length = 0;
  for (const b of [main, build, trade, other, off])
    b.addEventListener('click', () => clicks.push(b.id));
});
afterEach(() => {
  document.body.innerHTML = '';
});

const press = (target: Element, init: KeyboardEventInit, shortcuts = true): boolean => {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(e, 'target', { value: target });
  return onMatchKey(e, document, { shortcuts });
};

describe('Enter (F3)', () => {
  it('off a control, or on a spent button of the action bar, is the main action', () => {
    expect(press(document.body, { key: 'Enter' })).toBe(true);
    const spent = document.createElement('button');
    spent.setAttribute('aria-disabled', 'true');
    document.querySelector('.action-bar')?.append(spent);
    expect(press(spent, { key: 'Enter' })).toBe(true);
    expect(clicks).toEqual(['main', 'main']);
  });

  it('on a disabled control elsewhere does nothing (spec §25 З10, scenario r1 g7 H4)', () => {
    expect(press(off, { key: 'Enter' })).toBe(false);
    // A decision card's disabled button in the bar (the jail card's «Сплатити» with no money) does not roll either.
    const card = document.createElement('div');
    card.className = 'rl-card';
    const pay = document.createElement('button');
    pay.setAttribute('aria-disabled', 'true');
    card.append(pay);
    document.querySelector('.action-bar')?.append(card);
    expect(press(pay, { key: 'Enter' })).toBe(false);
    expect(clicks).toEqual([]);
  });

  it('on an enabled control is that control (left to the browser), and nothing while a modal is open', () => {
    expect(press(other, { key: 'Enter' })).toBe(false);
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    expect(press(document.body, { key: 'Enter' })).toBe(false);
    expect(clicks).toEqual([]);
  });

  it('does nothing without an enabled main action', () => {
    main.setAttribute('aria-disabled', 'true');
    expect(press(document.body, { key: 'Enter' })).toBe(false);
  });
});

describe('B and T (2.1.4)', () => {
  it('B puts focus on «Будувати» once its panel is shown (scenario r1 g7 M5)', async () => {
    press(document.body, { code: 'KeyB' });
    await new Promise((r) => requestAnimationFrame(r));
    expect(document.activeElement).toBe(build);
  });

  it('press «Будувати» and «Обмін» by code, on any layout', () => {
    expect(press(document.body, { key: 'и', code: 'KeyB' })).toBe(true);
    expect(press(document.body, { key: 't', code: 'KeyT' })).toBe(true);
    expect(clicks).toEqual(['build', 'trade']);
  });

  it('are silent when switched off, inside an input, with a modifier or on a disabled button', () => {
    expect(press(document.body, { code: 'KeyB' }, false)).toBe(false);
    expect(press(input, { code: 'KeyB' })).toBe(false);
    expect(press(document.body, { code: 'KeyB', ctrlKey: true })).toBe(false);
    build.setAttribute('aria-disabled', 'true');
    expect(press(document.body, { code: 'KeyB' })).toBe(false);
    expect(clicks).toEqual([]);
  });
});

describe('focus at «Твій хід» (F8)', () => {
  it('moves to the main action from the body or the action bar', () => {
    (document.activeElement as HTMLElement | null)?.blur();
    expect(focusMainOnTurn(document)).toBe(true);
    expect(document.activeElement).toBe(main);
  });

  it('stays where the player is anywhere else', () => {
    other.focus();
    const spy = vi.spyOn(main, 'focus');
    expect(focusMainOnTurn(document)).toBe(false);
    expect(document.activeElement).toBe(other);
    expect(spy).not.toHaveBeenCalled();
  });
});
