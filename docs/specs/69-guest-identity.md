# 69 · Guest identity with a device token (Better Auth)

Issue #69 (stage B). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
Anyone plays at once as a guest: the server creates a guest user with a session token stored on the device; the seat in a match is the user id; a guest gets back into a match only from the same device, an account (stage D) from any device.

## Context
- Spec §12 «Акаунт» (D31: guest at once, generated nick with a filter), «Кімната» (D86, D87: seat = userId; guest returns only from the same device), §16 «Акаунти й клієнти» (D88: Better Auth only with needed plugins, no implicit linking by email, versions from the lockfile, security updates within 48 h; guest creation rate limit; guests without matches deleted after 7 days), D89 (tokens in Keychain/Keystore and Electron safeStorage later), §16а (D90).
- ADR 0001 (Better Auth in the same Node process as Colyseus), ADR 0006 §2 («in production the seat is bound to the account session; the token is the fallback for guests»).
- Code: `packages/server/src/server.ts` (Colyseus `Server` with `WebSocketTransport`), `match-room.ts` (`parseJoin`, `onJoin`), `lobby.ts` (seat token), `packages/client/src/net/connection.ts` (`StoredSeat` in sessionStorage per tab), #62 schema (`match_seats.user_id`).
- Account linking (Google, Apple, email, Discord), guest merge and «Видалити акаунт» are #109 (stage D).

## Decisions
1. **Plugins** (D88): Better Auth with the `anonymous` plugin (guests) and the `bearer` plugin (the web client on Cloudflare Pages talks to the Fly origin cross-site, so cookies would be third-party; mobile and Electron have no cookies either) — nothing else. `emailAndPassword` and social providers stay off until #109. `account.accountLinking` stays at its safe default (no implicit linking by email). Check the current Better Auth API with Context7; pin the exact version.
2. **Storage**: Drizzle adapter on the same Neon DB (#62), Better Auth's tables generated into the same migrations folder. The guest user gets two extra columns: `nick text not null`, `finished_matches int not null default 0` (D118 «new player» for #68).
3. **HTTP**: Better Auth's node handler is mounted on the HTTP server Colyseus already runs, under `/api/auth/*` (`toNodeHandler`), with CORS for the web origin only (env `WEB_ORIGIN`).
4. **Token on the device** (D87, D89) **(прийнято за дорученням Pasha)**: the client keeps the session token behind `TokenStore { get(): Promise<string|null>; set(t): Promise<void>; clear(): Promise<void> }` in `packages/client/src/net/token-store.ts`; the web implementation uses `localStorage` (one guest per browser profile, shared by tabs). Keychain/Keystore/safeStorage implementations come with the wrappers (D89). The per-tab `StoredSeat` stays for the matchId only.
5. **Room join**: the client sends the token as the Colyseus auth token (`client.auth.token`); `MatchRoom.onAuth` validates it with `auth.api.getSession` and returns `{ userId }`; `onJoin` binds the lobby slot to that user. Rejoin by matchId = same user → same seat; a second socket of the same user replaces the first (ADR 0006 §2). The seat token keeps working as a fallback for tests and for «Покликати друга» later (D19), but a join with a session never needs it. A user cannot hold two seats in one match.
6. **Guest nick** (D31) **(прийнято за дорученням Pasha)**: generated as `{noun} {4 digits}` from a curated, gender-neutral noun list (island things: «Каштан», «Маяк», «Якір», …) in UK and EN, ≤16 characters (D173). The list is content: this PR adds it to texts-v1.md as a new section «Ніки гостей» (60 nouns, UK + EN) and both i18n files read it from there. Filter = the list itself plus a denylist test (no word from the denylist file `packages/server/src/auth/nick-denylist.txt` appears, no digit run that reads as an offensive number such as 1488, 8814). Nick editing is the onboarding step of #94 (stage C).
7. **Limits** (D88): guest creation is rate limited per IP (`fly-client-ip`) at 5 per hour and 20 per day, in shared storage (#70 sets up the IP and storage). A daily job (server interval, once per 24 h, single machine) deletes guest users older than 7 days that have no `match_seats` row; their sessions go with them.

## Acceptance criteria
- [ ] `POST /api/auth/sign-in/anonymous` creates a guest with a generated nick and returns a bearer token; `GET /api/auth/get-session` with the token returns the user; no cookie is required.
- [ ] Only the `anonymous` and `bearer` plugins are configured (test asserts the plugin ids); no email/social provider routes respond.
- [ ] Room: a join without a valid session (and without a seat token) is refused 401; with a session the member's slot is bound to `userId`; after the start `match_seats.user_id` is written; rejoin with the same session from another socket gets the same seat; another user's session gets 403 on that match.
- [ ] Journal and snapshots contain no user id or nick (D90) — the existing #62 test extended with a real user id.
- [ ] Client: `TokenStore` interface + web implementation; first launch signs in anonymously and stores the token; reload keeps the user; «create», «join by code» and rejoin send the token; the Playwright e2e of stage A still passes with two browser contexts (two guests).
- [ ] Nick generator: every nick ≤16 chars in UK and EN, matches `^[\p{L}]+ \d{4}$`, passes the denylist; property test over 10 000 draws with `crypto.randomInt` (no `Math.random`).
- [ ] Cleanup job: guests >7 days without matches are deleted, guests with a match are kept (DB test with a fake clock).
- [ ] `BETTER_AUTH_SECRET`, `DATABASE_URL`, `WEB_ORIGIN` only from env; `.env.example` lists them without values.

## Must not change
- Engine, golden replays, committed tests (stage A tests that join with seat tokens keep passing).
- Spectators: still join by matchId without a seat (they may be anonymous users or not signed in at all).

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```
Run `/security-review` before opening the PR (auth change, CLAUDE.md).

## Risks
- New dependency `better-auth` (extra care; reason in the PR). Security updates within 48 h (D88): Dependabot is set to daily for this package in this PR.
- localStorage tokens are readable by any script on the origin: keep the CSP strict on Pages (no third-party scripts) and never render user text as HTML.
- A guest who clears the browser loses the guest; that is D87's rule (account linking in #109 is the way back).

## Depends on
#62.
