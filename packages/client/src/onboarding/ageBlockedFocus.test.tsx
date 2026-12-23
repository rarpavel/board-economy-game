// @vitest-environment jsdom
/** Scenario audit r2 group 7 L-9: the «not for you» screen has a heading, and focus starts on it. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { uk } from '../i18n/uk.ts';
import { AgeBlocked } from './Onboarding.tsx';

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

it('the blocked screen is headed by its line and focus starts there', () => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <AgeBlocked />
      </I18nProvider>,
    ),
  );
  const h1 = host.querySelector('h1');
  expect(h1?.textContent).toBe(uk['onb.age.blocked']);
  expect(document.activeElement).toBe(h1);
});
