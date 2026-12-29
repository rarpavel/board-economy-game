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
  'skin.island': '/skins/island/1.3.0/',
  'skin.fantasy': '/skins/fantasy/1.1.0/',
  'skin.space': '/skins/space/1.1.0/',
  'skin.steam': '/skins/steam/1.1.0/',
  'skin.reef': '/skins/reef/1.1.0/',
};

/** Fields in a starry sky or on the sea bed (`environment.surround` in their pack), known before the pack has loaded. */
const NO_WAVES: ReadonlySet<string> = new Set(['skin.space', 'skin.reef']);

/** Whether the sea is heard under a match on this field (З551). */
export const hasSea = (skin: string): boolean => !NO_WAVES.has(skin);

const KEY = 'rl.roomSkin';
/** «Випадкове» (spec §25 З740): '1' while the field in `KEY` was drawn, not picked, and the next match draws again. */
const RANDOM_KEY = 'rl.roomSkinRandom';

/** URL of the pack that draws a room skin, the default pack when this client has none for it. */
export function packUrl(skin: string, packs: Readonly<Record<string, string>> = PACKS): string {
  return Object.hasOwn(packs, skin) ? (packs[skin] ?? DEV_SKIN_URL) : DEV_SKIN_URL;
}

/** Every pack this client can ask for: what a build that carries its packs needs (scripts/app-bundle.ts, З922). */
export const packUrls = (): readonly string[] => [...new Set(Object.values(PACKS))];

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

/** A field picked by name: it also ends «Випадкове». */
export function setRoomSkinPref(
  skin: string,
  storage: Pick<Storage, 'setItem'> = deviceStorage(),
): void {
  store(skin, false, storage);
}

function store(skin: string, random: boolean, storage: Pick<Storage, 'setItem'>): void {
  try {
    storage.setItem(KEY, skin);
    storage.setItem(RANDOM_KEY, random ? '1' : '0');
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

/** The fields everyone has and this client can draw, in catalogue order: what the picker offers. */
export function freeFields(
  catalogue: readonly CosmeticItem[] = COSMETICS,
  packs: Readonly<Record<string, string>> = PACKS,
): readonly string[] {
  return catalogue
    .filter((i) => i.class === 'skin' && i.source.kind === 'base' && drawable(i.id, packs))
    .map((i) => i.id);
}

export function randomFieldOn(storage: Pick<Storage, 'getItem'> = deviceStorage()): boolean {
  try {
    return storage.getItem(RANDOM_KEY) === '1';
  } catch {
    return false;
  }
}

const randomNow = (): boolean => randomFieldOn();

/** `randomFieldOn`, followed. */
export function useRandomField(): boolean {
  return useSyncExternalStore(onPref, randomNow);
}

/** A number in [0, 1) for a look only: nothing of a match depends on it. */
const chance = (): number => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32;

/**
 * «Випадкове» (З740): draws a field other than the current one and keeps it as the player's, so the hub shows it and
 * the room is asked for a plain field, the same for everyone in it. Returns the drawn field.
 */
export function drawRandomField(
  storage: Pick<Storage, 'getItem' | 'setItem'> = deviceStorage(),
  draw: () => number = chance,
  fields: readonly string[] = freeFields(),
  now: string = roomSkinPref(storage),
): string {
  const others = fields.filter((f) => f !== now);
  const skin = others[Math.floor(draw() * others.length)] ?? now;
  store(skin, true, storage);
  return skin;
}

/** What was tapped in the picker: a field by its id, or «Випадкове». */
export type FieldChoice = { readonly skin: string } | 'random';

/** Keeps the choice as the field of the player's matches and returns the field it means; `now` = the field on screen. */
export function pickField(choice: FieldChoice, now: string = roomSkinPref()): string {
  if (choice === 'random') return drawRandomField(undefined, undefined, undefined, now);
  setRoomSkinPref(choice.skin);
  return choice.skin;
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
