// @vitest-environment jsdom
/**
 * Clarity audit r2 menus H1 (D391): the «not for you» screen says the reason is the birth year and offers one way
 * out, a letter to support for a wrong year, still with no threshold and no date (D320).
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

it('names the birth year as the reason and links a letter to support', () => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <AgeBlocked />
      </I18nProvider>,
    ),
  );
  expect(host.querySelector('[data-testid="age-reason"]')?.textContent).toBe(uk['onb.age.reason']);
  const write = host.querySelector<HTMLAnchorElement>('[data-testid="age-write"]');
  expect(write?.textContent).toBe(uk['ui.help.write']);
  expect(write?.getAttribute('href')).toBe(
    `mailto:${OPERATOR_EMAIL}?subject=${encodeURIComponent(uk['onb.age.subject'])}`,
  );
  // Still no threshold and no date anywhere on the screen.
  expect((host.textContent ?? '').replace(OPERATOR_EMAIL, '')).not.toMatch(/\d/u);
});

it('the new lines name no age', () => {
  for (const dict of [uk, en])
    for (const key of ['onb.age.reason', 'onb.age.wrongYear', 'onb.age.subject'] as const)
      expect(dict[key]).not.toMatch(/\d/u);
});
