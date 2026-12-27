// @vitest-environment jsdom
/** Clarity audit r4 M14 (spec §25 З442): one rule sentence in view, the rest under «Коли партія йде в лігу». */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { League } from './League.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.setItem('rollisle.session', 'tok');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
});
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await act(async () => Promise.resolve());
};

describe('league rules fold', () => {
  it('the counting rules sit folded under their own summary', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      Response.json({
        tab: 'week',
        rows: [],
        linkToCompete: false,
        resetsAt: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    );
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <League fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const more = host.querySelector<HTMLDetailsElement>('[data-testid=league-more]');
    expect(more?.open).toBe(false);
    expect(more?.querySelector('summary')?.textContent).toBe('Коли партія йде в лігу');
    expect(more?.querySelector('[data-testid=league-counts]')?.textContent).toContain(
      'Партія йде в лігу',
    );
    const rule = host.querySelector('[data-testid=league-rule]');
    expect(rule?.closest('details')).toBeNull();
  });
});
