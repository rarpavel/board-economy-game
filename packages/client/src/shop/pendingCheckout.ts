/**
 * Scenario audit g6 H2-M1/H2-M2: a payment still «обробляється» when the player leaves the return page. «Скіни» knows
 * it on this device: the item's «Купити» waits instead of offering a second payment, and the screen asks the server
 * until the purchase settles, so «Предмет з'явиться сам» comes true without leaving the screen.
 */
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
    const v = JSON.parse(localStorage.getItem(PENDING_CHECKOUT_KEY) ?? 'null') as Partial<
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
  localStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify(p));
}

export function clearPending(): void {
  localStorage.removeItem(PENDING_CHECKOUT_KEY);
}
