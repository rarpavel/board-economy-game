/**
 * D191: a player is 13–17 until `minorUntil` (set at sign-in from the age gate, kept by the merge). Stub of the
 * #121 policy helper: #121 replaces the callers' checks with its `minorPolicy`.
 */
export function isMinor(
  user: { minorUntil?: Date | string | null | undefined },
  now: Date,
): boolean {
  return user.minorUntil != null && new Date(user.minorUntil) > now;
}
