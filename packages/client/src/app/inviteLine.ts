/** The waiting room's line after friends were invited to it from the hub or from the room itself. */
import type { MessageKey } from '../i18n/i18n.ts';
import type { RoomInviteResult } from '../net/friends.ts';

/** `nick`: absent for a friend called from their row in the room, null when the hub does not know it. */
export interface InvitedFriend {
  readonly userId: string;
  readonly nick?: string | null;
}

export interface InviteLine {
  readonly key: MessageKey;
  readonly nick?: string;
}

/**
 * Clarity audit r2 menus L7: from the hub the line names who was invited (З730: everyone the invite reached; the
 * others keep «Запросити» in the room). Backlog C21 (З469): from the waiting room the friend's own row says it in
 * the button's place, so no second line far from it. With no invite sent it says why the first one was not.
 */
export function inviteLineOf(
  answers: readonly { readonly nick?: string | null | undefined; readonly r: RoomInviteResult }[],
): InviteLine | null {
  const sent = answers.filter(({ r }) => 'ok' in r);
  if (sent.length > 0) {
    if (sent.every(({ nick }) => nick === undefined)) return null;
    const nicks = sent.flatMap(({ nick }) => (typeof nick === 'string' ? [nick] : []));
    return nicks.length < sent.length
      ? { key: 'ui.friends.invited' }
      : { key: 'ui.friends.invitedTo', nick: nicks.join(', ') };
  }
  const first = answers[0]?.r;
  if (first === undefined || 'ok' in first) return null;
  return {
    key:
      first.refused === 'inMatch'
        ? 'ui.friends.err.inMatch'
        : first.refused === 'notFriends'
          ? 'ui.friends.err.notFriends'
          : 'ui.hub.noConnection',
  };
}
