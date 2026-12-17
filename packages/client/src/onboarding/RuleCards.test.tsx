// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { RuleCards } from './RuleCards.tsx';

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

const heading = (): string | null | undefined => host.querySelector('h2')?.textContent;
const button = (name: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === name);

describe('rule cards in the waiting room (#95 decision 6)', () => {
  it('four cards with «Назад» / «Далі», «Готово» on the last closes them', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <RuleCards limit={40} />
        </I18nProvider>,
      ),
    );
    expect(heading()).toBe('Мета');
    expect(host.textContent).toContain('Партія йде 40 хв за годинником.');
    expect(button('Назад')).toBeUndefined();
    act(() => button('Далі')?.click());
    expect(heading()).toBe('Група');
    act(() => button('Назад')?.click());
    expect(heading()).toBe('Мета');
    act(() => button('Далі')?.click());
    act(() => button('Далі')?.click());
    act(() => button('Далі')?.click());
    expect(heading()).toBe('Обмін');
    expect(button('Далі')).toBeUndefined();
    act(() => button('Готово')?.click());
    expect(host.querySelector('[data-testid="rule-card"]')).toBeNull();
  });
});
