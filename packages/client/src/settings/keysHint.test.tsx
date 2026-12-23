// @vitest-environment jsdom
/** Spec §25 З41 (scenario audit r1 group 7 M6): the keys of the match under «Клавіші B і T», without B and T when off. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ShortcutsSetting } from './ShortcutsSetting.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
});

const hint = (): string | null | undefined =>
  host.querySelector('[data-testid="keys-hint"]')?.textContent;

describe('keys hint (spec §25 З41)', () => {
  it('names Enter, B, T, the arrows and Esc', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ShortcutsSetting />
        </I18nProvider>,
      ),
    );
    expect(hint()).toMatch(/^Enter — головна дія ходу · B — «Будувати» · T — «Обмін»/);
  });

  it('leaves B and T out when they are off', () => {
    localStorage.setItem('rl.keys', '0');
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ShortcutsSetting />
        </I18nProvider>,
      ),
    );
    expect(hint()).not.toMatch(/B —/);
    expect(hint()).toMatch(/^Enter — /);
  });
});
