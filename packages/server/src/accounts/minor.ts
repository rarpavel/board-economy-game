/**
 * D191, spec 121: a player is 13–17 until `minorUntil` (the first day of the month after the 18th birthday month, set
 * at sign-in from the age gate, the stricter value kept by the merge). The conservative defaults until the lawyer
 * answers (#123) live in `minorPolicy`, so that answer changes one place.
 */
export function isMinor(
  user: { minorUntil?: Date | string | null | undefined },
  now: Date,
): boolean {
  return user.minorUntil != null && new Date(user.minorUntil) > now;
}

/** Spec 121 decision 1: what differs for 13–17. The client gets only these flags (`GET /api/me`), never an age. */
export interface MinorPolicy {
  /** #120: the push ask card may appear by itself (else only from Settings). */
  readonly pushAutoAsk: boolean;
  /** #100, D244: analytics are consent-only for everyone. */
  readonly analyticsDefault: 'off';
  /** #119: the results showcase offer. */
  readonly purchaseOfferInResults: boolean;
  /** Spec 129 decision 8: buying at all (off for 13–17 until the lawyer answers). */
  readonly purchaseAllowed: boolean;
  /** #110: `user` = the player's switch; `off-locked` = off and the row is absent. */
  readonly onlineStatus: 'user' | 'off-locked';
  /** Decision 6: `nudge.*` texts, the hub guest banner, the league summary push. */
  readonly nudges: boolean;
  /** Decision 7: minutes of continuous play before the break reminder; null = none. */
  readonly breakReminderMin: number | null;
}

export const ADULT_POLICY: MinorPolicy = {
  pushAutoAsk: true,
  analyticsDefault: 'off',
  purchaseOfferInResults: true,
  purchaseAllowed: true,
  onlineStatus: 'user',
  nudges: true,
  breakReminderMin: null,
};

export const MINOR_POLICY: MinorPolicy = {
  pushAutoAsk: false,
  analyticsDefault: 'off',
  purchaseOfferInResults: false,
  purchaseAllowed: false,
  onlineStatus: 'off-locked',
  nudges: false,
  breakReminderMin: 90,
};

export function minorPolicy(
  user: { minorUntil?: Date | string | null | undefined },
  now: Date,
): MinorPolicy {
  return isMinor(user, now) ? MINOR_POLICY : ADULT_POLICY;
}
