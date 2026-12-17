# ADR 0003: Room action protocol and journal format

- Status: Accepted 17.12.2026 (recommended option, accepted on Pasha's delegation). The action set itself is normative in docs/product/engine-draft.md §3; this ADR fixes the wire and journal envelope.
- Spec: §16; D12, D18, D55, D57, D83–D85, D108, D231, D259.

## Context
The original ADR left "protocol and action format" open until the first engine code. Since then spec v9 and engine-draft v9 fixed the action union (player actions + `SYS_*` system actions), idempotency and limits. What remained open is the envelope and where each part lives.

## Decision
1. **Two layers.**
   - `engine` defines `Action` as a TypeScript discriminated union on `type`, exactly as engine-draft §3: player actions (`ROLL`, `BUY`, `BID`, `BUILD_BASKET`, …) and system actions (`SYS_START`, `SYS_DICE`, `SYS_TIMEOUT`, …). `engine` imports nothing, including Zod.
   - `protocol` defines Zod schemas for every client → room message and every room → client message, and the spectator projection. Client messages are player intents only; a client can never send a `SYS_*` action (schema rejects it).
2. **Client message envelope**: `{ clientActionId: string (UUID), seatId, action }`. The room dedups by `clientActionId` per seat (D18, D57): a repeat returns the earlier result and is not applied again.
3. **Room-side pipeline**: Zod parse → frame ≤16 KB and token bucket 10/s, burst 20 → `engine.canApply` → room adds randomness generated ahead (e.g. `ROLL` + `SYS_DICE` become one merged `ROLL{dice, spare}` action, D108) → `engine.apply` → journal. Handlers are wrapped in try/catch; any error is a rejected action with a reject code from engine-draft §3.1, never a thrown exception (D83).
4. **Journal entry**: `{ matchId, seq, engineVersion, actor: seatId | 'system', clientActionId?, action, at }`. `seq` is assigned by the room, strictly increasing, with optimistic locking on write. `at` is metadata for ops only; `engine` never reads it. The merged action (with its randomness) is what is stored, so replay needs no seed.
5. **Outbound**: state patches via Colyseus schema for the public part; engine events are sent after the same per-viewer projection as state (D84). Deck order, RNG, spare dice, auction passes and others' trade offers are never sent.
6. **Versioning**: `protocol` exports `PROTOCOL_VERSION`; the room refuses a join with an incompatible version and the client asks to update, between matches only (D164).

## Alternatives rejected
- Zod schemas inside `engine`: breaks the rule that `engine` imports nothing.
- Client sends system actions or dice: breaks authority and D12.
- Separate journal entries for `ROLL` and `SYS_DICE`: allows a state where a roll waits for the room; D108 merges them.

## Consequences
- Golden replays from the Python reference engine use the same journal action shapes; conformance tests feed them to `engine` directly.
- Changes to `packages/protocol` are ask-first (AGENTS.md); a new message needs a Zod schema and limit coverage (REVIEW.md).
- Test: "spectator traffic dump has no forbidden keys" (D84).
