/**
 * Scenario audit r2 group 6 L7: «Спробувати ще» after a failed payment goes back to that item's buy card, not just to
 * «Скіни». The return page marks the item on this device; «Скіни» opens its card once, then forgets the mark.
 */
import { deviceStorage } from '../app/storage.ts';

export const RETRY_BUY_KEY = 'rl.retryBuy';
/** Scenario audit r5 g6 L-3: a payment cancelled on the payment page; «Скіни» says once that no money was taken. */
export const BUY_CANCELLED_KEY = 'rl.buyCancelled';

export function markBuyCancelled(): void {
  try {
    deviceStorage().setItem(BUY_CANCELLED_KEY, '1');
  } catch {
    // Storage off: «Скіни» opens as before.
  }
}

/** True once after a cancelled payment: reading the mark removes it. */
export function takeBuyCancelled(): boolean {
  try {
    const v = deviceStorage().getItem(BUY_CANCELLED_KEY);
    deviceStorage().removeItem(BUY_CANCELLED_KEY);
    return v === '1';
  } catch {
    return false;
  }
}

export function markRetryBuy(itemId: string): void {
  try {
    deviceStorage().setItem(RETRY_BUY_KEY, itemId);
  } catch {
    // Storage off: «Скіни» opens as before.
  }
}

/** The item to reopen, once: reading the mark removes it. */
export function takeRetryBuy(): string | null {
  try {
    const id = deviceStorage().getItem(RETRY_BUY_KEY);
    deviceStorage().removeItem(RETRY_BUY_KEY);
    return id !== null && id.length > 0 && id.length <= 64 ? id : null;
  } catch {
    return null;
  }
}
