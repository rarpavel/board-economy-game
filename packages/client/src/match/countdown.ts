/** Countdown to a server deadline (engine-draft §5, D85): `msLeft` is relative, and the client ends ~300 ms early. */
export const EARLY_MS = 300;

/** Milliseconds left at `now`, for a deadline received with `msLeft` at `receivedAt` (same clock). */
export function msRemaining(msLeft: number, receivedAt: number, now: number): number {
  return Math.max(0, msLeft - EARLY_MS - (now - receivedAt));
}

/** Fraction of the ring still full, 0–1. */
export function ringFraction(remaining: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, remaining / total));
}
