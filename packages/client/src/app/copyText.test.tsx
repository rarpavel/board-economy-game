// @vitest-environment jsdom
/** Spec §25 З671 (D931): every «Копіювати» works where the Clipboard API is refused, as in Android's WebView. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { copyText } from './copyText.ts';

let button: HTMLButtonElement;
beforeEach(() => {
  button = document.createElement('button');
  document.body.append(button);
  button.focus();
});
afterEach(() => {
  document.body.replaceChildren();
  Reflect.deleteProperty(document, 'execCommand');
  Reflect.deleteProperty(navigator, 'clipboard');
});

function clipboard(writeText: (text: string) => Promise<void>): void {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}
function command(result: () => boolean): string[] {
  const selected: string[] = [];
  const value = (): boolean => {
    const f = document.activeElement as HTMLTextAreaElement;
    selected.push(f.value.slice(f.selectionStart, f.selectionEnd));
    return result();
  };
  Object.defineProperty(document, 'execCommand', { configurable: true, value });
  return selected;
}

it('uses the Clipboard API where it is allowed', async () => {
  const writeText = vi.fn(() => Promise.resolve());
  clipboard(writeText);
  const selected = command(() => true);
  expect(await copyText('K7M2QX')).toBe(true);
  expect(writeText).toHaveBeenCalledWith('K7M2QX');
  expect(selected).toEqual([]);
});

it('refused or missing: copies a selection, leaves nothing behind and keeps the focus', async () => {
  const selected = command(() => true);
  expect(await copyText('one')).toBe(true);
  clipboard(() => Promise.reject(new DOMException('denied', 'NotAllowedError')));
  expect(await copyText('two')).toBe(true);
  expect(selected).toEqual(['one', 'two']);
  expect(document.querySelector('textarea')).toBeNull();
  expect(document.activeElement).toBe(button);
});

it('says so when nothing copies', async () => {
  command(() => false);
  expect(await copyText('x')).toBe(false);
  command(() => {
    throw new Error('no');
  });
  expect(await copyText('x')).toBe(false);
  expect(document.querySelector('textarea')).toBeNull();
});
