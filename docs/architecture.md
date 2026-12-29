# Architecture

Source of truth: docs/product/spec.md §16 (v9) and the ADRs in [docs/adr/](adr/README.md). This page is a map; on conflict the spec wins.

## Packages
| Package | Role | May import |
| --- | --- | --- |
| engine | Pure rules state machine: (state, action) → state + events | nothing |
| protocol | Zod schemas of room messages, spectator projection | engine |
| bots | Bot players, 3 levels | engine, protocol |
| table | One match at a table, no network and no Node: match, timers, bots in seats, messages per viewer (З980) | engine, protocol, bots |
| server | Colyseus rooms, journal + snapshots, RNG, auth, DB | engine, protocol, bots, table, skins |
| client | React UI + PixiJS board, DOM "Plan" layer for screen readers | engine, protocol, skins; bots/advice only in src/advice (З970) |
| skins | Versioned skin packs: JSON manifest + Zod schema + assets, CI validates and publishes to CDN | nothing |

## Match flow
1. Client sends an action with a client action id (idempotent). Room validates the Zod schema, frame ≤16 KB, token bucket 10/s burst 20.
2. Room adds system randomness (dice + spare die, shuffles, role offers, timeouts) as system actions; engine never generates it.
3. Engine applies the action in memory; room appends it to the journal and writes a snapshot in one transaction, sequentially and without blocking the reply.
4. State is split into public and server-only parts; events pass the same spectator projection as state.

## Persistence and recovery
- Append-only action journal + snapshot per action; match stores the engine version, disputes replay with that version.
- matches table with owner machine and 10 s lease; optimistic locking on journal writes; SIGTERM → snapshot + SERVER_MOVING; client returns by matchId + session.
- Without Neon: in-memory buffer up to 5 min, then match pauses; new matches don't start.
- Deploy: active matches finish on the old machine; forced client update only between matches.

## Conformance
Python reference engine (tools/reference-engine, R9-2) exports golden replays (action journal + expected states). The TS engine must reproduce them exactly. Golden replays are committed and protected from agent edits.

## Hosting
Colyseus in Docker on Fly.io (one machine, EU region), web on Cloudflare Pages, skins on R2 + CDN, Neon in the same region, Upstash Redis for presence. Cost caps per spec §16 (D80).

## Decisions (ADR)
See [docs/adr/](adr/README.md): stack and hosting (0001), Electron for Steam (0002), action protocol and journal (0003), GSAP animation (0004), payments (0005).
Still open: device spikes of MVP step 1 (#8 weak Android, #11 iOS Safari), web merchant of record (Pasha, before the shop), regions and multi-machine switch (after load test).
