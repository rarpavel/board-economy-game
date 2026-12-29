// @vitest-environment jsdom
/** З781: English comes as a file of its own; the screen keeps its language until the file is here, or goes back to it. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Fresh modules: the setup file of the tests puts the English texts in at once. */
async function fresh() {
  vi.resetModules();
  const i18n = await import('./i18n.ts');
  const loader = await import('./loadLocale.ts');
  const settings = await import('./localeSettings.ts');
  return { ...i18n, ...loader, ...settings };
}

let root: Root | null = null;
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['uk-UA']);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

it('has English only once its file came, and asks for it once', async () => {
  const m = await fresh();
  expect(m.localeReady('uk')).toBe(true);
  expect(m.localeReady('en')).toBe(false);
  expect(m.createTranslator('en')('ui.crash.reload')).toBe('Перезавантажити');
  await m.loadLocale('en');
  expect(m.localeReady('en')).toBe(true);
  expect(m.createTranslator('en')('ui.crash.reload')).toBe('Reload');
  const again = vi.fn();
  await m.loadLocale('en', again);
  expect(again).not.toHaveBeenCalled();
});

it('tries again after a dropped request, then says that it did not come', async () => {
  const m = await fresh();
  const load = vi.fn().mockRejectedValue(new Error('offline'));
  await expect(m.loadLocale('en', load, [0])).rejects.toThrow('offline');
  expect(load).toHaveBeenCalledTimes(2);
  expect(m.localeReady('en')).toBe(false);
});

async function screen(m: Awaited<ReturnType<typeof fresh>>, load: () => Promise<void>) {
  const seen: string[] = [];
  function Probe() {
    seen.push(m.useShownLocale(load));
    return null;
  }
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root?.render(<Probe />));
  return seen;
}

it('keeps Ukrainian on screen until the English texts are here', async () => {
  const m = await fresh();
  let arrive: () => void = () => undefined;
  const load = () =>
    new Promise<void>((r) => {
      arrive = () => {
        m.addEnglish({});
        r();
      };
    });
  const seen = await screen(m, load);
  await act(async () => m.localeStore().set('en'));
  expect(seen.at(-1)).toBe('uk');
  await act(async () => arrive());
  expect(seen.at(-1)).toBe('en');
  await act(async () => m.localeStore().set('uk'));
  expect(seen.at(-1)).toBe('uk');
});

it('puts the choice back when the texts do not come', async () => {
  const m = await fresh();
  const seen = await screen(m, () => Promise.reject(new Error('offline')));
  await act(async () => m.localeStore().set('en'));
  expect(m.localeStore().get()).toBe('system');
  expect(seen).not.toContain('en');
});
