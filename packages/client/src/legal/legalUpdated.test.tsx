// @vitest-environment jsdom
/** Spec §25 З513: the hub tells once about a new version of the legal texts, with its date and links. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { Locale } from '../i18n/i18n.ts';
import { LegalUpdated } from './LegalUpdated.tsx';
import { LEGAL_VERSION } from './links.ts';
import { LEGAL_SEEN_KEY, legalAccepted } from './seen.ts';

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
});
const show = (locale: Locale = 'uk', hidden = false): Element | null => {
  act(() => root.unmount());
  root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale={locale}>
        <LegalUpdated hidden={hidden} />
      </I18nProvider>,
    ),
  );
  return host.querySelector('[data-testid="legal-updated"]');
};

it('names the date and links both texts in the player’s language', () => {
  const uk = show();
  const day = new Intl.DateTimeFormat('uk', { dateStyle: 'long', timeZone: 'UTC' });
  expect(uk?.textContent).toContain(day.format(new Date(LEGAL_VERSION)));
  expect(uk?.textContent).not.toContain('\u0001');
  expect([...(uk?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'))).toEqual([
    'https://ralevio.com/uk/terms/',
    'https://ralevio.com/uk/privacy/',
  ]);
  expect(show('en')?.querySelector('a')?.getAttribute('href')).toBe('https://ralevio.com/terms/');
});

it('goes with «Зрозуміло» for good; an older version read before does not count', () => {
  localStorage.setItem(LEGAL_SEEN_KEY, '2026-01-01');
  expect(show()).not.toBeNull();
  act(() => host.querySelector<HTMLElement>('[data-testid="legal-updated-ok"]')?.click());
  expect(host.querySelector('[data-testid="legal-updated"]')).toBeNull();
  expect(show()).toBeNull();
});

it('waits while hidden, without counting as read', () => {
  expect(show('uk', true)).toBeNull();
  expect(show()).not.toBeNull();
});

it('the first launch accepts the version in force, not one announced for later', () => {
  const day = Date.parse(LEGAL_VERSION);
  legalAccepted(localStorage, day - 1);
  expect(localStorage.getItem(LEGAL_SEEN_KEY)).toBeNull();
  legalAccepted(localStorage, day);
  expect(show()).toBeNull();
});
