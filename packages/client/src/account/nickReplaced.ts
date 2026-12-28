/**
 * Moderation replaced the player's nick (D335, D774): the texts by rule, and which replacement this device is done
 * with. «Профіль» keeps the note until the player picks a nick; the hub card goes with «Зрозуміло» or that new nick.
 */
import { deviceStorage } from '../app/storage.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import type { NickRule } from '../net/me.ts';

/** The replacement after which the player picked a new nick. */
export const NICK_SEEN_KEY = 'rl.nickReplacedSeen';
/** The replacement whose hub card the player closed. */
const CARD_SEEN_KEY = 'rl.nickReplacedCardSeen';

export const NICK_RULE_TEXT: Readonly<Record<NickRule, MessageKey>> = {
  insult: 'ui.profile.nickReplaced.insult',
  name: 'ui.profile.nickReplaced.name',
  ad: 'ui.profile.nickReplaced.ad',
  staff: 'ui.profile.nickReplaced.staff',
  other: 'ui.profile.nickReplaced.other',
};

export const nickPicked = (at: string): boolean => deviceStorage().getItem(NICK_SEEN_KEY) === at;
export const markNickPicked = (at: string): void => deviceStorage().setItem(NICK_SEEN_KEY, at);

export const nickCardClosed = (at: string): boolean =>
  nickPicked(at) || deviceStorage().getItem(CARD_SEEN_KEY) === at;
export const closeNickCard = (at: string): void => deviceStorage().setItem(CARD_SEEN_KEY, at);
