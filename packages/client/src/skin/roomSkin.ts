/**
 * The board skin of a room (issues 117 and 119, UX v2 §4.2): the player picks a field in «Скіни → Поле» («Для твоїх
 * кімнат»), and when they host a room the client asks the room for it (`{ type: 'skin' }`). Everyone in the room gets
 * `roomSkin` and draws that pack. Kept on the device until the account preference of issue 116 exists on the server.
 *
 * Only a skin with a pack the client can draw is offered: a field the board would replace with another is not a
 * choice. A room skin without a pack here (an older bundle, a pack not yet shipped) falls back to the Ukrainian pack.
 */
import { COSMETICS, type CosmeticItem } from '@rollisle/skins';
import { useSyncExternalStore } from 'react';
import { deviceStorage } from '../app/storage.ts';
import { DEV_SKIN_URL } from './defaultPack.ts';

/** The room's skin until the host picks another (server PR for issue 117 decision 5). */
export const DEFAULT_ROOM_SKIN = 'skin.ua';

/** Pack directory by skin id (packages/skins/packs/<id>/<version>). */
const PACKS: Readonly<Record<string, string>> = {
  [DEFAULT_ROOM_SKIN]: DEV_SKIN_URL,
  'skin.island': '/skins/island/1.2.0/',
  'skin.fantasy': '/skins/fantasy/1.0.0/',
  'skin.space': '/skins/space/1.0.0/',
  'skin.steam': '/skins/steam/1.0.0/',
};

/** Fields that hang in a starry sky (`environment.surround` in their pack), known before the pack has loaded. */
const IN_SKY: ReadonlySet<string> = new Set(['skin.space']);

/** Whether the sea is heard under a match on this field (З551). */
export const hasSea = (skin: string): boolean => !IN_SKY.has(skin);

const KEY = 'rl.roomSkin';

/** URL of the pack that draws a room skin, the default pack when this client has none for it. */
export function packUrl(skin: string, packs: Readonly<Record<string, string>> = PACKS): string {
  return Object.hasOwn(packs, skin) ? (packs[skin] ?? DEV_SKIN_URL) : DEV_SKIN_URL;
}

/** Whether this client can draw the skin, so «Скіни → Поле» may offer it. */
export function drawable(skin: string, packs: Readonly<Record<string, string>> = PACKS): boolean {
  return Object.hasOwn(packs, skin);
}

/** The field chosen for the player's rooms; the default when unset, unreadable or no longer drawable. */
export function roomSkinPref(
  storage: Pick<Storage, 'getItem'> = deviceStorage(),
  packs: Readonly<Record<string, string>> = PACKS,
): string {
  try {
    const v = storage.getItem(KEY);
    return v !== null && drawable(v, packs) ? v : DEFAULT_ROOM_SKIN;
  } catch {
    return DEFAULT_ROOM_SKIN;
  }
}

export function setRoomSkinPref(
  skin: string,
  storage: Pick<Storage, 'setItem'> = deviceStorage(),
): void {
  try {
    storage.setItem(KEY, skin);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  for (const l of prefListeners) l();
}

const prefListeners = new Set<() => void>();
const onPref = (l: () => void): (() => void) => {
  prefListeners.add(l);
  return () => prefListeners.delete(l);
};
const prefNow = (): string => roomSkinPref();

/** `roomSkinPref`, followed: a field picked in «Скіни» is heard at once (spec §25 З580). */
export function useRoomSkinPref(): string {
  return useSyncExternalStore(onPref, prefNow);
}

/**
 * UX v2 «Повернення коштів», spec 129 decision 4: a field the player no longer has (refunded, charged back) stops being
 * the field of their rooms, so the next room they host does not ask for it. Base fields are everyone's. Returns the
 * field of the player's rooms after the check. `owned` comes from the server (`GET /api/items`).
 */
export function forgetUnowned(
  owned: readonly string[],
  storage: Pick<Storage, 'getItem' | 'setItem'> = deviceStorage(),
  catalogue: readonly CosmeticItem[] = COSMETICS,
  packs: Readonly<Record<string, string>> = PACKS,
): string {
  const skin = roomSkinPref(storage, packs);
  const base = catalogue.some((i) => i.id === skin && i.source.kind === 'base');
  if (base || owned.includes(skin)) return skin;
  setRoomSkinPref(DEFAULT_ROOM_SKIN, storage);
  return DEFAULT_ROOM_SKIN;
}

/** A solo start that asked the room for a skin and holds «Старт» until the room answers (`rejection` = the last one then). */
export interface SkinWait {
  readonly skin: string;
  readonly rejection: unknown;
}

/**
 * Whether a solo start may send «Старт»: nothing asked, the room took the skin (`roomSkin`), or it refused (a newer
 * `rejected`). The room checks ownership or the trial token in the DB, so a «Старт» sent at once would deal the match
 * on the default field (and spend the trial for nothing).
 */
export function skinAnswered(wait: SkinWait | null, roomSkin: string, rejection: unknown): boolean {
  return wait === null || roomSkin === wait.skin || rejection !== wait.rejection;
}
