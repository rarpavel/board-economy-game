// @vitest-environment jsdom
/** Scenario audit r3 g5 L-7: less than a day to the reset says only the hours. */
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

describe('league reset countdown', () => {
  for (const [locale, text] of [
    ['uk', 'До скидання 22 год'],
    ['en', 'Resets in 22 h'],
  ] as const)
    it(`under a day: hours only (${locale})`, async () => {
      const fetchFn = vi.fn<typeof fetch>(async () =>
        Response.json({
          tab: 'week',
          rows: [],
          linkToCompete: false,
          resetsAt: new Date(Date.now() + 22.5 * 3_600_000).toISOString(),
        }),
      );
      act(() =>
        root.render(
          <I18nProvider locale={locale}>
            <League fetchFn={fetchFn} />
          </I18nProvider>,
        ),
      );
      await flush();
      expect(host.querySelector('[data-testid=league-resets]')?.textContent).toBe(text);
    });
});
