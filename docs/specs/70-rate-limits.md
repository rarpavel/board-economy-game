# 70 · Rate limits: room messages, room creation and code entry, auth, keyed by fly-client-ip

Issue #70 (stage B). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
Protect the room and the auth endpoints from floods and code guessing, with limits keyed by the real client IP that Fly's proxy sets (`fly-client-ip`) and counters in storage shared by every process.

## Context
- Spec §16 «Протокол» (D83: token bucket 10/s, burst 20), «Акаунти й клієнти» (D88: rate limit with fly-client-ip and shared storage; guest creation limit), §12 «Кімната» (D86: rate limit on joining by code).
- Code today: `packages/server/src/rate-limit.ts` (`TokenBucket` 10/s burst 20), `match-room.ts` (bucket per member slot so a reconnect does not refill it; spectator buckets; `RATE_LIMITED` reject), `room-code.ts`, `server.ts` (`filterBy(['code'])`). Better Auth from #69.
- Fly's proxy sets `Fly-Client-IP` and replaces any client value; outside Fly the header is untrusted.

## Decisions
1. **Client IP** (прийнято за дорученням Pasha): `clientIp(req)` = `fly-client-ip` when the process runs on Fly (`FLY_APP_NAME` set), otherwise the socket's remote address. Better Auth gets `advanced.ipAddress.ipAddressHeaders = ['fly-client-ip']` on Fly. IPv6 addresses are keyed by their /64 prefix.
2. **Shared storage** (прийнято за дорученням Pasha): one `RateLimitStore` interface (`hit(key, windowMs, max, now): { allowed, retryAfterMs }`) with a Postgres implementation on a `rate_limits (key text pk, count int, window_start timestamptz)` table (one atomic `INSERT … ON CONFLICT … DO UPDATE … RETURNING`). Better Auth uses `rateLimit.storage = 'database'`. Redis (Upstash) replaces both when the second machine arrives (D189); the interface makes it a one-file swap. The per-message token bucket stays in process memory: it is per socket/seat, and a socket lives on one machine.
3. **Limits** (прийнято за дорученням Pasha; the numbers are operational, not game rules):
   | What | Key | Limit |
   | --- | --- | --- |
   | Room messages (exists, D83) | member slot / spectator session | 10/s, burst 20 → `RATE_LIMITED` |
   | Join by code attempts | IP | 40 per 10 min; failed (no such room) 30 per 10 min → 429 (✎ scenario audit r1 H-4: was 20 and 10; a code of a room that started or ended here within the last hour is 409/410, not a failure) |
   | Room creation | IP and user | 10 per 10 min per IP, 5 per 10 min per user |
   | Anonymous sign-in (D88) | IP | 20 per hour and 60 per day (✎ scenario audit r1 H-4: was 5 and 20, the sixth device of friends on one Wi‑Fi could not start) |
   | Other `/api/auth/*` | IP | Better Auth default (100 per 10 s) |
   | Open WebSockets | IP | 20 at a time → refuse the upgrade |
   | Spectator joins | IP | 30 per 10 min |
4. **Where the checks run**: code joins and creates are matchmaking HTTP requests (`/matchmake/join/match`, `/matchmake/create/match`), so the limit runs as HTTP middleware before the matchmaker, answering `429` with `Retry-After`. Check the Colyseus 0.18 way to add middleware to the matchmaking routes with Context7 (the app/`express` option of the transport) before writing it. A failed code join counts after the matchmaker answers «no room».
5. **Client**: a 429 shows the existing reject text `ui.reject.serverError`; the code entry field keeps the code so the user can retry later. No new copy.

## Acceptance criteria
- [ ] `RateLimitStore` with the Postgres implementation and an in-memory one for unit tests; a property test that over any request sequence no key ever gets more than `max` allowed in a window.
- [ ] Each row of the table has a test at its boundary (max allowed, max + 1 refused, allowed again after the window) using a fake clock.
- [ ] Two server processes on one DB share the code-join counter (integration test with two `RateLimitStore` instances on one DB).
- [ ] `fly-client-ip` is trusted only with `FLY_APP_NAME` set; without it a forged header does not change the key (test).
- [ ] The message token bucket behaviour of stage A is unchanged (existing tests stay green).
- [ ] Code guessing: 31 wrong codes from one IP in 10 min → the 31st gets 429 (✎ H-4: was 11), a right code from another IP still works.
- [ ] Anonymous sign-in limit enforced through Better Auth `customRules` (or its own hook), not a second mechanism.

## Must not change
- Engine, protocol message schemas (429 is an HTTP answer, not a room message), committed tests.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
```
Run `/security-review` before opening the PR.

## Risks
- Carrier-grade NAT and school Wi-Fi share one IP: limits are set well above a normal group (5 friends creating and joining rooms). Watch 429 counts in metrics (#74) after the friends playtests.
- The DB store adds one query per HTTP matchmaking request; negligible next to the matchmaking itself.

## Depends on
#69.
