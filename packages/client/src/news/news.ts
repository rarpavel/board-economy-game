/**
 * What the hub's «Що нового» card can say (D67, spec §25 З720): newest first, only what the released game already has.
 * To add a line: one entry on top here, its text in docs/product/texts/ and both catalogues. The card shows the newest
 * three the player has not answered; an entry that is no longer news is simply deleted.
 */
import { deviceStorage } from '../app/storage.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import type { IconName } from '../ui/index.ts';

/** The hub screens a line can open. */
export type NewsTarget = 'skins' | 'settings' | 'profile' | 'challenges' | 'play';

export interface NewsItem {
  /** Remembered on the device: never reuse or rename one. */
  readonly id: string;
  readonly text: MessageKey;
  readonly icon: IconName;
  readonly to: NewsTarget;
}

export const NEWS: readonly NewsItem[] = [
  { id: 'offline-2912', text: 'ui.news.offline', icon: 'dice', to: 'play' },
  { id: 'boards-2912', text: 'ui.news.boards', icon: 'palette', to: 'skins' },
  { id: 'challenges-2912', text: 'ui.news.challenges', icon: 'flag', to: 'challenges' },
];

export const NEWS_SEEN_KEY = 'rl.newsSeen';
export const NEWS_MAX = 3;

/** Ids answered on this device; an unreadable value counts as none. */
export function seenNews(): readonly string[] {
  try {
    const v: unknown = JSON.parse(deviceStorage().getItem(NEWS_SEEN_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Adds `ids` and returns the whole list; ids of deleted entries are dropped. */
export function markNewsSeen(ids: readonly string[], news: readonly NewsItem[] = NEWS): string[] {
  const all = new Set([...seenNews(), ...ids]);
  const kept = news.map((n) => n.id).filter((id) => all.has(id));
  deviceStorage().setItem(NEWS_SEEN_KEY, JSON.stringify(kept));
  return kept;
}
