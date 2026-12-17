# ADR 0005: Payments: per-platform billing behind one entitlements table

- Status: Accepted 17.12.2026 for the architecture (spec v9 D71–D73, D77, D210). The web merchant-of-record provider is **not chosen**: it is a money and legal decision for Pasha, made together with the legal entity before the shop starts (D210, §16a).
- Spec: §16a, §16в (step 8, release table); D71, D72, D73, D77, D165, D191, D210.

## Context
The original ADR left payments open until the monetisation model. Spec v9 settled the model: cosmetic items only, no in-game currency (Р4-К6), shop behind a feature flag in MVP, prices later.

## Decision
- **One catalogue, one `entitlements` table**: account, item, source, platform, transaction, status (D72). Items work everywhere the store rules allow (D73).
- **Billing per platform** (D73): web via a merchant of record, Steam via Steam microtransactions, iOS via StoreKit IAP, Android via Play Billing.
- **Server-to-server confirmation only**: the client never grants an item; the server verifies the receipt/webhook and writes the entitlement. Refund or chargeback revokes the item (D72).
- **Purchase needs a linked account** (not a guest) (D72). 14-day withdrawal: consent checkbox at checkout (D77). 13–17 defaults: no purchase offer on the results screen (D191).
- **Behind a feature flag** (D71). While off, the shop button "Хочу цей скін" logs an analytics event. Entitlements and that event ship before billing (D210).
- Each provider sits behind one server-side `BillingProvider` adapter (verify purchase, handle webhook, refund) so the entitlements code does not depend on a vendor.

## Not decided here (owner: Pasha, MVP step 8)
- Web MoR provider and contract, legal entity, VAT handling, prices. Asked together with the lawyer consultation (§16a, Р7-П3).

## Consequences
- DB schema for `entitlements` is ask-first (AGENTS.md) and is designed in its own issue.
- No payment SDK is added before the provider is chosen.
