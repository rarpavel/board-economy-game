// @vitest-environment jsdom
/** Spec §25 З921: a phone shell that follows the theme hears the choice, and the system's theme is offered in it. */
import { afterEach, expect, it, vi } from 'vitest';
import { setTheme, tellShell, themeChoicesHere } from './theme.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('a shell that follows the theme hears the choice, and the system is offered', () => {
  const rollisleTheme = vi.fn();
  vi.stubGlobal('Capacitor', {});
  expect(themeChoicesHere()).toEqual(['light', 'dark']);
  vi.stubGlobal('rollisleTheme', rollisleTheme);
  expect(themeChoicesHere()).toEqual(['light', 'dark', 'system']);
  tellShell();
  setTheme('system');
  expect(rollisleTheme.mock.calls).toEqual([['light'], ['system']]);
});
