// @vitest-environment jsdom
/**
 * Legal audit 22.12 (privacy R2, consumer A6): the age step names the terms and the policy as links, and Settings →
 * «Документи» links all three texts in the player's language with the operator's address.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { Locale } from '../i18n/i18n.ts';
import { LegalSetting } from '../settings/LegalSetting.tsx';
import { AcceptTerms } from './AcceptTerms.tsx';
import { legalUrl, OPERATOR_EMAIL } from './links.ts';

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

/** The text a sighted player reads: without the screen-reader-only «new tab» hints. */
function visibleText(el: Element | null): string {
  const copy = el?.cloneNode(true) as Element | undefined;
  copy?.querySelectorAll('.visually-hidden').forEach((n) => n.remove());
  return copy?.textContent ?? '';
}

function show(node: React.ReactNode, locale: Locale): void {
  act(() => root.render(<I18nProvider locale={locale}>{node}</I18nProvider>));
}

describe('legal links', () => {
  it('urls follow the site: English at the root, Ukrainian under /uk/', () => {
    expect(legalUrl('terms', 'en')).toBe('https://ralevio.com/terms/');
    expect(legalUrl('privacy', 'uk')).toBe('https://ralevio.com/uk/privacy/');
  });

  it('the age step sentence carries both links in a new tab, with no marker left in the text', () => {
    show(<AcceptTerms />, 'uk');
    const p = host.querySelector('[data-testid="legal-accept"]');
    expect(visibleText(p)).toBe(
      'Продовжуючи, ти приймаєш Умови користування і Політику приватності.',
    );
    const links = [...(p?.querySelectorAll('a') ?? [])];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://ralevio.com/uk/terms/',
      'https://ralevio.com/uk/privacy/',
    ]);
    for (const a of links) {
      expect(a.target).toBe('_blank');
      expect(a.rel).toContain('noopener');
      expect(a.querySelector('.visually-hidden')?.textContent).toContain('новій вкладці');
    }
  });

  it('keeps the English word order', () => {
    show(<AcceptTerms />, 'en');
    const p = host.querySelector('[data-testid="legal-accept"]');
    expect(visibleText(p)).toBe(
      'By continuing, you accept the Terms of Service and the Privacy Policy.',
    );
    expect(p?.querySelector('a')?.getAttribute('href')).toBe('https://ralevio.com/terms/');
  });

<<<<<<< HEAD
  it('Settings → Документи links the terms, the policy, refunds and the licences, and names the operator', () => {
=======
  it('Settings → Документи links the terms, the policy and refunds, and names the operator', () => {
>>>>>>> origin/main
    show(<LegalSetting />, 'en');
    for (const doc of ['terms', 'privacy', 'refund'] as const) {
      const a = host.querySelector<HTMLAnchorElement>(`[data-testid="legal-${doc}"]`);
      expect(a?.getAttribute('href')).toBe(legalUrl(doc, 'en'));
      expect(a?.target).toBe('_blank');
    }
<<<<<<< HEAD
    expect(host.querySelector('[data-testid="legal-licenses"]')?.getAttribute('href')).toBe(
      '/third-party-notices.txt',
    );
=======
>>>>>>> origin/main
    const operator = host.querySelector('[data-testid="legal-operator"]');
    expect(operator?.textContent).toContain('Ralevio');
    expect(operator?.querySelector('a')?.getAttribute('href')).toBe(`mailto:${OPERATOR_EMAIL}`);
  });
});
