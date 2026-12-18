// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HintMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { CardHint } from './CardHint.tsx';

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

const render = (hint: HintMessage | null, cardKey: string): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <CardHint hint={hint} concept="L01" cardKey={cardKey} />
      </I18nProvider>,
    ),
  );
const line = (): string | null | undefined =>
  host.querySelector('[data-testid="card-hint"]')?.textContent;

describe('on-card hints (#96, D61)', () => {
  it('shows the text on the first card only, while it stays open', () => {
    const l01: HintMessage = { type: 'hint', concept: 'L01', params: {} };
    render(l01, 'buy:3');
    expect(line()).toBe('Купи, і рента з інших піде тобі');
    render(l01, 'buy:3');
    expect(line()).toBe('Купи, і рента з інших піде тобі');
    render(l01, 'buy:6');
    expect(line()).toBeUndefined();
  });

  it('another concept or no hint shows nothing', () => {
    render({ type: 'hint', concept: 'L02', params: {} }, 'buy:3');
    expect(line()).toBeUndefined();
    render(null, 'buy:3');
    expect(line()).toBeUndefined();
  });
});
