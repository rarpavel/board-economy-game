// @vitest-environment jsdom
/**
 * Safety audit r1 H4 (D320): the age question names no threshold, and the «not for you» screen shows no threshold,
 * no retry date and a line for parents with the operator address. The 24-hour mark itself stays (age.test.ts).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { en } from '../i18n/en.ts';
import { uk } from '../i18n/uk.ts';
import { OPERATOR_EMAIL } from '../legal/links.ts';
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

it('the blocked screen: no threshold, no date, the address for parents', () => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <AgeBlocked />
      </I18nProvider>,
    ),
  );
  const text = host.textContent ?? '';
  expect(text).toContain(uk['onb.age.blocked']);
  expect(text).toContain(OPERATOR_EMAIL);
  // Neither the age nor a retry date: the screen has no digits except in the address.
  expect(text.replace(OPERATOR_EMAIL, '')).not.toMatch(/\d/u);
});

it('no copy before or after the age step names an age', () => {
  for (const dict of [uk, en]) {
    for (const key of ['onb.age.why', 'onb.age.blocked', 'onb.age.parents'] as const) {
      const line = dict[key];
      expect(line).toBeDefined();
      expect(line).not.toMatch(/\d/u);
    }
  }
});
