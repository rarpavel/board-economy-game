// @vitest-environment jsdom
/** Safety audit r1 H5 (D321): Settings → «Допомога» writes to the operator with a subject and says what to include. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { HelpSetting } from './HelpSetting.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('«Допомога»: a mail row to the operator with a subject, and the nick with its tag to give', () => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <HelpSetting />
      </I18nProvider>,
    ),
  );
  expect(host.textContent).toContain('Допомога');
  const href = host.querySelector('[data-testid="help-write"]')?.getAttribute('href') ?? '';
  expect(href.startsWith(`mailto:${OPERATOR_EMAIL}?subject=`)).toBe(true);
  expect(decodeURIComponent(href.split('subject=')[1] ?? '')).toBe('Rollisle: допомога');
  expect(host.querySelector('[data-testid="help-note"]')?.textContent).toContain('тегом');
});
