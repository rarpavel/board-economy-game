// @vitest-environment jsdom
/** Round-2 audit H7 (u1 H6): the HUD avatar wears the role's portrait from the pack, and cash shows the coin. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from '@rollisle/skins';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { SkinArtProvider, type SkinImageUrl } from '../skin/SkinArt.tsx';
import { PlayerPanel } from './PlayerPanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Vitest runs from packages/client. */
const skin = SkinManifest.parse(
  JSON.parse(
    readFileSync(join(process.cwd(), '../skins/packs/island/1.1.0/manifest.json'), 'utf8'),
  ),
);
const urls: SkinImageUrl = (id) => Promise.resolve(`blob:${id}`);

describe('player faces', () => {
  it('a seat with a role shows its portrait; one without keeps the seat number; cash has the coin', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const state = {
      status: 'playing',
      turn: null,
      seats: [
        { seat: 0, cash: 300, role: 'builder', status: 'active' },
        { seat: 1, cash: 500, role: null, status: 'active' },
      ],
    } as unknown as State;
    await act(async () => {
      root.render(
        <I18nProvider locale="uk">
          <SkinArtProvider imageUrl={urls}>
            <PlayerPanel state={state} you={0} skin={skin} />
          </SkinArtProvider>
        </I18nProvider>,
      );
      await Promise.resolve();
    });
    const faces = [...host.querySelectorAll('.rl-av .face')];
    expect(faces[0]?.querySelector('img')?.getAttribute('src')).toBe(
      `blob:${skin.roles.builder.portrait}`,
    );
    expect(faces[1]?.querySelector('img')).toBeNull();
    expect(faces[1]?.textContent).toBe('2');
    const cash = host.querySelectorAll('[data-testid="cash"]');
    expect(cash[0]?.querySelector('.rl2-coin')).not.toBeNull();
    expect(cash[0]?.textContent).toBe('300');
    act(() => root.unmount());
    host.remove();
  });
});
