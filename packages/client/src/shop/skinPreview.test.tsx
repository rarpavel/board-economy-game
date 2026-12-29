// @vitest-environment jsdom
/**
 * UI redesign S8 (plan H10): «Скіни» shows tiles with previews instead of rows of raw keys; the base pawn set and dice
 * are «Стандартний» and read as chosen while nothing is worn (a refunded item drops out of the server's appearance).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COSMETICS } from '@rollisle/skins';
import { environment } from '@rollisle/skins/packs/island/1.2.1/manifest.json';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Skins } from '../screens/Skins.tsx';
import { packUrl } from '../skin/roomSkin.ts';
import { fieldColors } from './SkinPreview.tsx';
import { skinRows, type ShopView } from './skinRows.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('field previews', () => {
  it('take the island pack the client loads, and the design tokens for the rest', () => {
    expect(packUrl('skin.island')).toContain('/1.2.1/');
    expect(fieldColors('skin.island').water).toBe(environment.water);
    expect(fieldColors('skin.ua').water).toBe('var(--island-water)');
    expect(fieldColors('skin.test').group('A')).toBe('var(--group-a)');
  });
});

describe('standard look', () => {
  const view = (worn: ShopView['worn']): ShopView => ({
    owned: [],
    wanted: [],
    worn,
    shopEnabled: false,
    prices: null,
  });

  it('is chosen while nothing is worn, and not once another set is', () => {
    expect(skinRows('pawnSet', view({}))[0]).toMatchObject({
      item: { id: 'pawnSet.base' },
      state: { kind: 'chosen' },
    });
    expect(skinRows('diceMaterial', view({}))[0]?.state.kind).toBe('chosen');
    const owned = {
      ...view({ pawnSet: 'pawnSet.island-crafts' }),
      owned: ['pawnSet.island-crafts'],
    };
    const rows = skinRows('pawnSet', owned);
    expect(rows.find((r) => r.item.id === 'pawnSet.base')?.state.kind).toBe('choose');
    expect(rows.find((r) => r.item.id === 'pawnSet.island-crafts')?.state.kind).toBe('chosen');
  });
});

describe('«Скіни» tiles', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    localStorage.clear();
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

  const fetchFn = vi.fn<typeof fetch>(async (url) => {
    const u = String(url);
    if (u.endsWith('/api/config')) return Response.json({ shopEnabled: false });
    if (u.endsWith('/api/items')) return Response.json({ owned: [], wanted: [] });
    return Response.json({ appearance: {} });
  });

  const render = async () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Skins onBack={() => {}} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    for (let i = 0; i < 8; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
  };
  const tab = (name: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => b.textContent === name);

  it('every tab shows a preview per item and no raw catalogue key', async () => {
    await render();
    for (const name of ['Поле', 'Фішки', 'Кубики']) {
      act(() => tab(name)?.click());
      const cards = [...host.querySelectorAll('.skin-card')];
      expect(cards.length, name).toBeGreaterThan(0);
      for (const card of cards) {
        expect(card.querySelector('svg.skin-preview'), name).not.toBeNull();
        const title = card.querySelector('.skin-card-name')?.textContent ?? '';
        expect(
          COSMETICS.some((i) => i.id === title),
          title,
        ).toBe(false);
      }
    }
  });

  it('names the base set «Стандартний», chosen and marked', async () => {
    await render();
    act(() => tab('Фішки')?.click());
    const base = host.querySelector('[data-item="pawnSet.base"]');
    expect(base?.querySelector('.skin-card-name')?.textContent).toBe('Стандартний');
    expect(base?.hasAttribute('data-selected')).toBe(true);
    expect(base?.textContent).toContain('Обрано');
  });

  it('the panel is labelled by the selected tab', async () => {
    await render();
    const panel = host.querySelector('[role=tabpanel]');
    const label = panel?.getAttribute('aria-labelledby') ?? '';
    expect(host.querySelector(`[id="${label}"]`)?.textContent).toBe('Поле');
    expect(host.querySelector('[role=tabpanel] [data-testid=skins-list]')).not.toBeNull();
  });
});
