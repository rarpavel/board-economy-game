/**
 * Scenario audit g6 H2-M1/H2-M2: a payment still «обробляється» when the player leaves the return page. «Скіни» knows
 * it on this device: the item's «Купити» waits instead of offering a second payment, and the screen asks the server
 * until the purchase settles, so «Предмет з'явиться сам» comes true without leaving the screen.
 */
import { deviceStorage } from '../app/storage.ts';

export const PENDING_CHECKOUT_KEY = 'rl.pendingCheckout';
/** After this the page stops trusting the mark (the provider expires its checkout well before). */
export const PENDING_MAX_MS = 60 * 60 * 1000;

export interface PendingCheckout {
  readonly checkoutId: string;
  readonly itemId: string;
  readonly since: number;
}

export function pendingCheckout(now: number): PendingCheckout | null {
  try {
    const v = JSON.parse(deviceStorage().getItem(PENDING_CHECKOUT_KEY) ?? 'null') as Partial<
      Record<keyof PendingCheckout, unknown>
    > | null;
    if (
      v === null ||
      typeof v.checkoutId !== 'string' ||
      typeof v.itemId !== 'string' ||
      typeof v.since !== 'number' ||
      now - v.since > PENDING_MAX_MS
    )
      return null;
    return { checkoutId: v.checkoutId, itemId: v.itemId, since: v.since };
  } catch {
    return null;
  }
}

export function markPending(p: PendingCheckout): void {
  deviceStorage().setItem(PENDING_CHECKOUT_KEY, JSON.stringify(p));
}

/** Clears the mark of this checkout only: another purchase that settles leaves a still-open one waiting. */
export function clearPending(checkoutId: string): void {
  const p = pendingCheckout(0);
  if (p?.checkoutId === checkoutId) deviceStorage().removeItem(PENDING_CHECKOUT_KEY);
}
