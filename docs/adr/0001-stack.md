# ADR 0001: Stack, hosting and testing

- Status: Accepted 15.12.2026 by Pasha; updated to spec v9 on 17.12.2026. Exact versions recorded on 29.12.2026; the device spikes (#8, #11) are still open.
- Spec: docs/product/spec.md §16, §16в; decisions D12, D18, D57, D80–D94, D108, D123, D164, D189, D217.

## Context
Online turn-based economic board game, web first, then Steam, then mobile (spec §16, D21). Rich board animations, themed skins with their own maps, solo developer with AI agents writing most code. Money, dice and trades cannot be trusted to the client.

## Decisions

| # | Area | Decision |
| --- | --- | --- |
| 1 | Client | TypeScript, React for UI, PixiJS (WebGL) for the board. One web build; Steam = Electron wrapper ([0002](0002-desktop-wrapper.md)), mobile = Capacitor wrapper |
| 2 | Server | Colyseus (Node/TS), authoritative. Rules in the pure `engine` package `(state, action) → state + events`, shared with client and bots |
| 3 | Data and auth | Neon Postgres, Drizzle ORM and migrations, Better Auth in the same Node process. Guest first; Google, Apple, email, Discord; Steam before the Steam release |
| 4 | Skins | Versioned packs in the repo (`packages/skins`): JSON manifest with a Zod schema + assets. CI validates, optimises and publishes to R2/CDN. Skin version is fixed at match start |
| 5 | Hosting | Colyseus + HTTP API in Docker on Fly.io (one EU machine at launch), web on Cloudflare Pages, skin assets on R2 + CDN, Neon in the same region, Upstash Redis for presence before the second machine (D123, D189) |
| 6 | Testing | Pyramid weighted to `engine`: Vitest unit, fast-check invariants, journal replay, golden-replay conformance against the Python reference engine, Colyseus room tests with bots, Playwright smoke. Load tests and visual regression before public launch |

### Why
- Web must be first-class for the web → Steam → mobile order; one TS codebase gives shared types and one `engine` for server, client and bots.
- PixiJS handles complex 2D animation without the weight of a game engine.
- Colyseus gives rooms, reconnect and state sync; Fly.io runs stateful WebSocket processes without own DevOps; R2 has no egress fees for heavy skin assets.
- Purchases, entitlements and ratings need SQL transactions; one session is checked by both the HTTP API and the room join.

### Alternatives rejected
- Client: Unity (heavy web build, licence risk), Godot (weaker web export and UI), React Native/Expo (weaker board animation and desktop).
- Server: own WebSocket server (rooms, reconnect, scaling by hand), Supabase realtime (timers and anti-cheat are awkward).
- Data: Supabase all-in-one (Steam login and Colyseus link via workarounds), Firebase (transactions on Firestore, lock-in).
- Hosting: Hetzner VPS (backups, TLS, monitoring on us), AWS/GCP (complexity, cost at start), Colyseus Cloud (lock-in).
- Skins: DB + CMS (can be added later over the same schema), bundled skins (every skin needs a store release).

## Consequences
- `engine` has no RNG, clock, timers or I/O (D12). Dice, shuffles, turn order, role offers, timeouts, auction and debt ends arrive as system actions from the room and are journaled; replay needs no seed. Randomness that may be needed mid-action is generated ahead (spare dice, discard order, D108). See [0003](0003-action-protocol.md).
- Randomness only via `crypto.randomInt` on the server; `Math.random` is forbidden by lint, χ² test in CI.
- All game arithmetic is integer (money, basis points, rounding per D1).
- Room state is split into public and server-only parts; deck order, RNG, auction passes and others' trade offers never reach clients. Cash is public (К5). Engine events pass the same spectator projection as state (D84).
- Persistence: append-only action journal + snapshot after every action in one transaction, written sequentially without blocking the reply; the match records the `engine` version and disputes replay with that version (D82, D217). Recovery by matchId + session; `matches` lease (10 s), fly-replay and Redis presence switch on before the second machine (D81, D189).
- Without Neon: in-memory buffer up to 5 min, then the match pauses; new matches don't start (D123).
- Deploy: active matches finish on the old machine; forced client update only between matches (D164).
- Cost control (D80, replaces the old "Fly spend limit" D41, which does not exist): machine count and size caps in fly.toml and CI, daily bill check with 50/80/100% alerts, auto scale-down to one machine at 150%, Neon and Cloudflare budget alerts.
- Better Auth with only the needed plugins, no implicit linking by email, versions from the lockfile, security updates within 48 h (D88). Apple Sign-In is required on iOS once other social logins exist.
- Ops (D92): daily pg_dump to R2 with a monthly restore test, Sentry, metrics and alerts, secrets only in CI and on the server.
- React and the PixiJS scene do not know about each other; both read the same client store. Performance on weak Android is checked in the step 1 spike.

## Pinned versions
Exact versions from `package.json` and `pnpm-lock.yaml` (checked 29.12.2026). An upgrade changes this table in the same PR.

| Package | Version | Spike result |
| --- | --- | --- |
| @colyseus/core, @colyseus/ws-transport, @colyseus/schema (server) / @colyseus/sdk (client) | 0.18.30, 0.18.5, 5.0.53 / 0.18.10 | Yes: match survives `kill -9` and clients rejoin by matchId with our seat token; Colyseus's own reconnection does not survive a restart, see [0006](0006-match-recovery-after-restart.md) |
| pixi.js (client) | 8.23.0 | Open: diorama on weak Android ≤5 MB, ≥55 fps, waits for the device (#7, #8) |
| better-auth (server) | 1.7.32 | No spike planned; in use since #69 |
| gsap (client) | 3.15.1 | see [0004](0004-animation-library.md) |

## Open items
- [x] Exact versions of Colyseus, PixiJS, Better Auth → «Pinned versions» above.
- [ ] Device spikes of MVP step 1 (D189): PixiJS on weak Android (#8), iOS Safari and in-app browsers (#11).
- [x] Electron vs Tauri → Electron, [0002](0002-desktop-wrapper.md).
- [x] Action protocol → [0003](0003-action-protocol.md).
- [x] Animation library → GSAP, [0004](0004-animation-library.md).
- [ ] Payments (architecture accepted) → architecture in [0005](0005-payments.md); web merchant of record provider is chosen by Pasha with the legal entity before the shop starts (D210).
- [ ] Server regions and the switch to several machines with Redis: after the load test (MVP step 3/8).
