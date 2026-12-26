// @vitest-environment jsdom
/**
 * Round 2 u4 M2: the buy card says what the number next to the price is («рівень за 50», the price of a level) and shows
 * the word «Рента» over the rent tiles, not only as the list's accessible name.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { BuyCard } from './BuyCard.tsx';
import { buyCardModel } from './buyCard.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = createRulesetConfig(40, 3) as unknown as Config;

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

describe('buy card texts (round 2 u4 M2)', () => {
  it('names the level price and shows «Рента» over the tiles', () => {
    const model = buyCardModel(config, 3, null, 'uk');
    if (model === null) throw new Error('no model for cell 3');
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <BuyCard model={model} />
        </I18nProvider>,
      ),
    );
    const card = host.querySelector('[data-testid="buy-card"]');
    expect(card?.querySelector('.rl2-prop-price .note')?.textContent).toBe(
      `Вільний · рівень коштує ${model.levelPrice ?? 0}`,
    );
    const cap = card?.querySelector('.rl2-tiles-cap');
    expect(cap?.textContent).toBe('Рента');
    expect(cap?.getAttribute('aria-hidden')).toBe('true');
    expect(cap?.nextElementSibling?.matches('ul.rl2-tiles')).toBe(true);
    expect(card?.querySelector('ul.rl2-tiles')?.getAttribute('aria-label')).toBe('Рента');
  });
});
