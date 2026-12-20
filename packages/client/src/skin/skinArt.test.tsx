// @vitest-environment jsdom
/**
 * #79 decision 1: the pack's card art and character portraits show in the DOM panels once the pack is loaded; the
 * placeholder, a missing file and a screen without a pack show nothing.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SkinManifest } from '@rollisle/skins';
import type { Config } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { RolePick } from '../match/RolePick.tsx';
import { SkinArt, SkinArtProvider, type SkinImageUrl } from './SkinArt.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Vitest runs from packages/client (jsdom rewrites import.meta.url to a dev-server path). */
const manifest = (version: string): SkinManifest =>
  SkinManifest.parse(
    JSON.parse(
      readFileSync(join(process.cwd(), `../skins/packs/island/${version}/manifest.json`), 'utf8'),
    ),
  );

const urls: SkinImageUrl = (id) => Promise.resolve(id === 'missing.svg' ? null : `blob:${id}`);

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

const show = async (imageUrl: SkinImageUrl | null, id: string): Promise<void> => {
  await act(async () => {
    root.render(
      <SkinArtProvider imageUrl={imageUrl}>
        <SkinArt id={id} className="card-art" />
      </SkinArtProvider>,
    );
    await Promise.resolve();
  });
};

describe('SkinArt', () => {
  it('shows a decorative image from the loaded pack', async () => {
    await show(urls, 'cards/1.svg');
    const img = host.querySelector('img.card-art');
    expect(img?.getAttribute('src')).toBe('blob:cards/1.svg');
    expect(img?.getAttribute('alt')).toBe('');
  });

  it('shows nothing for the placeholder, a file that does not load, or without a pack', async () => {
    await show(urls, 'placeholder/placeholder.svg');
    expect(host.querySelector('img')).toBeNull();
    await show(urls, 'missing.svg');
    expect(host.querySelector('img')).toBeNull();
    await show(null, 'cards/1.svg');
    expect(host.querySelector('img')).toBeNull();
  });

  it('puts each character portrait of island/1.1.0 on the role cards', async () => {
    const skin = manifest('1.1.0');
    const config = {
      roles: {
        builder: { id: 'builder', upgradeDiscountBp: 1500 },
        traveler: { id: 'traveler', passStartExtra: 30 },
      },
    } as unknown as Config;
    await act(async () => {
      root.render(
        <I18nProvider locale="uk">
          <SkinArtProvider imageUrl={urls}>
            <RolePick
              roles={['builder', 'traveler']}
              config={config}
              busy={false}
              newcomerRoom={false}
              skin={skin}
              deadline={null}
              onPick={() => undefined}
            />
          </SkinArtProvider>
        </I18nProvider>,
      );
      await Promise.resolve();
    });
    expect(
      [...host.querySelectorAll('img.role-portrait')].map((i) => i.getAttribute('src')),
    ).toEqual(['blob:roles/builder.svg', 'blob:roles/traveler.svg']);
  });
});
