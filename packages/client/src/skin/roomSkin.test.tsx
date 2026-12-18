// @vitest-environment jsdom
/** Issues 117/119 (UX v2 §4.2): the field of the player's rooms, the room's skin in the session and its pack. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { applyMessage, emptySession } from '../net/session.ts';
import { Skins } from '../screens/Skins.tsx';
import { DEV_SKIN_URL } from './loadSkin.ts';
import { DEFAULT_ROOM_SKIN, drawable, packUrl, roomSkinPref, setRoomSkinPref } from './roomSkin.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PACKS = { 'skin.ua': '/skins/ua/0.1.0/', 'skin.island': '/skins/island/1.0.0/' };

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  };
}

describe('room skin', () => {
  it('draws the pack of the room skin, the Ukrainian pack where the client has none', () => {
    expect(packUrl('skin.island', PACKS)).toBe('/skins/island/1.0.0/');
    expect(packUrl('skin.test', PACKS)).toBe(DEV_SKIN_URL);
    expect(packUrl('skin.ua')).toBe(DEV_SKIN_URL);
    expect(packUrl('skin.island')).toBe('/skins/island/1.0.0/');
    expect(packUrl('skin.test')).toBe(DEV_SKIN_URL);
    expect(drawable('skin.island', PACKS)).toBe(true);
    expect(drawable('skin.island')).toBe(true);
    expect(drawable('skin.test')).toBe(false);
  });

  it('keeps the field of the player rooms on the device, only a drawable one', () => {
    const storage = memory();
    expect(roomSkinPref(storage, PACKS)).toBe(DEFAULT_ROOM_SKIN);
    setRoomSkinPref('skin.island', storage);
    expect(roomSkinPref(storage, PACKS)).toBe('skin.island');
    // The pack went away (an older bundle): back to the default.
    expect(roomSkinPref(storage, { 'skin.ua': '/skins/ua/0.1.0/' })).toBe(DEFAULT_ROOM_SKIN);
    const broken = {
      getItem: (): string | null => {
        throw new Error('blocked');
      },
    };
    expect(roomSkinPref(broken, PACKS)).toBe(DEFAULT_ROOM_SKIN);
  });

  it('the session takes the room skin from roomSkin', () => {
    const s = emptySession('m1');
    expect(s.roomSkin).toBe('skin.ua');
    expect(applyMessage(s, { type: 'roomSkin', skin: 'skin.island' }).roomSkin).toBe('skin.island');
  });
});

describe('«Скіни → Поле»', () => {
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

  it('marks the field of the player rooms and offers «Обрати» for the island pack', async () => {
    const fetchFn = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith('/api/items')
        ? Response.json({ owned: [], wanted: [] })
        : Response.json({ appearance: {} }),
    );
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Skins onBack={() => {}} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    for (let i = 0; i < 5; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
    const row = (id: string) => host.querySelector(`[data-item="${id}"]`);
    expect(row('skin.ua')?.querySelector('[data-testid=skin-for-rooms]')?.textContent).toBe(
      '✓ Для твоїх кімнат',
    );
    const pick = row('skin.island')?.querySelector<HTMLButtonElement>('[data-testid=skin-pick]');
    expect(pick?.textContent).toBe('Обрати');
    act(() => pick?.click());
    expect(localStorage.getItem('rl.roomSkin')).toBe('skin.island');
    expect(row('skin.island')?.querySelector('[data-testid=skin-for-rooms]')).not.toBeNull();
    expect(row('skin.ua')?.querySelector('[data-testid=skin-pick]')).not.toBeNull();
  });
});
