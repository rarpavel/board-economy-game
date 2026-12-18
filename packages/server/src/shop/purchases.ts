/**
 * Spec 129 part A (#237) decisions 3–4: web checkouts and the provider's webhooks. A webhook takes effect once: its
 * event id is recorded in the same transaction as the effect, and the checkout row is locked, so two events of one
 * session (a retried «paid», a refund racing it) apply one after the other. Rewards are never revoked (#119); only the
 * grant of the refunded transaction is.
 */
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import type { Tx } from '../accounts/delete.ts';
import { billingEvents, checkouts, entitlements, type CheckoutStatus } from '../db/schema.ts';
import type { BillingEvent, WebBillingProvider } from './billing.ts';
import { grant, revoke } from './entitlements.ts';

export interface StartCheckout {
  readonly userId: string;
  readonly itemId: string;
  readonly priceTier: string;
  readonly country: string | null;
  readonly locale: string;
  readonly waiverShown: boolean;
  readonly waiverAccepted: boolean;
  /** Where the provider sends the buyer back, for this checkout id. */
  readonly returnUrl: (checkoutId: string) => string;
}

/** Creates the provider's session first, then the row (a row without a session would hold the room for nothing). */
export async function startCheckout(
  db: Db,
  provider: WebBillingProvider,
  input: StartCheckout,
  now: Date,
): Promise<{ checkoutId: string; redirectUrl: string }> {
  const id = randomUUID();
  const session = await provider.createCheckout({
    userId: input.userId,
    itemId: input.itemId,
    priceTier: input.priceTier,
    country: input.country,
    locale: input.locale,
    returnUrl: input.returnUrl(id),
  });
  await db.insert(checkouts).values({
    id,
    userId: input.userId,
    itemId: input.itemId,
    provider: provider.name,
    providerSessionId: session.sessionId,
    country: input.country,
    waiverShown: input.waiverShown,
    waiverAcceptedAt: input.waiverShown && input.waiverAccepted ? now : null,
    createdAt: now,
  });
  return { checkoutId: id, redirectUrl: session.redirectUrl };
}

/** The waiting screen's view of the buyer's own checkout; null for someone else's or an unknown one. */
export async function checkoutOf(
  db: Db,
  userId: string,
  checkoutId: string,
): Promise<{ status: CheckoutStatus; itemId: string } | null> {
  const [row] = await db
    .select({ status: checkouts.status, itemId: checkouts.itemId })
    .from(checkouts)
    .where(and(eq(checkouts.id, checkoutId), eq(checkouts.userId, userId)));
  return row ?? null;
}

export type WebhookOutcome =
  | { readonly result: 'duplicate' | 'unknown' | 'ignored' }
  | {
      readonly result: 'granted' | 'duplicatePurchase' | 'revoked' | 'closed';
      readonly userId: string;
      readonly itemId: string;
      readonly checkoutId: string;
    };

/** Applies one verified event; idempotent by `(provider, eventId)`. */
export async function applyBillingEvent(
  db: Db,
  provider: string,
  event: BillingEvent,
  now: Date,
): Promise<WebhookOutcome> {
  return db.transaction(async (tx): Promise<WebhookOutcome> => {
    const fresh = await tx
      .insert(billingEvents)
      .values({ provider, eventId: event.eventId, kind: event.kind, receivedAt: now })
      .onConflictDoNothing()
      .returning({ eventId: billingEvents.eventId });
    if (fresh.length === 0) return { result: 'duplicate' };
    const [checkout] = await tx
      .select()
      .from(checkouts)
      .where(
        and(eq(checkouts.provider, provider), eq(checkouts.providerSessionId, event.sessionId)),
      )
      .for('update');
    if (checkout === undefined) {
      // Money may have moved for a session we never stored: leave a trace for a manual reconciliation.
      if (event.kind !== 'failed' && event.kind !== 'cancelled')
        console.error(
          'billing event for an unknown session',
          provider,
          event.kind,
          event.sessionId,
          event.eventId,
        );
      return { result: 'unknown' };
    }
    const who = { userId: checkout.userId, itemId: checkout.itemId, checkoutId: checkout.id };
    switch (event.kind) {
      case 'paid': {
        if (event.transactionId === null) return { result: 'ignored' };
        // A late «paid» after «failed» or «cancelled» still counts: the money was taken (UX «Оплата ще обробляється»).
        if (checkout.status !== 'paid') await close(tx, checkout.id, 'paid', now);
        if (await hasTransaction(tx, event.transactionId)) return { result: 'ignored' };
        const granted = await grant(
          tx,
          {
            userId: checkout.userId,
            itemId: checkout.itemId,
            source: 'purchase',
            platform: 'web',
            transactionId: event.transactionId,
          },
          now,
        );
        if (granted === 'granted') return { result: 'granted', ...who };
        // Paid for an item already owned (two tabs, or bought on another platform): keep the transaction as a revoked
        // row, so its later refund finds it, and flag it for a manual refund.
        await tx.insert(entitlements).values({
          userId: checkout.userId,
          itemId: checkout.itemId,
          source: 'purchase',
          platform: 'web',
          transactionId: event.transactionId,
          status: 'revoked',
          createdAt: now,
          revokedAt: now,
          revokeReason: 'duplicate_purchase',
        });
        console.error('duplicate purchase, refund by hand', provider, event.transactionId);
        return { result: 'duplicatePurchase', ...who };
      }
      case 'failed':
      case 'cancelled': {
        if (checkout.status !== 'open') return { result: 'ignored' };
        await close(tx, checkout.id, event.kind, now);
        return { result: 'closed', ...who };
      }
      case 'refunded':
      case 'chargeback': {
        if (event.transactionId === null) return { result: 'ignored' };
        const revoked = await revoke(tx, 'web', event.transactionId, event.kind, now);
        return revoked ? { result: 'revoked', ...who } : { result: 'ignored' };
      }
    }
  });
}

async function close(tx: Tx, id: string, status: CheckoutStatus, now: Date): Promise<void> {
  await tx.update(checkouts).set({ status, closedAt: now }).where(eq(checkouts.id, id));
}

/** A grant of this transaction exists (active or revoked): a second «paid» must not grant again after a refund. */
async function hasTransaction(tx: Tx, transactionId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: entitlements.id })
    .from(entitlements)
    .where(and(eq(entitlements.platform, 'web'), eq(entitlements.transactionId, transactionId)));
  return row !== undefined;
}
