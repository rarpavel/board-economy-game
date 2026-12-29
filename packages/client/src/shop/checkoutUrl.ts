/** The address of CheckoutReturn, apart from it: the hub reads it at once and loads that screen only when it is on. */
export const CHECKOUT_PATH = /^\/shop\/checkout\/([0-9a-f-]{36})\/?$/;

export function checkoutFromUrl(pathname: string): string | null {
  return CHECKOUT_PATH.exec(pathname)?.[1] ?? null;
}
