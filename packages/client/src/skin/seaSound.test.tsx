// @vitest-environment jsdom
/** З551: the sea is heard under a match on every field but those in the sky, from the room's skin, before its pack loads. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { SkinManifest } from '@rollisle/skins';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession } from '../net/session.ts';
import { MatchScreen } from '../screens/MatchScreen.tsx';
import { hasSea } from './roomSkin.ts';

const heard: (boolean | undefined)[] = [];
vi.mock(import('../board/boardEvents.ts'), async (original) => {
  const real = await original();
  return {
    ...real,
    useBoardEvents: (options: Parameters<typeof real.useBoardEvents>[0]) => {
      heard.push(options.sea);
      return real.useBoardEvents(options);
    },
  };
});
vi.mock('../board/BoardCanvas.tsx', () => ({ BoardCanvas: () => null }));
vi.mock(import('./loadSkin.ts'), async (original) => ({
  ...(await original()),
  loadSkin: () => new Promise(() => {}),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  },
);

it('agrees with the surround of every pack', () => {
  const packs = join(process.cwd(), '../skins/packs');
  for (const id of readdirSync(packs))
    for (const version of readdirSync(join(packs, id))) {
      const file = join(packs, id, version, 'manifest.json');
      const pack = SkinManifest.parse(JSON.parse(readFileSync(file, 'utf8')));
      expect([id, hasSea(`skin.${id}`)]).toEqual([
        id,
        (pack.environment?.surround ?? 'sea') === 'sea',
      ]);
    }
});

it.each([
  ['skin.space', false],
  ['skin.ua', true],
])('a match on %s: sea %s from the first render', (roomSkin, sea) => {
  heard.length = 0;
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <MatchScreen
          session={{ ...emptySession('m'), roomSkin }}
          feed={() => () => {}}
          send={() => {}}
          onImBack={() => {}}
          onLeave={() => {}}
        />
      </I18nProvider>,
    ),
  );
  act(() => root.unmount());
  expect(new Set(heard)).toEqual(new Set([sea]));
});
